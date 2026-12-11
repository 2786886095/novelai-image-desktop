import { detectiveWorkspaceBusy } from "./portable-projects";
import { app, dialog } from "electron";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile, type ExecFileOptions } from "node:child_process";
import { promisify } from "node:util";
import { downloadRequest } from "./download-request";
import { downloadFailureDiagnostic, type DetectiveDownloadDiagnostic } from "../../src/detective-download-diagnostics";
import { getSetting } from "./store";
import {featureText} from '../../src/feature-text';
import release from "./detective-release.json";
import {detectiveRuntimeChecking,validateDetectiveRuntime,cancelDetectiveRuntimeCheck} from './detective-runtime-check';
import {readDetectiveConfig,saveDetectiveConfig,detectiveProfile,updateDetectiveProfile} from './detective-models';

const execute = (file: string, args: string[], options: ExecFileOptions) => promisify(execFile)(file, args, options);
const REPO = "https://huggingface.co/langbai666/novelai-studio-artist-detective";
export const packageUrl = (file: string) => `${REPO}/resolve/main/${encodeURIComponent(file)}`;
export type DownloadStage = "idle" | "downloading" | "verifying" | "extracting" | "checking" | "complete" | "failed" | "cancelled";
export type DetectiveVariant = "full" | "light";
type Package = { file: string; bytes: number; sha256: string; kind: string; variant?: DetectiveVariant; directory?: string };
function chosenVariant(): DetectiveVariant {
  return readDetectiveConfig().selectedVariant ?? 'full';
}
const packages = () => (release.packages as Package[]).filter(p => p.kind === "runtime" || !p.variant || p.variant === chosenVariant());
export interface DetectiveDownloadStatus {
  variant: DetectiveVariant;
  stage: DownloadStage; busy: boolean; directory: string; file: string;
  downloaded: number; total: number; bytesPerSecond: number; message: string;
  error?: DetectiveDownloadDiagnostic;
  packages: { file: string; bytes: number; sha256: string; url: string }[];
  repository: string;
}
let job: Promise<void> | null = null;
let controller: AbortController | null = null;
type DownloadState={stage:DownloadStage;file:string;downloaded:number;bytesPerSecond:number;message:string;error?:DetectiveDownloadDiagnostic};
const states=new Map<string,DownloadState>();
function currentState():DownloadState {
  const key=app.getPath('userData')+'|'+chosenVariant();
  if(!states.has(key))states.set(key,{stage:'idle',file:'',downloaded:0,bytesPerSecond:0,message:''});
  return states.get(key)!;
}
let state:DownloadState={stage:'idle',file:'',downloaded:0,bytesPerSecond:0,message:''};
function directory() {
  const c=readDetectiveConfig(),v=chosenVariant(),p=detectiveProfile(c,v);
  if(p.downloadDirectory && path.isAbsolute(p.downloadDirectory))return p.downloadDirectory;
  return path.join(app.getPath("userData"), "artist-detective-downloads",v);
}
export function detectiveDownloadStatus(): DetectiveDownloadStatus {
  return { ...currentState(), variant: chosenVariant(), busy: !!job, directory: directory(), total: packages().reduce((a, p) => a + p.bytes, 0),
    packages: packages().map(p => ({ ...p, url: packageUrl(p.file) })), repository: REPO };
}
export function detectiveDownloadVariant(value: DetectiveVariant) {
  if (job) throw new Error("请先取消当前下载，再切换模型版本。");
  if (value !== "full" && value !== "light") throw new Error("Invalid model variant");
  if(detectiveRuntimeChecking())throw Error('请等待模型与运行环境校验完成。');
  const c=readDetectiveConfig();
  saveDetectiveConfig({...c,downloadVariant:value,selectedVariant:value});
  return detectiveDownloadStatus();
}
const TRANSIENT_FILE_LOCK_CODES = new Set(["EBUSY", "EPERM", "EACCES"]);
const FILE_LOCK_RETRY_DELAYS_MS = [120, 250, 500, 1000, 2000];
function errorCode(error: unknown): string {
  return error && typeof error === "object" && "code" in error && typeof (error as { code?: unknown }).code === "string"
    ? (error as { code: string }).code
    : "";
}
function isTransientFileLockError(error: unknown): boolean {
  return TRANSIENT_FILE_LOCK_CODES.has(errorCode(error));
}
function isCorruptDownloadError(error: unknown): boolean {
  const code = errorCode(error);
  return code === "DOWNLOAD_SHA256_MISMATCH" || code === "DOWNLOAD_SIZE_MISMATCH";
}
function waitAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) { signal?.throwIfAborted(); return Promise.resolve(); }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(signal?.reason); };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
async function retryFileLock<T>(operation: () => Promise<T>, signal?: AbortSignal, delays = FILE_LOCK_RETRY_DELAYS_MS): Promise<T> {
  let attempt = 0;
  while (true) {
    signal?.throwIfAborted();
    try { return await operation(); }
    catch (error) {
      if (!isTransientFileLockError(error) || attempt >= delays.length) throw error;
      await waitAbortable(delays[attempt++], signal);
    }
  }
}
function fileLockError(file: string, cause: unknown) {
  const code = errorCode(cause) || "EBUSY";
  return downloadError(
    `文件被占用（${code}）：${path.basename(file)}。可能正被杀毒软件（如 360 / Windows 安全中心）或其他程序扫描锁定，请将存放目录加入信任/白名单或关闭占用程序后点击“继续下载”重试（已下载进度已保留，无需重下）。`,
    code,
  );
}
async function quarantineInvalidFile(file: string, signal?: AbortSignal) {
  try {
    await retryFileLock(() => fs.promises.rename(file, `${file}.invalid-${Date.now()}`), signal, [100, 200, 400]);
  } catch {
    // Quarantine is best-effort; never mask the underlying verification failure with a secondary lock error.
  }
}
export async function verifyDownload(file: string, bytes: number, expected: string, signal?: AbortSignal) {
  const stat = await retryFileLock(() => fs.promises.stat(file), signal);
  if (stat.size < bytes) {
    throw downloadError(`下载文件大小不符（已下载 ${stat.size} / 预期 ${bytes} 字节），已保留进度可继续下载`, "DOWNLOAD_INCOMPLETE");
  }
  if (stat.size > bytes) {
    throw downloadError(`下载文件大小不符（实际 ${stat.size} / 预期 ${bytes} 字节）`, "DOWNLOAD_SIZE_MISMATCH");
  }
  const hash = createHash("sha256");
  const handle = await retryFileLock(() => fs.promises.open(file, "r"), signal);
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    let position = 0;
    while (true) {
      signal?.throwIfAborted();
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
      position += bytesRead;
    }
  } finally {
    await handle.close().catch(() => undefined);
  }
  if (hash.digest("hex") !== expected) {
    throw downloadError("下载文件 SHA-256 校验失败", "DOWNLOAD_SHA256_MISMATCH");
  }
}
export async function detectiveDownloadDirectory() {
  if (job) throw new Error("请先取消当前下载");
  const result = await dialog.showOpenDialog({ title: featureText(getSetting('language'),"选择模型与运行环境存放位置"), properties: ["openDirectory", "createDirectory"] });
  if (!result.canceled && result.filePaths[0]) {
    const c=readDetectiveConfig();saveDetectiveConfig(updateDetectiveProfile(c,chosenVariant(),{downloadDirectory:result.filePaths[0]}));
  }
  return detectiveDownloadStatus();
}
export function detectiveDownloadCancel() { controller?.abort(); if(job&&state.stage==='checking')cancelDetectiveRuntimeCheck(); return detectiveDownloadStatus(); }
export function validateRange(header: unknown, offset: number, total: number) {
  const match = typeof header === "string" ? /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header) : null;
  return Boolean(match && Number(match[1]) === offset && Number(match[2]) === total - 1 && Number(match[3]) === total);
}
function downloadError(message: string, code: string, httpStatus?: number) {
  return Object.assign(new Error(message), { code, ...(httpStatus ? { httpStatus } : {}) });
}
async function download(p: Package, root: string, before: number, signal: AbortSignal) {
  const final = path.join(root, p.file), pending = final + ".part";
  if (fs.existsSync(final)) {
    state.stage = "verifying";
    try { await verifyDownload(final, p.bytes, p.sha256, signal); state.downloaded = before + p.bytes; return final; }
    catch (error) {
      signal.throwIfAborted();
      if (isTransientFileLockError(error)) throw fileLockError(final, error);
      await quarantineInvalidFile(final, signal);
    }
  }
  let offset = fs.existsSync(pending) ? (await retryFileLock(() => fs.promises.stat(pending), signal)).size : 0;
  if (offset > p.bytes) { await retryFileLock(() => fs.promises.truncate(pending, 0), signal); offset = 0; }
  state.downloaded = before + offset;
  if (offset < p.bytes) {
    state.stage = "downloading";
    // Resolve the actual Hugging Face URL and each CDN redirect under the app's
    // AI proxy policy; a cached OpenAI/PAC decision is not a model-host decision.
    const response = await downloadRequest("ai", packageUrl(p.file), { signal, headers: offset ? { Range: `bytes=${offset}-` } : {} });
    let handle: Awaited<ReturnType<typeof fs.promises.open>> | undefined;
    let current = offset;
    try {
      if (response.status !== 200 && response.status !== 206) {
        throw downloadError(`模型下载 HTTP ${response.status}`, "DOWNLOAD_HTTP_ERROR", response.status);
      }
      if (response.status === 200) offset = 0;
      else if (!validateRange(response.headers["content-range"], offset, p.bytes)) {
        throw downloadError("断点响应范围不符，请重试", "DOWNLOAD_RANGE_MISMATCH", response.status);
      }
      handle = await retryFileLock(() => fs.promises.open(pending, offset ? "a" : "w"), signal);
      current = offset;
      let lastBytes = offset, lastAt = Date.now();
      state.downloaded = before + offset;
      for await (const chunk of response.data) {
        signal.throwIfAborted();
        current += chunk.length;
        if (current > p.bytes) throw new Error("响应超过预期文件大小");
        await handle.writeFile(chunk);
        state.downloaded = before + current;
        const now = Date.now();
        if (now - lastAt >= 250) { state.bytesPerSecond = (current - lastBytes) * 1000 / (now - lastAt); lastAt = now; lastBytes = current; }
      }
    } catch (error) {
      if (isTransientFileLockError(error)) throw fileLockError(pending, error);
      throw error;
    } finally { try { await handle?.close(); } finally { response.data.destroy(); } }
    signal.throwIfAborted();
    if (current < p.bytes) {
      throw downloadError(
        `下载连接提前中断（已下载 ${current} / ${p.bytes} 字节），已保留进度，请点击“继续下载”断点续传`,
        "DOWNLOAD_INCOMPLETE",
      );
    }
  }
  signal.throwIfAborted(); state.stage = "verifying"; state.bytesPerSecond = 0;
  try { await verifyDownload(pending, p.bytes, p.sha256, signal); }
  catch (error) {
    signal.throwIfAborted();
    if (isTransientFileLockError(error)) throw fileLockError(pending, error);
    if (isCorruptDownloadError(error)) await quarantineInvalidFile(pending, signal);
    throw error;
  }
  try {
    await retryFileLock(() => fs.promises.rename(pending, final), signal);
  } catch (error) {
    signal.throwIfAborted();
    if (isTransientFileLockError(error)) throw fileLockError(pending, error);
    throw error;
  }
  return final;
}
export function detectiveDownloadStart() {
  if (job) return detectiveDownloadStatus();
  if (detectiveRuntimeChecking()) throw Error('请等待模型与运行环境校验完成。');
  if (process.platform !== "win32" || process.arch !== "x64") throw new Error("此运行包支持 Windows x64");
  if (detectiveWorkspaceBusy()) throw new Error("请先停止画风迭代，再安装环境");
  controller = new AbortController(); const signal = controller.signal, root = directory();
  const chosen = packages(), variant = chosenVariant();
  state=currentState();Object.assign(state,{ stage: "downloading", file: "", downloaded: 0, bytesPerSecond: 0, message: "", error: undefined });
  job = (async () => {
    await fs.promises.mkdir(root, { recursive: true });
    let before = 0; const archives: string[] = [];
    for (const p of chosen) { state.file = p.file; archives.push(await download(p, root, before, signal)); before += p.bytes; }
    signal.throwIfAborted(); state.stage = "extracting"; state.bytesPerSecond = 0;
    const install = path.join(root, `${release.version}-${variant}-${Date.now()}`);
    await fs.promises.mkdir(install);
    for (const file of archives) {
      state.file = path.basename(file); signal.throwIfAborted();
      // Only locally pinned, SHA-256-verified release archives reach the extractor.
      await execute("tar.exe", ["-xf", file, "-C", install], { windowsHide: true, timeout: 30 * 60_000, signal, maxBuffer: 1024 * 1024 });
    }
    state.stage = "checking"; state.file = "Python / CUDA / 模型清单";
    const python = path.join(install, "python", "python.exe"), assets = path.join(install, chosen.find(p => p.kind === "assets")?.directory ?? "novelai-desktop-assets");
    const verified=await validateDetectiveRuntime({python,assets,variant},true);
    if(verified.state!=='passed')throw downloadError(verified.message??'Model verification failed', "RUNTIME_CHECK_FAILED");
    signal.throwIfAborted();
    // Re-read to preserve any new user settings made while downloading.
    const current=readDetectiveConfig();
    const next=updateDetectiveProfile(current,variant,{python,assets});
    saveDetectiveConfig({...next,...(next.selectedVariant===variant?{python,assets,variant}:{})});
    state.stage = "complete"; state.message = "运行环境与模型校验通过，已切换到新版资源。原图片与历史记录保留。";
  })().catch((error: unknown) => {
    const at = state.stage;
    state.stage = signal.aborted ? "cancelled" : "failed";
    state.message = signal.aborted ? "下载已取消，已下载内容保留，可继续下载。" : `安装在 ${at} 阶段失败：请检查网络、磁盘空间、NVIDIA 驱动${variant === "full" ? "与至少 8GB 显存" : "及可用显存"}；原运行环境和模型配置未替换，可重试。`;
    state.error = signal.aborted ? undefined : downloadFailureDiagnostic(error, at, state.file);
  }).finally(() => { state.bytesPerSecond = 0; job = null; controller = null; });
  return detectiveDownloadStatus();
}
