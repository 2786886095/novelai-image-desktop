import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const mock = vi.hoisted(() => ({
  appPath: "",
  userData: "",
  isPackaged: true,
}));

vi.mock("electron", () => ({
  app: {
    getAppPath: () => mock.appPath,
    getPath: (name: string) => (name === "userData" ? mock.userData : mock.userData),
    get isPackaged() {
      return mock.isPackaged;
    },
  },
}));

import {
  DETECTIVE_BUNDLE_RELATIVE_PATH,
  resolveDetectiveScript,
} from "./detective-scripts";
import { bundleDetectiveScripts } from "../../scripts/bundle-detective-scripts.mjs";

const sha256 = (bytes: Buffer | string) => crypto.createHash("sha256").update(bytes).digest("hex");

function writeSealedBundle(appRoot: string, entries: Record<string, string>) {
  const file = path.join(appRoot, ...DETECTIVE_BUNDLE_RELATIVE_PATH);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const scripts = Object.fromEntries(
    Object.entries(entries).map(([name, text]) => {
      const buf = Buffer.from(text, "utf8");
      return [name, { sha256: sha256(buf), bytes: buf.length, base64: buf.toString("base64") }];
    }),
  );
  fs.writeFileSync(file, JSON.stringify({ schema: 1, scripts }, null, 2), "utf8");
  return scripts;
}

