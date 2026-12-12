import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AUTO_BACKUP_STAGE, AUTO_BACKUP_TICKET, type AutomaticBackupRetryInfo } from "../../types";

const ui = vi.hoisted(() => ({
  settings: { autoBackupEnabled: true, language: "zh-CN" },
  setToast: vi.fn(), flush: vi.fn(), collect: vi.fn(), run: vi.fn(),
}));
vi.mock("../../store", () => ({ useAppStore: { getState: () => ui } }));
vi.mock("../../artist-favorite-library", () => ({ flushArtistFavoritePersistence: ui.flush }));
vi.mock("./data-backup-workspace", () => ({ collectBackupWorkspace: ui.collect }));
vi.mock("../../components/ui", () => ({}));
vi.mock("../../components/icons", () => ({}));

const retry: AutomaticBackupRetryInfo = {
  failures: 1, firstAttemptAt: 1000, failedAt: 2000, nextRetryAt: 3602000, reason: "failed",
};
const failure = { ok: false, message: "private detail", automaticRetry: retry };
const prepared = { ok: true, automaticPreparation: { ticket: "ticket", includeImages: false } };

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  ui.settings = { autoBackupEnabled: true, language: "zh-CN" };
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => saved.set(k, v),
  });
  vi.stubGlobal("window", { naiDesktop: { runAutomaticBackup: ui.run }, dispatchEvent: vi.fn() });
});
afterEach(() => { vi.unstubAllGlobals(); });

it("does not collect during backoff and shows only one toast per streak across polls and restarts", async () => {
  const { checkAutomaticBackup } = await import("./DataBackupSettings");
  ui.settings.autoBackupEnabled = false;
  await checkAutomaticBackup();
  expect(ui.run).not.toHaveBeenCalled();
  ui.settings.autoBackupEnabled = true;
  ui.run.mockResolvedValue(failure);
  await checkAutomaticBackup();
  await checkAutomaticBackup();
  vi.resetModules();
  const restarted = await import("./DataBackupSettings");
  ui.run.mockResolvedValue({ ...failure, automaticRetry: { ...retry, failures: 2, nextRetryAt: 8800000 } });
  await restarted.checkAutomaticBackup();
  expect(ui.flush).not.toHaveBeenCalled();
  expect(ui.collect).not.toHaveBeenCalled();
  expect(ui.setToast).toHaveBeenCalledOnce();
  expect(ui.setToast.mock.calls[0][0]).toContain("自动备份失败");
  expect(ui.setToast.mock.calls[0][0]).toContain(new Date(retry.nextRetryAt).toLocaleString("zh-CN"));
  expect(ui.setToast.mock.calls[0][0]).not.toContain("private detail");
  ui.run.mockResolvedValue({ ...failure, automaticRetry: { ...retry, firstAttemptAt: 9900000, reason: "interrupted" } });
  await restarted.checkAutomaticBackup();
  expect(ui.setToast).toHaveBeenLastCalledWith(expect.stringContaining("中断"));
});

it("reports a failed snapshot without committing an empty backup and refreshes settings", async () => {
  const { checkAutomaticBackup } = await import("./DataBackupSettings");
  ui.run.mockResolvedValueOnce(prepared).mockResolvedValueOnce(failure);
  ui.collect.mockRejectedValue(Error("snapshot failed"));
  await checkAutomaticBackup();
  expect(ui.collect).toHaveBeenCalledWith("text");
  expect(ui.run.mock.calls).toEqual([
    [{ [AUTO_BACKUP_STAGE]: "prepare" }],
    [{ [AUTO_BACKUP_STAGE]: "failed", [AUTO_BACKUP_TICKET]: "ticket" }],
  ]);
  expect(ui.setToast).toHaveBeenCalledOnce();
  expect(window.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "studio:automatic-backup-changed" }));
});

it("uses the reserved image policy and submits the collected workspace exactly once", async () => {
  const { checkAutomaticBackup } = await import("./DataBackupSettings");
  ui.run.mockResolvedValueOnce({ ok: true, automaticPreparation: { ticket: "full", includeImages: true } })
    .mockResolvedValueOnce({ ok: true });
  ui.collect.mockResolvedValue({ "langbai.sample": "portable" });
  await checkAutomaticBackup();
  expect(ui.collect).toHaveBeenCalledWith("all");
  expect(ui.run).toHaveBeenCalledTimes(2);
  expect(ui.run).toHaveBeenLastCalledWith({
    "langbai.sample": "portable", [AUTO_BACKUP_STAGE]: "commit", [AUTO_BACKUP_TICKET]: "full",
  });
  expect(ui.setToast).not.toHaveBeenCalled();
});

it.each(["zh-CN", "zh-TW", "en-US", "ja-JP", "ko-KR"])("includes the local retry time for %s", async language => {
  const { checkAutomaticBackup } = await import("./DataBackupSettings");
  ui.settings.language = language;
  ui.run.mockResolvedValue(failure);
  await checkAutomaticBackup();
  expect(ui.setToast.mock.calls[0][0]).toContain(new Date(retry.nextRetryAt).toLocaleString(language));
});
