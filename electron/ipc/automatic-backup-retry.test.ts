import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { AUTO_BACKUP_STAGE, AUTO_BACKUP_TICKET } from "../../src/types";
import os from "node:os";
import path from "node:path";

const fixture = vi.hoisted(() => ({
  root: "",
  settings: { autoBackupEnabled: true, autoBackupIncludeImages: false, autoBackupIntervalHours: 1, autoBackupRetentionCount: 1, backupDir: "" },
  scan: vi.fn(),
}));
vi.mock("electron", () => ({ app: { getPath: () => fixture.root, getVersion: () => "test" }, dialog: {} }));
vi.mock("./store", () => ({
  defaultSettings: {}, credentialIssues: () => [],
  readStore: () => ({ settings: fixture.settings, history: [], historyGroups: [], reverseHistory: [], convertHistory: [] }),
}));
vi.mock("./nai-accounts", () => ({ exportNaiAccountsBackup: () => [] }));
vi.mock("./agent-store", () => ({
  readAgentWorkspace: () => ({ conversations: [], characters: [], personas: [], lorebooks: [], samplerPresets: [] }),
  agentAttachmentsDirectory: () => fixture.root,
}));
vi.mock("./artist-favorites", () => ({ ARTIST_FAVORITE_COLLECTIONS: [], loadArtistFavoriteLibrary: fixture.scan }));
vi.mock("./reference-presets", () => ({ listReferencePresets: async () => ({ groups: [], presets: [] }) }));
vi.mock("./template-library", () => ({ exportPromptTemplateLibraryBackup: () => undefined }));

async function restart() {
  vi.resetModules();
  return import("./data-backup");
}

beforeEach(async () => {
  fixture.root = await fs.mkdtemp(path.join(os.tmpdir(), "studio-retry-"));
  fixture.settings = {
    autoBackupEnabled: true, autoBackupIncludeImages: false, autoBackupIntervalHours: 1,
    autoBackupRetentionCount: 1, backupDir: path.join(fixture.root, "backups"),
  };
  fixture.scan.mockReset().mockResolvedValue({ collections: {} });
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (path.dirname(fixture.root) !== os.tmpdir() || !path.basename(fixture.root).startsWith("studio-retry-")) throw Error("Not a fixture");
  await fs.rm(fixture.root, { recursive: true, force: true });
});

const HOUR = 3_600_000;
const prepare = { [AUTO_BACKUP_STAGE]: "prepare" };
const retryFile = () => path.join(fixture.root, "automatic-backup-retry-v1.json");

async function previousBackup(name: string, age: number) {
  await fs.mkdir(fixture.settings.backupDir, { recursive: true });
  const file = path.join(fixture.settings.backupDir, name + ".naisbackup");
  await fs.writeFile(file, "previous");
  const date = new Date(Date.now() - age);
  await fs.utimes(file, date, date);
  return file;
}

it("persists failure before the next five-minute poll, preserves old archives and never rescans during backoff", async () => {
  const old = await previousBackup("auto-old", 2 * HOUR);
  const older = await previousBackup("auto-older", 3 * HOUR);
  const api = await restart();
  fixture.scan.mockRejectedValue(Error("unavailable " + fixture.root));
  const first = await api.runAutomaticBackup();
  expect(first).toMatchObject({ ok: false, automaticRetry: { failures: 1, nextRetryAt: Date.now() + HOUR } });
  expect(JSON.stringify(first)).not.toContain("unavailable");
  expect(await fs.readFile(retryFile(), "utf8")).not.toContain("backups");

  const restarted = await restart();
  const list = vi.spyOn(fs, "readdir");
  for (let tick = 1; tick < 12; tick++) {
    vi.setSystemTime(Date.now() + 300_000);
    expect(await restarted.getDataBackupStatus()).toMatchObject({ due: false, backupCount: 2, automaticRetry: first.automaticRetry });
    for (const input of [prepare, {}]) {
      expect(await restarted.runAutomaticBackup(input)).toMatchObject({ ok: false, automaticRetry: first.automaticRetry });
    }
  }
  expect(list).not.toHaveBeenCalled();
  expect(fixture.scan).toHaveBeenCalledTimes(1);
  vi.setSystemTime(first.automaticRetry!.nextRetryAt);
  expect((await restarted.getDataBackupStatus()).due).toBe(true);
  const again = await restarted.runAutomaticBackup();
  expect(again.automaticRetry).toMatchObject({ failures: 2, nextRetryAt: Date.now() + 2 * HOUR, firstAttemptAt: first.automaticRetry!.firstAttemptAt });
  expect(fixture.scan).toHaveBeenCalledTimes(2);
  for (const file of [old, older]) expect(await fs.readFile(file, "utf8")).toBe("previous");
});