describe("Artist Detective script bundling & self-healing resolver", () => {
  let root = "";
  let savedPortableDir: string | undefined;
  let savedResourcesPath: string | undefined;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "detective-scripts-test-"));
    mock.appPath = path.join(root, "resources", "app.asar");
    mock.userData = path.join(root, "userData");
    mock.isPackaged = true;
    fs.mkdirSync(mock.appPath, { recursive: true });
    fs.mkdirSync(mock.userData, { recursive: true });
    savedPortableDir = process.env.PORTABLE_EXECUTABLE_DIR;
    delete process.env.PORTABLE_EXECUTABLE_DIR;
    savedResourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (savedPortableDir === undefined) delete process.env.PORTABLE_EXECUTABLE_DIR;
    else process.env.PORTABLE_EXECUTABLE_DIR = savedPortableDir;
    Object.defineProperty(process, "resourcesPath", {
      value: savedResourcesPath,
      configurable: true,
      writable: true,
    });
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("bundles the real repository scripts with exact byte length and SHA-256", () => {
    const stage = path.join(root, "repo-stage");
    fs.mkdirSync(path.join(stage, "scripts"), { recursive: true });
    const repoRoot = path.resolve(import.meta.dirname, "../..");
    for (const name of ["artist-detective-live.py", "artist-detective-check.py"]) {
      fs.copyFileSync(path.join(repoRoot, "scripts", name), path.join(stage, "scripts", name));
    }
    const { output, scripts } = bundleDetectiveScripts(stage);
    expect(fs.existsSync(output)).toBe(true);
    const parsed = JSON.parse(fs.readFileSync(output, "utf8"));
    expect(parsed.schema).toBe(1);
    for (const name of ["artist-detective-live.py", "artist-detective-check.py"]) {
      const actual = fs.readFileSync(path.join(repoRoot, "scripts", name));
      expect(scripts[name].bytes).toBe(actual.length);
      expect(scripts[name].sha256).toBe(sha256(actual));
      expect(Buffer.from(parsed.scripts[name].base64, "base64").equals(actual)).toBe(true);
    }
  });

  it("uses the primary app.asar.unpacked script when present and matching (case-insensitive .ASAR + trailing slash)", () => {
    const content = "def configure_parameters():\n    return True\n";
    mock.appPath = path.join(root, "resources", "app.ASAR") + path.sep;
    const unpacked = path.join(root, "resources", "app.ASAR.unpacked", "scripts", "artist-detective-live.py");
    fs.mkdirSync(path.dirname(unpacked), { recursive: true });
    fs.writeFileSync(unpacked, content, "utf8");
    writeSealedBundle(path.join(root, "resources", "app.ASAR"), { "artist-detective-live.py": content });

    const resolved = resolveDetectiveScript("artist-detective-live.py");
    expect(resolved).toBe(unpacked);
  });

  it("self-heals from the sealed bundle into persistent userData when unpacked script is deleted", () => {
    const liveContent = "def configure_parameters():\n    return 'live'\n";
    const checkContent = "print('DETECTIVE_CHECK_OK:{}')\n";
    const scripts = writeSealedBundle(mock.appPath, {
      "artist-detective-live.py": liveContent,
      "artist-detective-check.py": checkContent,
    });

    const recoveredLive = resolveDetectiveScript("artist-detective-live.py");
    expect(recoveredLive).toBe(
      path.join(fs.realpathSync(mock.userData), "artist-detective-scripts", scripts["artist-detective-live.py"].sha256, "artist-detective-live.py"),
    );
    expect(fs.readFileSync(recoveredLive, "utf8")).toBe(liveContent);

    // Subsequent resolution reuses the verified file idempotently without rewriting.
    const writeSpy = vi.spyOn(fs, "writeSync");
    const renameSpy = vi.spyOn(fs, "renameSync");
    expect(resolveDetectiveScript("artist-detective-live.py")).toBe(recoveredLive);
    expect(writeSpy).not.toHaveBeenCalled();
    expect(renameSpy).not.toHaveBeenCalled();
    writeSpy.mockRestore();
    renameSpy.mockRestore();

    const recoveredCheck = resolveDetectiveScript("artist-detective-check.py", { requireExists: false });
    expect(fs.readFileSync(recoveredCheck, "utf8")).toBe(checkContent);
  });

  it("self-heals when the unpacked script is corrupted/truncated relative to the sealed bundle", () => {
    const liveContent = "def configure_parameters():\n    return 'intact'\n";
    const unpacked = path.join(root, "resources", "app.asar.unpacked", "scripts", "artist-detective-live.py");
    fs.mkdirSync(path.dirname(unpacked), { recursive: true });
    fs.writeFileSync(unpacked, "", "utf8");
    writeSealedBundle(mock.appPath, { "artist-detective-live.py": liveContent });

    const recovered = resolveDetectiveScript("artist-detective-live.py");
    expect(recovered).not.toBe(unpacked);
    expect(fs.readFileSync(recovered, "utf8")).toBe(liveContent);
  });

  it("retries transient Windows file-lock errors during recovery rename", () => {
    const liveContent = "def configure_parameters():\n    return 'retried'\n";
    writeSealedBundle(mock.appPath, { "artist-detective-live.py": liveContent });

    const realRename = fs.renameSync;
    let remainingLocks = 2;
    vi.spyOn(fs, "renameSync").mockImplementation((oldPath, newPath) => {
      if (remainingLocks-- > 0) {
        throw Object.assign(new Error("EBUSY: locked"), { code: "EBUSY" });
      }
      return realRename(oldPath, newPath);
    });

    const recovered = resolveDetectiveScript("artist-detective-live.py");
    expect(fs.readFileSync(recovered, "utf8")).toBe(liveContent);
    expect(remainingLocks).toBe(-1);
  });

  it("refuses symlinked recovery directories inside userData", () => {
    const liveContent = "def configure_parameters():\n    return 'safe'\n";
    writeSealedBundle(mock.appPath, { "artist-detective-live.py": liveContent });
    const outside = path.join(root, "outside");
    fs.mkdirSync(outside, { recursive: true });
    fs.symlinkSync(
      outside,
      path.join(mock.userData, "artist-detective-scripts"),
      process.platform === "win32" ? "junction" : "dir",
    );

    expect(() => resolveDetectiveScript("artist-detective-live.py")).toThrow(/DETECTIVE_SCRIPT_LINK/);
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  it("throws actionable localized guidance for both installed and portable builds when recovery fails", () => {
    // Installed build (zh-CN + en-US)
    expect(() => resolveDetectiveScript("artist-detective-live.py", { language: "zh-CN" })).toThrow(
      /缺少画风迭代脚本 artist-detective-live\.py.*杀毒软件.*Setup 安装版/,
    );
    expect(() => resolveDetectiveScript("artist-detective-live.py", { language: "en-US" })).toThrow(
      /Missing style iteration script artist-detective-live\.py.*Antivirus software.*Setup installer/,
    );

    // Portable build (zh-CN + en-US)
    process.env.PORTABLE_EXECUTABLE_DIR = path.join(root, "portable-host");
    expect(() => resolveDetectiveScript("artist-detective-live.py", { language: "zh-CN" })).toThrow(
      /缺少画风迭代脚本 artist-detective-live\.py.*便携版.*临时目录.*Setup 安装版/,
    );
    expect(() => resolveDetectiveScript("artist-detective-live.py", { language: "en-US" })).toThrow(
      /Missing style iteration script artist-detective-live\.py.*Portable builds.*temporary folder.*Setup installer/,
    );
  });

  it("includes recovery error code when antivirus blocks writing into userData", () => {
    const liveContent = "def configure_parameters():\n    return 'blocked'\n";
    writeSealedBundle(mock.appPath, { "artist-detective-live.py": liveContent });
    const realOpen = fs.openSync;
    vi.spyOn(fs, "openSync").mockImplementation(((file: fs.PathLike, flags?: fs.OpenMode, mode?: fs.Mode | null) => {
      if (flags === "wx") {
        throw Object.assign(new Error("EPERM: blocked by AV"), { code: "EPERM" });
      }
      return realOpen(file, flags as fs.OpenMode, mode as fs.Mode | undefined);
    }) as typeof fs.openSync);

    expect(() => resolveDetectiveScript("artist-detective-live.py", { language: "zh-CN" })).toThrow(
      /缺少画风迭代脚本 artist-detective-live\.py.*\[EPERM\]/,
    );
  });

  it("falls back to process.resourcesPath unpacked path when app.getAppPath() lacks it", () => {
    const content = "def configure_parameters():\n    return 'res'\n";
    const altResources = path.join(root, "alt-resources");
    const altUnpacked = path.join(altResources, "app.asar.unpacked", "scripts", "artist-detective-live.py");
    fs.mkdirSync(path.dirname(altUnpacked), { recursive: true });
    fs.writeFileSync(altUnpacked, content, "utf8");
    Object.defineProperty(process, "resourcesPath", {
      value: altResources,
      configurable: true,
      writable: true,
    });

    expect(resolveDetectiveScript("artist-detective-live.py")).toBe(altUnpacked);
  });
});
