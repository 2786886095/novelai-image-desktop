import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { featureText } from "../../src/feature-text";
import { isPortableBuild } from "./app-mode";

export type DetectiveScriptName = "artist-detective-live.py" | "artist-detective-check.py";

export const DETECTIVE_BUNDLE_RELATIVE_PATH = [
  "dist-electron",
  "electron",
  "ipc",
  "detective-scripts-bundle.json",
] as const;

const ALLOWED_SCRIPTS = new Set<DetectiveScriptName>([
  "artist-detective-live.py",
  "artist-detective-check.py",
]);
const HEX_SHA256 = /^[a-f0-9]{64}$/;
const MAX_SCRIPT_BYTES = 2 * 1024 * 1024;
const TRANSIENT_FS_LOCK_CODES = new Set(["EBUSY", "EPERM", "EACCES"]);
const RENAME_RETRY_DELAYS_MS = [40, 80, 160];

const PORTABLE_MISSING_TEMPLATE =
  "缺少画风迭代脚本 {file}（路径：{path}）。当前为便携版，运行期间临时目录文件可能已被 360/系统清理或杀毒软件隔离，且自动恢复未成功。请彻底退出后重新打开便携版，或直接改用最新 Setup 安装版覆盖安装（不会丢失已下载的模型和历史记录）。";
const INSTALLED_MISSING_TEMPLATE =
  "缺少画风迭代脚本 {file}（路径：{path}）。该文件可能被杀毒软件（如 360 / Windows 安全中心 / 火绒）误删隔离，或安装不完整，且自动恢复未成功。请先查看杀毒软件隔离区并恢复信任，或彻底退出后下载最新 Setup 安装版覆盖安装（不会丢失已下载的模型和历史记录）。";

type BundledScriptEntry = {
  sha256: string;
  bytes: Buffer;
};

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function normalizeRoot(raw: string): string {
  const resolved = path.resolve(raw);
  const parsed = path.parse(resolved);
  if (resolved === parsed.root) return resolved;
  return resolved.replace(/[\\/]+$/, "");
}

function isRegularFile(file: string): boolean {
  try {
    const stat = fs.lstatSync(file);
    return !stat.isSymbolicLink() && stat.isFile();
  } catch {
    return false;
  }
}

function isWithin(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function errorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error && typeof (error as { code?: unknown }).code === "string") {
    return (error as { code: string }).code;
  }
  return "";
}

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    // Fallback no-op if SharedArrayBuffer is unavailable.
  }
}

function primaryScriptCandidates(name: DetectiveScriptName): string[] {
  const appRoot = normalizeRoot(app.getAppPath());
  const unpackedRoot = /\.asar$/i.test(appRoot) ? `${appRoot}.unpacked` : appRoot;
  const candidates = [path.join(unpackedRoot, "scripts", name)];
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (app.isPackaged && typeof resourcesPath === "string" && resourcesPath.trim()) {
    const fromResources = path.join(normalizeRoot(resourcesPath), "app.asar.unpacked", "scripts", name);
    if (!candidates.some((item) => item.toLowerCase() === fromResources.toLowerCase())) {
      candidates.push(fromResources);
    }
  }
  return candidates;
}

function bundleFileCandidates(): string[] {
  const appRoot = normalizeRoot(app.getAppPath());
  const candidates = [path.join(appRoot, ...DETECTIVE_BUNDLE_RELATIVE_PATH)];
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (app.isPackaged && typeof resourcesPath === "string" && resourcesPath.trim()) {
    const fromResources = path.join(normalizeRoot(resourcesPath), "app.asar", ...DETECTIVE_BUNDLE_RELATIVE_PATH);
    if (!candidates.some((item) => item.toLowerCase() === fromResources.toLowerCase())) {
      candidates.push(fromResources);
    }
  }
  return candidates;
}

function readBundledScript(name: DetectiveScriptName): BundledScriptEntry | null {
  for (const file of bundleFileCandidates()) {
    let raw: string;
    try {
      raw = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    try {
      const parsed = JSON.parse(raw) as {
        schema?: unknown;
        scripts?: Record<string, { sha256?: unknown; bytes?: unknown; base64?: unknown }>;
      };
      if (parsed?.schema !== 1 || !parsed.scripts || typeof parsed.scripts !== "object") continue;
      const entry = parsed.scripts[name];
      if (
        !entry ||
        typeof entry.sha256 !== "string" ||
        !HEX_SHA256.test(entry.sha256) ||
        typeof entry.bytes !== "number" ||
        !Number.isSafeInteger(entry.bytes) ||
        entry.bytes <= 0 ||
        entry.bytes > MAX_SCRIPT_BYTES ||
        typeof entry.base64 !== "string" ||
        !entry.base64.length
      ) {
        continue;
      }
      const bytes = Buffer.from(entry.base64, "base64");
      if (bytes.length !== entry.bytes || sha256Hex(bytes) !== entry.sha256) continue;
      return { sha256: entry.sha256, bytes };
    } catch {
      continue;
    }
  }
  return null;
}

function ensurePlainDirectory(canonicalRoot: string, segments: string[]): string {
  let current = canonicalRoot;
  for (const segment of segments) {
    current = path.join(current, segment);
    try {
      fs.mkdirSync(current);
    } catch (error) {
      if (errorCode(error) !== "EEXIST") throw error;
    }
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw Object.assign(new Error(`Unsafe recovery directory: ${current}`), { code: "DETECTIVE_SCRIPT_LINK" });
    }
    const real = fs.realpathSync(current);
    if (!isWithin(canonicalRoot, real)) {
      throw Object.assign(new Error(`Recovery directory escaped userData: ${current}`), { code: "DETECTIVE_SCRIPT_ESCAPE" });
    }
  }
  return current;
}

