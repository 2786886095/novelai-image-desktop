import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
const mock = vi.hoisted(() => ({ root: "", language:'zh-CN', titles:[] as string[], get: vi.fn(), exec: vi.fn(), validate:vi.fn() }));
vi.mock('./detective-runtime-check',()=>({detectiveRuntimeChecking:()=>false,cancelDetectiveRuntimeCheck:vi.fn(),validateDetectiveRuntime:mock.validate}));
vi.mock("electron", () => ({ app: { getPath: () => mock.root }, dialog: { showOpenDialog: async (options:{title:string}) => {mock.titles.push(options.title);return { canceled: false, filePaths: [mock.root] };} } }));
vi.mock("./store", () => ({ getSetting:()=>mock.language, atomicWriteFileSync: (p: string, s: string) => fs.writeFileSync(p, s) }));
vi.mock("./proxy", () => ({ proxyConfig: () => ({}) }));
vi.mock("axios", () => ({ default: { get: (...args: unknown[]) => mock.get(...args) } }));
vi.mock("./download-request", () => ({ downloadRequest: (_category: string, url: string, options: unknown) => mock.get(url, options) }));
vi.mock("node:child_process", () => ({ execFile: (...args: unknown[]) => mock.exec(...args) }));
vi.mock("./detective-release.json", () => ({ default: { version: "fixture", packages: [{file:"assets.zip",bytes:6,sha256:"bef57ec7f53a6d40beb640a780a639c83bc29ac8a9816f1fc6c5c6dcd93c4721",kind:"assets",variant:"full",directory:"novelai-desktop-assets"},{file:"light.zip",bytes:3,sha256:"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",kind:"assets",variant:"light",directory:"novelai-light-desktop-assets"}] } }));
import { detectiveDownloadVariant, detectiveDownloadStart, detectiveDownloadStatus, detectiveDownloadCancel, detectiveDownloadDirectory, validateRange, verifyDownload, packageUrl } from "./detective-download";
const originalPlatform=Object.getOwnPropertyDescriptor(process,"platform")!;
const originalArch=Object.getOwnPropertyDescriptor(process,"arch")!;
beforeEach(async () => {
  Object.defineProperty(process,"platform",{configurable:true,value:"win32"});
  Object.defineProperty(process,"arch",{configurable:true,value:"x64"});
  mock.root = fs.mkdtempSync(path.join(os.tmpdir(), "detective-download-"));
  mock.get.mockReset(); mock.exec.mockReset();
  mock.validate.mockReset().mockResolvedValue({state:'passed'});
  mock.exec.mockImplementation((...args: unknown[]) => (args.at(-1) as Function)(new Error("fixture extraction failure")));
  detectiveDownloadVariant("full");
  await detectiveDownloadDirectory();
});
afterEach(async () => { detectiveDownloadCancel(); await vi.waitFor(()=>expect(detectiveDownloadStatus().busy).toBe(false),{timeout:5000,interval:20}); vi.restoreAllMocks(); Object.defineProperty(process,"platform",originalPlatform); Object.defineProperty(process,"arch",originalArch); fs.rmSync(mock.root, { recursive: true, force: true }); });
const done = async () => { await vi.waitFor(() => expect(detectiveDownloadStatus().busy).toBe(false),{timeout:5000,interval:20}); return detectiveDownloadStatus(); };
it('uses the current language for the native directory picker',async()=>{
 for(const [language,title] of [['zh-CN','选择模型与运行环境存放位置'],['zh-TW','選擇模型與執行環境儲存位置'],['en-US','Choose model and runtime location'],['ja-JP','モデルと実行環境の保存先を選択'],['ko-KR','모델 및 실행 환경 저장 위치 선택']]){mock.language=language;await detectiveDownloadDirectory();expect(mock.titles.at(-1)).toBe(title);}mock.language='zh-CN';
});
it("pins downloads to the intended public repository", () => {
  expect(packageUrl("assets.zip")).toBe("https://huggingface.co/langbai666/novelai-studio-artist-detective/resolve/main/assets.zip");
  expect(detectiveDownloadStatus().total).toBe(6);
});
it("checks byte size and hash rather than trusting successful HTTP", async () => {
  const p = path.join(mock.root, "fixture"); fs.writeFileSync(p, "abcdef");
  const h = createHash("sha256").update("abcdef").digest("hex");
  await expect(verifyDownload(p, 6, h)).resolves.toBeUndefined();
  await expect(verifyDownload(p, 5, h)).rejects.toThrow("大小");
  await expect(verifyDownload(p, 6, "0".repeat(64))).rejects.toThrow("SHA-256");
});
it("validates resumed HTTP ranges", () => {
  expect(validateRange("bytes 3-5/6", 3, 6)).toBe(true);
  expect(validateRange("bytes 0-5/6", 3, 6)).toBe(false);
  expect(validateRange("bytes 3-5/9", 3, 6)).toBe(false);
  expect(validateRange("bytes 3-999/6", 3, 6)).toBe(false);
  expect(validateRange("bytes 3--1/6", 3, 6)).toBe(false);
});
it("resumes partial bytes without starting duplicate downloads", async () => {
  fs.writeFileSync(path.join(mock.root,"assets.zip.part"),"abc");
  mock.get.mockResolvedValue({status:206,headers:{"content-range":"bytes 3-5/6"},data:Readable.from([Buffer.from("def")])});
  detectiveDownloadStart(); detectiveDownloadStart(); await done();
  expect(mock.get).toHaveBeenCalledTimes(1);
  expect(mock.get.mock.calls[0][1].headers.Range).toBe("bytes=3-");
  expect(mock.exec).toHaveBeenCalledTimes(1);
  expect(fs.readFileSync(path.join(mock.root,"assets.zip"),"utf8")).toBe("abcdef");
  expect(detectiveDownloadStatus().stage).toBe("failed");
  expect(JSON.parse(fs.readFileSync(path.join(mock.root,"artist-detective-runtime.json"),"utf8")).assets).toBeUndefined();
});
it("restarts from zero when the server ignores Range", async () => {
  fs.writeFileSync(path.join(mock.root,"assets.zip.part"),"abc");
  mock.get.mockResolvedValue({status:200,headers:{},data:Readable.from([Buffer.from("abcdef")])});
  detectiveDownloadStart(); await done();
  expect(fs.readFileSync(path.join(mock.root,"assets.zip"),"utf8")).toBe("abcdef");
});
it("rejects corrupt payload before extracting", async () => {
  mock.get.mockResolvedValue({status:200,headers:{},data:Readable.from([Buffer.from("xxxxxx")])});
  detectiveDownloadStart(); await done();
  expect(mock.exec).not.toHaveBeenCalled();
  expect(detectiveDownloadStatus().stage).toBe("failed");
});
it("activates new paths only after successful runtime checks and preserves user data", async () => {
  const cfg = path.join(mock.root,"artist-detective-runtime.json"); fs.writeFileSync(cfg,'{"assets":"existing","directory":"history"}');
  mock.get.mockResolvedValue({status:200,headers:{},data:Readable.from([Buffer.from("abcdef")])});
  mock.exec.mockImplementation((...args: unknown[]) => (args.at(-1) as Function)(null,"RUNTIME_OK",""));
  detectiveDownloadStart(); await done();
  expect(mock.exec).toHaveBeenCalledTimes(1);
  expect(mock.validate).toHaveBeenCalledWith(expect.objectContaining({variant:'full'}),true);
  expect(detectiveDownloadStatus().stage).toBe("complete");
  const next = JSON.parse(fs.readFileSync(cfg,"utf8"));
  expect(next.directory).toBe("history"); expect(next.assets).toContain("novelai-desktop-assets"); expect(next.python).toContain("python.exe");
});
it("keeps partial data and current settings on cancellation", async () => {
  fs.writeFileSync(path.join(mock.root,"assets.zip.part"),"abc");
  const cfg = path.join(mock.root,"artist-detective-runtime.json"); fs.writeFileSync(cfg,'{"assets":"existing"}');
  mock.get.mockImplementation((_url, options) => new Promise((_resolve,reject)=>options.signal.addEventListener("abort",()=>reject(new Error("cancelled")))));
  detectiveDownloadStart(); await vi.waitFor(()=>expect(mock.get).toHaveBeenCalled()); detectiveDownloadCancel(); await done();
  expect(detectiveDownloadStatus().stage).toBe("cancelled");
  expect(fs.readFileSync(path.join(mock.root,"assets.zip.part"),"utf8")).toBe("abc");
  expect(fs.readFileSync(cfg,"utf8")).toBe('{"assets":"existing"}');
});