it("converts a crash marker once, recovers after the deadline, and rotates only after a real success", async () => {
  const old = await previousBackup("auto-old", 2 * HOUR);
  const api = await restart();
  const pending = await api.runAutomaticBackup(prepare);
  expect(pending.automaticPreparation?.ticket).toBeTruthy();
  expect(JSON.parse(await fs.readFile(retryFile(), "utf8")).running).toBe(true);
  expect((await api.getDataBackupStatus()).automaticRunning).toBe(true);
  vi.setSystemTime(Date.now() + 300_000);
  const afterCrash = await restart();
  const interrupted = (await afterCrash.getDataBackupStatus()).automaticRetry!;
  expect(interrupted).toMatchObject({ reason: "interrupted", failures: 1, nextRetryAt: Date.now() + HOUR });
  vi.setSystemTime(Date.now() + 300_000);
  const next = await restart();
  expect(await next.runAutomaticBackup()).toMatchObject({ ok: false, automaticRetry: interrupted });
  expect(fixture.scan).not.toHaveBeenCalled();
  expect(await fs.readFile(old, "utf8")).toBe("previous");
  const manual = await next.exportDataBackup({ destination: "internal", categories: ["workspaceData"] });
  expect(manual.ok).toBe(true);
  expect((await next.getDataBackupStatus()).automaticRetry).toEqual(interrupted);
  vi.setSystemTime(interrupted.nextRetryAt);
  const success = await next.runAutomaticBackup();
  expect(success.ok, success.message).toBe(true);
  expect(success.path).toBeTruthy();
  expect((await fs.stat(success.path!)).size).toBeGreaterThan(0);
  await expect(fs.stat(old)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(fs.stat(retryFile())).rejects.toMatchObject({ code: "ENOENT" });
  expect((await fs.stat(manual.path!)).size).toBeGreaterThan(0);
  // fs mtime is wall-clock time, independent of the simulated Date.
  await fs.utimes(success.path!, new Date(), new Date());
  expect(await (await restart()).getDataBackupStatus()).toMatchObject({ due: false, backupCount: 1, automaticRetry: undefined });
});

it("reserves before collection, rejects duplicate and stale commits, and throttles renderer failures", async () => {
  const api = await restart();
  const starts = await Promise.all(Array.from({ length: 8 }, () => api.runAutomaticBackup(prepare)));
  const tickets = starts.flatMap(s => s.automaticPreparation ?? []);
  expect(tickets).toHaveLength(1);
  const report = { [AUTO_BACKUP_STAGE]: "failed", [AUTO_BACKUP_TICKET]: tickets[0].ticket };
  const failure = await api.runAutomaticBackup(report);
  expect(failure).toMatchObject({ ok: false, automaticRetry: { failures: 1 } });
  expect((await api.runAutomaticBackup(report)).automaticSkipped).toBe(true);
  expect((await (await restart()).runAutomaticBackup(prepare)).automaticRetry).toEqual(failure.automaticRetry);
  expect(fixture.scan).not.toHaveBeenCalled();
});

it("allows only one writer even when a new poll arrives while the archive is being built", async () => {
  const api = await restart();
  let release!: () => void;
  const pause = new Promise<void>(resolve => { release = resolve; });
  fixture.scan.mockImplementationOnce(async () => {
    expect(JSON.parse(await fs.readFile(retryFile(), "utf8")).running).toBe(true);
    await pause;
    return { collections: {} };
  });
  const { ticket } = (await api.runAutomaticBackup(prepare)).automaticPreparation!;
  const commit = { [AUTO_BACKUP_STAGE]: "commit", [AUTO_BACKUP_TICKET]: ticket };
  const first = api.runAutomaticBackup(commit);
  try {
    await vi.waitFor(() => expect(fixture.scan).toHaveBeenCalledOnce());
    expect(await api.getDataBackupStatus()).toMatchObject({ automaticRunning: true, due: false });
    for (const request of [prepare, commit, {}]) expect((await api.runAutomaticBackup(request)).automaticSkipped).toBe(true);
  } finally {
    release();
  }
  expect((await first).path).toBeTruthy();
  expect((await api.runAutomaticBackup(commit)).automaticSkipped).toBe(true);
  expect(fixture.scan).toHaveBeenCalledOnce();
});

it("still lists old archives on manual refresh when scheduling is off, without scanning on idle ticks", async () => {
  const api = await restart();
  fixture.settings.autoBackupEnabled = false;
  const latestPath = await previousBackup("auto-last", 2 * HOUR);
  const list = vi.spyOn(fs, "readdir");
  expect((await api.runAutomaticBackup(prepare)).automaticSkipped).toBe(true);
  expect(list).not.toHaveBeenCalled();
  expect(await api.getDataBackupStatus()).toMatchObject({
    automaticEnabled: false, due: false, backupCount: 1, totalBytes: 8, latestPath,
  });
  expect(fixture.scan).not.toHaveBeenCalled();
});

it("checks disabled, interval and policy changes in the main process, including during collection", async () => {
  const api = await restart();
  fixture.settings.autoBackupEnabled = false;
  expect((await api.getDataBackupStatus()).due).toBe(false);
  expect((await api.runAutomaticBackup()).automaticSkipped).toBe(true);
  fixture.settings.autoBackupEnabled = true;
  await previousBackup("auto-last", HOUR - 1000);
  expect((await api.runAutomaticBackup()).automaticSkipped).toBe(true);
  vi.setSystemTime(Date.now() + 1001);
  fixture.scan.mockRejectedValue(Error("controlled"));
  expect((await api.runAutomaticBackup()).ok).toBe(false);
  fixture.settings.autoBackupIncludeImages = true;
  const changed = await api.runAutomaticBackup(prepare);
  expect(changed.automaticPreparation?.includeImages).toBe(true);
  fixture.settings.backupDir = path.join(fixture.root, "other");
  const stale = { [AUTO_BACKUP_STAGE]: "commit", [AUTO_BACKUP_TICKET]: changed.automaticPreparation!.ticket };
  expect((await api.runAutomaticBackup(stale)).automaticSkipped).toBe(true);
  expect((await api.getDataBackupStatus()).due).toBe(true);
  expect(fixture.scan).toHaveBeenCalledOnce();
  expect((await api.runAutomaticBackup()).automaticRetry?.failures).toBe(1);
  fixture.settings.backupDir = path.join(fixture.root, "new");
  expect((await api.getDataBackupStatus()).due).toBe(true);
  fixture.settings.autoBackupEnabled = false;
  expect((await api.runAutomaticBackup()).automaticSkipped).toBe(true);
  expect(fixture.scan).toHaveBeenCalledTimes(2);
});

it("treats directory errors as failures and refuses to scan without a durable marker", async () => {
  const api = await restart();
  await fs.writeFile(fixture.settings.backupDir, "not a directory");
  expect((await api.getDataBackupStatus()).automaticRetry?.reason).toBe("failed");
  expect((await api.runAutomaticBackup()).ok).toBe(false);
  fixture.settings.backupDir = path.join(fixture.root, "other");
  expect((await api.getDataBackupStatus()).due).toBe(true);
  await fs.mkdir(retryFile());
  const failed = await api.runAutomaticBackup();
  expect(failed).toMatchObject({ ok: false, automaticRetry: { reason: "storage" } });
  expect((await api.getDataBackupStatus()).due).toBe(false);
  expect(fixture.scan).not.toHaveBeenCalled();
});

it("caps consecutive failures at a day without extending the deadline on polls", async () => {
  const api = await restart();
  fixture.scan.mockRejectedValue(Error("controlled"));
  for (const hours of [1, 2, 4, 8, 16, 24, 24]) {
    const result = await api.runAutomaticBackup();
    expect(result.automaticRetry?.nextRetryAt).toBe(Date.now() + hours * HOUR);
    vi.setSystemTime(result.automaticRetry!.nextRetryAt);
  }
});


it("does not scan the directory on every idle tick before the interval, and notices deletion", async () => {
  const api = await restart();
  const archive = await previousBackup("auto-present", 60_000);
  const list = vi.spyOn(fs, "readdir");
  for (let tick = 0; tick < 6; tick++) {
    expect((await api.runAutomaticBackup(prepare)).automaticSkipped).toBe(true);
    vi.setSystemTime(Date.now() + 300_000);
  }
  expect(list).toHaveBeenCalledTimes(1);
  expect(fixture.scan).not.toHaveBeenCalled();
  await fs.unlink(archive);
  expect((await api.runAutomaticBackup(prepare)).automaticPreparation?.ticket).toBeTruthy();
});

it("does not report success or rotate old files if the writer returns but the archive disappeared", async () => {
  const old = await previousBackup("auto-old", 2 * HOUR);
  const older = await previousBackup("auto-older", 3 * HOUR);
  const api = await restart();
  const rename = fs.rename;
  let removed = false;
  vi.spyOn(fs, "rename").mockImplementation(async (source, destination) => {
    await rename(source, destination);
    if (typeof destination === "string" && path.dirname(destination) === fixture.settings.backupDir
        && destination.endsWith(".naisbackup")) {
      await fs.unlink(destination);
      removed = true;
    }
  });
  const result = await api.runAutomaticBackup();
  expect(removed).toBe(true);
  expect(result).toMatchObject({ ok: false, automaticRetry: { reason: "failed" } });
  expect((await api.getDataBackupStatus()).due).toBe(false);
  for (const file of [old, older]) expect(await fs.readFile(file, "utf8")).toBe("previous");
});

it("releases abandoned renderer reservations, rejects late commits and lets a changed policy recover", async () => {
  const api = await restart();
  const { ticket } = (await api.runAutomaticBackup(prepare)).automaticPreparation!;
  vi.setSystemTime(Date.now() + 16 * 60_000);
  expect(await api.getDataBackupStatus()).toMatchObject({ due: false, automaticRetry: { reason: "interrupted" } });
  const late = { [AUTO_BACKUP_STAGE]: "commit", [AUTO_BACKUP_TICKET]: ticket };
  expect((await api.runAutomaticBackup(late)).automaticSkipped).toBe(true);
  expect(fixture.scan).not.toHaveBeenCalled();
  fixture.settings.autoBackupEnabled = false;
  expect((await api.getDataBackupStatus()).due).toBe(false);
  fixture.settings.autoBackupEnabled = true;
  expect((await api.runAutomaticBackup()).path).toBeTruthy();
});

it("quarantines corrupt state without scanning and persists the recovery time", async () => {
  await fs.writeFile(retryFile(), "{");
  const api = await restart();
  const result = await api.runAutomaticBackup();
  expect(result).toMatchObject({ ok: false, automaticRetry: { reason: "storage" } });
  vi.setSystemTime(Date.now() + 300_000);
  expect((await (await restart()).getDataBackupStatus()).automaticRetry).toEqual(result.automaticRetry);
  expect(fixture.scan).not.toHaveBeenCalled();
});

it("does not rotate if the completed attempt marker cannot be cleared", async () => {
  const old = await previousBackup("auto-old", 2 * HOUR);
  const api = await restart();
  const remove = fs.rm;
  vi.spyOn(fs, "rm").mockImplementation(async (file, options) => {
    if (file === retryFile()) throw Error("controlled marker removal failure");
    return remove(file, options);
  });
  const result = await api.runAutomaticBackup();
  expect(result).toMatchObject({ ok: false, automaticRetry: { reason: "storage" } });
  expect(await fs.readFile(old, "utf8")).toBe("previous");
  expect((await (await restart()).getDataBackupStatus()).due).toBe(false);
});