function matchesVerifiedTarget(canonicalRoot: string, target: string, expectedSha256: string): boolean {
  if (!isRegularFile(target)) return false;
  try {
    const real = fs.realpathSync(target);
    if (!isWithin(canonicalRoot, real)) return false;
    return sha256Hex(fs.readFileSync(target)) === expectedSha256;
  } catch {
    return false;
  }
}

function renameWithRetry(source: string, destination: string): void {
  let attempt = 0;
  while (true) {
    try {
      fs.renameSync(source, destination);
      return;
    } catch (error) {
      if (!TRANSIENT_FS_LOCK_CODES.has(errorCode(error)) || attempt >= RENAME_RETRY_DELAYS_MS.length) {
        throw error;
      }
      sleepSync(RENAME_RETRY_DELAYS_MS[attempt++]);
    }
  }
}

function materializeBundledScript(name: DetectiveScriptName, bundled: BundledScriptEntry): string {
  const userData = typeof app.getPath === "function" ? app.getPath("userData") : "";
  if (!userData) {
    throw Object.assign(new Error("User data directory unavailable"), { code: "USERDATA_UNAVAILABLE" });
  }
  fs.mkdirSync(userData, { recursive: true });
  const canonicalRoot = fs.realpathSync(userData);
  const versionDir = ensurePlainDirectory(canonicalRoot, ["artist-detective-scripts", bundled.sha256]);
  const target = path.join(versionDir, name);

  if (matchesVerifiedTarget(canonicalRoot, target, bundled.sha256)) {
    return target;
  }
  try {
    const existing = fs.lstatSync(target);
    if (existing.isSymbolicLink() || !existing.isFile()) {
      throw Object.assign(new Error(`Recovered script path is not a regular file: ${target}`), {
        code: "DETECTIVE_SCRIPT_NONREGULAR",
      });
    }
  } catch (error) {
    if (errorCode(error) !== "ENOENT") throw error;
  }

  const temp = path.join(versionDir, `${name}.${process.pid}.${randomUUID()}.tmp`);
  let fd: number | null = null;
  try {
    fd = fs.openSync(temp, "wx", 0o600);
    let offset = 0;
    while (offset < bundled.bytes.length) {
      offset += fs.writeSync(fd, bundled.bytes, offset, bundled.bytes.length - offset);
    }
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    renameWithRetry(temp, target);
  } catch (error) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
    try { fs.unlinkSync(temp); } catch { /* ignore */ }
    if (matchesVerifiedTarget(canonicalRoot, target, bundled.sha256)) {
      return target;
    }
    throw error;
  }

  if (!matchesVerifiedTarget(canonicalRoot, target, bundled.sha256)) {
    throw Object.assign(new Error(`Recovered script could not be verified: ${target}`), {
      code: "DETECTIVE_SCRIPT_QUARANTINED",
    });
  }
  return target;
}

export function missingDetectiveScriptError(
  name: DetectiveScriptName,
  expectedPath: string,
  options?: { language?: string; recoveryError?: unknown },
): Error {
  const template = isPortableBuild() ? PORTABLE_MISSING_TEMPLATE : INSTALLED_MISSING_TEMPLATE;
  const base = featureText(options?.language, template, { file: name, path: expectedPath });
  const code = errorCode(options?.recoveryError);
  const suffix = code ? ` [${code}]` : "";
  return Object.assign(new Error(`${base}${suffix}`), {
    code: "DETECTIVE_SCRIPT_MISSING",
    scriptName: name,
    expectedPath,
  });
}

export function resolveDetectiveScript(
  name: DetectiveScriptName,
  options?: { language?: string; requireExists?: boolean },
): string {
  if (!ALLOWED_SCRIPTS.has(name)) {
    throw new Error(`Unsupported Artist Detective script: ${String(name)}`);
  }
  const candidates = primaryScriptCandidates(name);
  const bundled = readBundledScript(name);

  for (const candidate of candidates) {
    if (!isRegularFile(candidate)) continue;
    if (!bundled) return candidate;
    try {
      if (sha256Hex(fs.readFileSync(candidate)) === bundled.sha256) {
        return candidate;
      }
    } catch {
      // Fall through to self-heal if reading the unpacked file fails (e.g. AV lock/quarantine).
    }
  }

  let recoveryError: unknown;
  if (bundled) {
    try {
      return materializeBundledScript(name, bundled);
    } catch (error) {
      recoveryError = error;
    }
  }

  if (options?.requireExists === false && !app.isPackaged && !recoveryError) {
    return candidates[0];
  }

  throw missingDetectiveScriptError(name, candidates[0], {
    language: options?.language,
    recoveryError,
  });
}
