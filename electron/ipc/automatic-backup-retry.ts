import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import type { AutomaticBackupRetryInfo, DataBackupStatus } from "../../src/types";

const HOUR = 60 * 60_000;
type Inventory = Pick<DataBackupStatus, "latestCreatedAt" | "backupCount" | "totalBytes">;
type RecordV1 = {
  key: string;
  running: boolean;
  retry: AutomaticBackupRetryInfo;
  inventory: Inventory;
};

// Persist neither paths nor exception messages. The inventory preserves the last
// known good archive summary without touching a possibly unavailable volume.
function parseRecord(raw: string): RecordV1 {
  const state: RecordV1 = JSON.parse(raw);
  const { key, running, retry, inventory } = state;
  if (typeof key !== "string" || typeof running !== "boolean"
    || !["failed", "interrupted", "storage"].includes(retry.reason)
    || !Number.isSafeInteger(retry.failures) || retry.failures < 1
    || ![retry.firstAttemptAt, retry.failedAt, retry.nextRetryAt, inventory.backupCount, inventory.totalBytes]
      .every(n => Number.isFinite(n) && n >= 0)
    || retry.nextRetryAt > retry.failedAt + 24 * HOUR
    || (inventory.latestCreatedAt !== undefined && !Number.isFinite(Date.parse(inventory.latestCreatedAt)))) {
    throw Error("Invalid automatic backup state");
  }
  const { latestCreatedAt, backupCount, totalBytes } = inventory;
  const { firstAttemptAt, failedAt, nextRetryAt, failures, reason } = retry;
  return {
    key, running,
    inventory: { latestCreatedAt, backupCount, totalBytes },
    retry: { firstAttemptAt, failedAt, nextRetryAt, failures, reason },
  };
}

function nextRetry(now: number, failures: number) {
  return now + Math.min(24, 2 ** (failures - 1)) * HOUR;
}

/** Main process only. Callers serialize transitions, not the archive work. */
export class AutomaticBackupRetry {
  private loaded = false;
  private saved?: RecordV1;

  constructor(private readonly file: string) {}

  private async save(state: RecordV1) {
    this.saved = state;
    const tmp = this.file + "." + randomUUID() + ".tmp";
    try {
      await fs.writeFile(tmp, JSON.stringify(state), { flag: "wx", flush: true });
      await fs.rename(tmp, this.file);
      return true;
    } catch {
      // Never start an expensive scan without a durable crash marker. Still
      // throttle in memory if the profile itself is read-only or out of space.
      state.running = false;
      state.retry.reason = "storage";
      await fs.rm(tmp, { force: true }).catch(() => undefined);
      return false;
    }
  }

  async clear() {
    try {
      await fs.rm(this.file, { force: true });
      this.saved = undefined;
      return true;
    } catch {
      return false;
    }
  }

  async forPolicy(key: string) {
    if (!this.loaded) {
      this.loaded = true;
      try {
        this.saved = parseRecord(await fs.readFile(this.file, "utf8"));
      } catch (error) {
        if (key && (error as NodeJS.ErrnoException).code !== "ENOENT") {
          await this.record(key, { backupCount: 0, totalBytes: 0 }, "storage");
        }
      }
      // A live reservation never survives a process restart. Convert once,
      // even if the original scan ran longer than its provisional timeout.
      if (key && this.saved?.key === key && this.saved.running) await this.fail("interrupted");
    }
    if (this.saved && this.saved.key !== key) {
      await this.clear();
      // Even a read-only marker for a different policy is not our deadline.
      this.saved = undefined;
    }
    return this.saved;
  }

  async record(key: string, status: Inventory, phase: "running" | "failed" | "storage") {
    const now = Date.now();
    const previous = this.saved?.retry;
    const failures = (previous?.failures ?? 0) + 1;
    const { latestCreatedAt, backupCount, totalBytes } = status;
    return this.save({
      key,
      running: phase === "running",
      inventory: { latestCreatedAt, backupCount, totalBytes },
      retry: {
        firstAttemptAt: previous?.firstAttemptAt ?? now,
        failures,
        failedAt: now,
        nextRetryAt: nextRetry(now, failures),
        reason: phase === "running" ? "interrupted" : phase,
      },
    });
  }

  async fail(reason: AutomaticBackupRetryInfo["reason"]) {
    const state = this.saved!;
    const now = Date.now();
    state.running = false;
    state.retry = { ...state.retry, reason, failedAt: now, nextRetryAt: nextRetry(now, state.retry.failures) };
    await this.save(state);
    return state.retry;
  }

  get retry() {
    return this.saved?.retry;
  }
}