it("selects only the light bundle, persists choice and activates matching directory", async () => {
  detectiveDownloadVariant("light");
  expect(detectiveDownloadStatus()).toMatchObject({variant:"light",total:3});
  expect(detectiveDownloadStatus().packages.map(p=>p.file)).toEqual(["light.zip"]);
  mock.get.mockResolvedValue({status:200,headers:{},data:Readable.from([Buffer.from("abc")])});
  mock.exec.mockImplementation((...args: unknown[]) => (args.at(-1) as Function)(null,"RUNTIME_OK",""));
  detectiveDownloadStart(); await done();
  expect(detectiveDownloadStatus().stage).toBe("complete");
  const config=JSON.parse(fs.readFileSync(path.join(mock.root,"artist-detective-runtime.json"),"utf8"));
  expect(config).toMatchObject({variant:"light",downloadVariant:"light"});
  expect(config.assets).toContain("novelai-light-desktop-assets");
  expect(mock.validate).toHaveBeenCalledWith(expect.objectContaining({variant:'light'}),true);
  expect(JSON.stringify(mock.exec.mock.calls)).not.toContain("8_000_000_000");
});

it('preserves full resources when a separate light download fails validation',async()=>{
 const cfg=path.join(mock.root,'artist-detective-runtime.json');
 fs.writeFileSync(cfg,JSON.stringify({python:'full-python',assets:'full-assets',variant:'full',directory:'history'}));
 detectiveDownloadVariant('light');
 mock.get.mockResolvedValue({status:200,headers:{},data:Readable.from([Buffer.from('abc')])});
 mock.exec.mockImplementation((...args:unknown[])=>(args.at(-1) as Function)(null,'',''));
 mock.validate.mockResolvedValue({state:'failed',message:'light incompatible'});
 detectiveDownloadStart();await done();
 const c=JSON.parse(fs.readFileSync(cfg,'utf8'));expect(c).toMatchObject({python:'full-python',assets:'full-assets',variant:'full',directory:'history'});
 expect(c.models.full.assets).toBe('full-assets');expect(c.models.light?.assets).toBeUndefined();
 expect(detectiveDownloadStatus().stage).toBe('failed');
 detectiveDownloadVariant('full');expect(detectiveDownloadStatus().stage).toBe('idle');
 detectiveDownloadVariant('light');expect(detectiveDownloadStatus().stage).toBe('failed');
});

it('a successful light install retains the full profile and its download directory',async()=>{
 const cfg=path.join(mock.root,'artist-detective-runtime.json');
 fs.writeFileSync(cfg,JSON.stringify({python:'full-python',assets:'full-assets',variant:'full',downloadDirectory:mock.root,directory:'history'}));
 detectiveDownloadVariant('light');mock.get.mockResolvedValue({status:200,headers:{},data:Readable.from([Buffer.from('abc')])});
 mock.exec.mockImplementation((...args:unknown[])=>(args.at(-1) as Function)(null,'',''));
 detectiveDownloadStart();await done();const c=JSON.parse(fs.readFileSync(cfg,'utf8'));
 expect(c.models.full).toMatchObject({python:'full-python',assets:'full-assets',downloadDirectory:mock.root});
 expect(c.models.light.assets).toContain('novelai-light-desktop-assets');expect(c.directory).toBe('history');
});
it("rejects invalid variants and prevents changing packages while downloading", async () => {
  expect(()=>detectiveDownloadVariant("other" as any)).toThrow("Invalid");
  mock.get.mockImplementation((_url, options) => new Promise((_resolve,reject)=>options.signal.addEventListener("abort",()=>reject(new Error("cancelled")))));
  detectiveDownloadStart(); await vi.waitFor(()=>expect(mock.get).toHaveBeenCalled());
  expect(()=>detectiveDownloadVariant("light")).toThrow("取消");
  detectiveDownloadCancel(); await done();
});

it("rejects unsupported host platforms before starting a download",()=>{
 Object.defineProperty(process,"platform",{configurable:true,value:"linux"});
 expect(()=>detectiveDownloadStart()).toThrow("Windows x64");
 expect(mock.get).not.toHaveBeenCalled();
});

it("reports HTTP status and releases the failed response before extracting", async () => {
  const body = Readable.from([Buffer.from("denied")]);
  mock.get.mockResolvedValue({ status: 403, headers: {}, data: body });
  detectiveDownloadStart(); const status = await done();
  expect(status.error).toMatchObject({ stage: "downloading", file: "assets.zip", code: "DOWNLOAD_HTTP_ERROR", httpStatus: 403 });
  expect(status.error?.message).toContain("HTTP 403");
  expect(body.destroyed).toBe(true); expect(mock.exec).not.toHaveBeenCalled();
});
it("retains a sanitized TLS diagnostic instead of only a generic installation failure", async () => {
  mock.get.mockRejectedValue(Object.assign(new Error("TLS_SENTINEL https://user:fixture-password@cdn.invalid/file?token=fixture-token Authorization: Bearer fixture-bearer"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" }));
  detectiveDownloadStart(); const status = await done();
  expect(status.error).toMatchObject({ stage: "downloading", code: "ERR_TLS_CERT_ALTNAME_INVALID" });
  expect(status.error?.message).toContain("TLS_SENTINEL");
  expect(JSON.stringify(status)).not.toMatch(/fixture-password|fixture-token|fixture-bearer/);
  expect(mock.exec).not.toHaveBeenCalled();
});
it("destroys a live response even when opening the partial file fails", async () => {
  const body = Readable.from([Buffer.from("abcdef")]);
  mock.get.mockResolvedValue({ status: 200, headers: {}, data: body });
  vi.spyOn(fs.promises, "open").mockRejectedValueOnce(Object.assign(new Error("DISK_SENTINEL"), { code: "ENOSPC" }));
  detectiveDownloadStart(); const status = await done();
  expect(status.error).toMatchObject({ stage: "downloading", code: "ENOSPC", message: "DISK_SENTINEL" });
  expect(body.destroyed).toBe(true); expect(mock.exec).not.toHaveBeenCalled();
});
it("keeps a valid partial file on a malformed Content-Range response", async () => {
  fs.writeFileSync(path.join(mock.root, "assets.zip.part"), "abc");
  const body = Readable.from([Buffer.from("def")]);
  mock.get.mockResolvedValue({ status: 206, headers: { "content-range": "bytes 3-999/6" }, data: body });
  detectiveDownloadStart(); const status = await done();
  expect(status.error).toMatchObject({ stage: "downloading", code: "DOWNLOAD_RANGE_MISMATCH", httpStatus: 206 });
  expect(fs.readFileSync(path.join(mock.root, "assets.zip.part"), "utf8")).toBe("abc");
  expect(body.destroyed).toBe(true); expect(mock.exec).not.toHaveBeenCalled();
});
it("preserves separate extraction and CUDA-check reasons without replacing prior paths", async () => {
  const cfg = path.join(mock.root, "artist-detective-runtime.json");
  fs.writeFileSync(cfg, JSON.stringify({ python: "old-python", assets: "old-assets", directory: "history" }));
  mock.get.mockResolvedValue({ status: 200, headers: {}, data: Readable.from([Buffer.from("abcdef")]) });
  mock.exec.mockImplementation((...args: unknown[]) => (args.at(-1) as Function)(Object.assign(new Error("TAR_SENTINEL"), { code: "ENOENT" })));
  detectiveDownloadStart(); let status = await done();
  expect(status.error).toMatchObject({ stage: "extracting", code: "ENOENT", message: "TAR_SENTINEL" });
  mock.exec.mockImplementation((...args: unknown[]) => (args.at(-1) as Function)(null, "", ""));
  mock.validate.mockResolvedValue({ state: "failed", message: "CUDA_SENTINEL unavailable" });
  detectiveDownloadStart(); status = await done();
  expect(status.error).toMatchObject({ stage: "checking", code: "RUNTIME_CHECK_FAILED", message: "CUDA_SENTINEL unavailable" });
  expect(JSON.parse(fs.readFileSync(cfg, "utf8"))).toMatchObject({ python: "old-python", assets: "old-assets", directory: "history" });
});

it("retries transient EBUSY locks when promoting verified .part to final archive", async () => {
  mock.get.mockResolvedValue({ status: 200, headers: {}, data: Readable.from([Buffer.from("abcdef")]) });
  mock.exec.mockImplementation((...args: unknown[]) => (args.at(-1) as Function)(null, "RUNTIME_OK", ""));
  const realRename = fs.promises.rename.bind(fs.promises);
  let remainingLocks = 2;
  vi.spyOn(fs.promises, "rename").mockImplementation(async (from, to) => {
    if (remainingLocks-- > 0) throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    return realRename(from, to);
  });
  detectiveDownloadStart();
  const status = await done();
  expect(status.stage).toBe("complete");
  expect(fs.readFileSync(path.join(mock.root, "assets.zip"), "utf8")).toBe("abcdef");
});

it("preserves original SHA-256 failure even if quarantining the corrupt .part hits EBUSY", async () => {
  mock.get.mockResolvedValue({ status: 200, headers: {}, data: Readable.from([Buffer.from("xxxxxx")]) });
  vi.spyOn(fs.promises, "rename").mockRejectedValue(
    Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }),
  );
  detectiveDownloadStart();
  const status = await done();
  expect(status.stage).toBe("failed");
  expect(status.error).toMatchObject({ stage: "verifying", code: "DOWNLOAD_SHA256_MISMATCH" });
  expect(status.error?.message).toContain("SHA-256");
  expect(mock.exec).not.toHaveBeenCalled();
});

it("keeps partial file for resume when stream ends early instead of quarantining it", async () => {
  mock.get.mockResolvedValueOnce({ status: 200, headers: {}, data: Readable.from([Buffer.from("abc")]) });
  detectiveDownloadStart();
  let status = await done();
  expect(status.stage).toBe("failed");
  expect(status.error).toMatchObject({ stage: "downloading", code: "DOWNLOAD_INCOMPLETE" });
  expect(fs.readFileSync(path.join(mock.root, "assets.zip.part"), "utf8")).toBe("abc");
  expect(fs.readdirSync(mock.root).some((name) => name.includes(".invalid-"))).toBe(false);

  // Clicking retry resumes from byte 3 cleanly without redownloading from 0.
  mock.get.mockResolvedValueOnce({
    status: 206,
    headers: { "content-range": "bytes 3-5/6" },
    data: Readable.from([Buffer.from("def")]),
  });
  mock.exec.mockImplementation((...args: unknown[]) => (args.at(-1) as Function)(null, "RUNTIME_OK", ""));
  detectiveDownloadStart();
  status = await done();
  expect(status.stage).toBe("complete");
  expect(mock.get.mock.calls[1][1].headers.Range).toBe("bytes=3-");
  expect(fs.readFileSync(path.join(mock.root, "assets.zip"), "utf8")).toBe("abcdef");
});

it("does not quarantine an existing final archive when verification hits persistent EBUSY", async () => {
  const finalPath = path.join(mock.root, "assets.zip");
  fs.writeFileSync(finalPath, "abcdef");
  const realOpen = fs.promises.open.bind(fs.promises);
  vi.spyOn(fs.promises, "open").mockImplementation(async (target, flags) => {
    if (String(target) === finalPath && flags === "r") {
      throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    }
    return realOpen(target, flags);
  });
  detectiveDownloadStart();
  await vi.waitFor(() => expect(detectiveDownloadStatus().busy).toBe(false), { timeout: 10000, interval: 50 });
  const status = detectiveDownloadStatus();
  expect(status.stage).toBe("failed");
  expect(status.error).toMatchObject({ stage: "verifying", code: "EBUSY" });
  expect(status.error?.message).toContain("白名单");
  expect(fs.existsSync(finalPath)).toBe(true);
  expect(fs.readdirSync(mock.root).some((name) => name.includes(".invalid-"))).toBe(false);
});
