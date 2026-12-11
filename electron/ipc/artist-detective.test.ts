import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
const mock = vi.hoisted(() => ({ root: "", launch: vi.fn(), token: "FIXTURE_ONLY", open: vi.fn() }));
vi.mock("electron", () => ({ app: { getPath: () => mock.root, getAppPath: () => mock.root }, dialog: { showOpenDialog: vi.fn() }, shell: { openPath: mock.open } }));
vi.mock("node:child_process", () => ({ spawn: (...args: unknown[]) => mock.launch(...args) }));
vi.mock("./store", () => ({ getToken: () => mock.token, getSetting: () => 'zh-CN', getSettings: () => ({apiBaseUrl:'https://api.novelai.net',imageBaseUrl:'https://image.novelai.net'}), atomicWriteFileSync: (file: string, text: string) => fs.writeFileSync(file, text) }));
vi.mock("./local-media-protocol", () => ({ toLocalMediaUrl: (file: string) => "local:" + file }));
vi.mock('./detective-runtime-check',()=>({detectiveRuntimeChecking:()=>false,detectiveRuntimeValidation:()=>({state:'passed'}),validateDetectiveRuntime:vi.fn()}));
import { detectiveStart, detectiveStatus, detectiveStop, detectiveClearResults } from "./artist-detective";
import { DETECTIVE_BUNDLE_RELATIVE_PATH } from "./detective-scripts";
import { desktopWorkersBusy, resetDesktopWorkers, shutdownDesktopWorkers } from "./desktop-worker-lifetime";

describe("desktop Artist Detective bridge", () => {
  let spawned: EventEmitter & { stdin: PassThrough; kill: ReturnType<typeof vi.fn>; pid: undefined };
  beforeEach(() => {
    mock.root = fs.mkdtempSync(path.join(os.tmpdir(), "artist-detective-test-"));
    fs.mkdirSync(path.join(mock.root, "assets"));
    fs.writeFileSync(path.join(mock.root, "assets/manifest.json"), "{}");
    fs.writeFileSync(path.join(mock.root, "python.exe"), "fixture");
    fs.writeFileSync(path.join(mock.root, "reference.png"), "fixture");
    fs.mkdirSync(path.join(mock.root, "scripts"));
    fs.writeFileSync(path.join(mock.root, "scripts/artist-detective-live.py"), "fixture");
    fs.writeFileSync(path.join(mock.root, "artist-detective-runtime.json"), JSON.stringify({ python: path.join(mock.root, "python.exe"), assets: path.join(mock.root, "assets") }));
    spawned = Object.assign(new EventEmitter(), { stdin: new PassThrough(), kill: vi.fn(), pid: undefined });
    mock.launch.mockReset().mockReturnValue(spawned);
  });
  afterEach(() => { spawned.emit("close", 0); fs.rmSync(mock.root, { recursive: true, force: true }); });
  const request = () => ({ image: path.join(mock.root, "reference.png"), prompt: "1girl, standing", style: "cel shading", budget: 300 });
  it("stops only the owned run and preserves its in-flight result", async () => {
    const {spawn} = await vi.importActual<typeof import("node:child_process")>("node:child_process");
    const script = `const fs=require('fs'),p=require('path');let input='';
      process.stdin.on('data',c=>input+=c); process.stdin.on('end',()=>{
        const dir=JSON.parse(input).output;const t=setInterval(()=>{
          if(fs.existsSync(p.join(dir,'STOP'))){fs.writeFileSync(p.join(dir,'result.fixture'),'finished');clearInterval(t);}
        },25);
      });`;
    const worker = spawn(process.execPath, ["-e", script], {windowsHide:true});
    mock.launch.mockReturnValueOnce(worker);
    try {
      const {directory} = await detectiveStart(request());
      await expect(detectiveClearResults({directory:directory!,deleteImages:false})).rejects.toThrow();
      const cfg = path.join(mock.root,"artist-detective-runtime.json");
      const foreign = path.join(mock.root,"not-ours"); fs.mkdirSync(foreign);
      fs.writeFileSync(cfg, JSON.stringify({...JSON.parse(fs.readFileSync(cfg,"utf8")),directory:foreign,pid:process.pid}));
      detectiveStop();
      await vi.waitFor(()=>expect(worker.exitCode).toBe(0));
      expect(fs.readFileSync(path.join(directory!,"result.fixture"),"utf8")).toBe("finished");
      expect(fs.existsSync(path.join(foreign,"STOP"))).toBe(false);
      expect(detectiveStatus().running).toBe(false);
    } finally { worker.kill(); }
  });
  it("quit/update escalates a stuck real worker, awaits bridge cleanup and permits a failed-update reset", async () => {
    const {spawn} = await vi.importActual<typeof import("node:child_process")>("node:child_process");
    const worker = spawn(process.execPath, ["-e","process.stdin.resume();setInterval(()=>{},1000)"], {windowsHide:true});
    mock.launch.mockReturnValueOnce(worker);
    try {
      const {directory} = await detectiveStart(request());
      await shutdownDesktopWorkers();
      expect(fs.existsSync(path.join(directory!,"STOP"))).toBe(true);
      expect(worker.signalCode ?? worker.exitCode).not.toBeNull();
      expect(detectiveStatus().running).toBe(false);
      expect(desktopWorkersBusy()).toBe(false);
      await expect(detectiveStart(request())).rejects.toThrow("shutting down");
      resetDesktopWorkers();
      expect((await detectiveStart(request())).running).toBe(true);
    } finally { resetDesktopWorkers(); worker.kill(); }
  });
  it("a repeated Stop cannot extend the grace period on a stuck worker", async () => {
    await detectiveStart(request());
    vi.useFakeTimers();
    try {
      detectiveStop(); vi.advanceTimersByTime(180_000);
      detectiveStop(); expect(spawned.kill).not.toHaveBeenCalled();
      vi.advanceTimersByTime(10_000);
      expect(spawned.kill).toHaveBeenCalledExactlyOnceWith("SIGKILL");
    } finally { vi.useRealTimers(); }
  });
  it("shutdown during bridge startup prevents the late worker spawn", async () => {
    const starting = detectiveStart(request());
    const stopped = shutdownDesktopWorkers();
    try {
      await expect(starting).rejects.toThrow();
      await stopped;
      expect(mock.launch).not.toHaveBeenCalled();
      expect(desktopWorkersBusy()).toBe(false);
    } finally { resetDesktopWorkers(); }
  });
  it("keeps credentials out of argv, environment overrides and persistent config", async () => {
    const status = await detectiveStart(request());
    expect(status.ready).toBe(true);
    expect(status.budget).toBe(300);
    const [exe, args, options] = mock.launch.mock.calls[0];
    expect(JSON.stringify([exe, args, options])).not.toContain(mock.token);
    const body = JSON.parse(spawned.stdin.read().toString());
    expect(body.token).toBe(mock.token);
    expect(body.budget).toBe(300);
    expect(body.prompt).toBe("1girl, standing");
    expect(fs.readFileSync(path.join(mock.root, "artist-detective-runtime.json"), "utf8")).not.toContain(mock.token);
  });
  it("rejects a second worker and invalid image budgets", async () => {
    await expect(detectiveStart({ ...request(), budget: 301 })).rejects.toThrow("偶数");
    await detectiveStart(request());
    await expect(detectiveStart(request())).rejects.toThrow("正在运行");
    expect(mock.launch).toHaveBeenCalledTimes(1);
  });
  it("reports process errors instead of staying stuck at loading", async () => {
    await detectiveStart(request());
    spawned.emit("error", new Error("fixture spawn error"));
    spawned.emit("close", 1);
    expect(detectiveStatus().stage).toBe("failed");
    expect(detectiveStatus().message).toContain("启动失败");
  });
  it("ranks completed runs by fresh-seed finalists, not the larger search-seed score", async () => {
    const status = await detectiveStart(request());
    spawned.emit("close", 0);
    const directory = status.directory!;
    fs.mkdirSync(path.join(directory, "search"));
    const row = (phase: string, score: number) => ({ phase, mean_score: score,
      artists: [{ tag: "fixture_artist", weight: 1 }], renders: [{ image: path.join(mock.root, "reference.png"), score }] });
    fs.writeFileSync(path.join(directory, "search/round-00.json"), JSON.stringify({ results: [row("round-00", 0.99)] }));
    fs.writeFileSync(path.join(directory, "search/finalists.json"), JSON.stringify({ results: [row("finalists", 0.7)] }));
    expect(detectiveStatus().candidates).toHaveLength(1);
    expect(detectiveStatus().best).toBe(0.7);
    expect(detectiveStatus().candidates[0].phase).toBe("finalists");
  });
  it("self-heals missing unpacked runner from the sealed bundle before launching", async () => {
    const scriptBody = Buffer.from("def configure_parameters():\n    return 'recovered'\n", "utf8");
    const sha256 = crypto.createHash("sha256").update(scriptBody).digest("hex");
    const bundlePath = path.join(mock.root, ...DETECTIVE_BUNDLE_RELATIVE_PATH);
    fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
    fs.writeFileSync(bundlePath, JSON.stringify({
      schema: 1,
      scripts: { "artist-detective-live.py": { sha256, bytes: scriptBody.length, base64: scriptBody.toString("base64") } },
    }));
    fs.unlinkSync(path.join(mock.root, "scripts/artist-detective-live.py"));

    const status = await detectiveStart(request());
    expect(status.running).toBe(true);
    const [, args] = mock.launch.mock.calls[0];
    const launchedRunner = args[args.length - 1] as string;
    expect(launchedRunner).toContain(path.join("artist-detective-scripts", sha256, "artist-detective-live.py"));
    expect(fs.readFileSync(launchedRunner)).toEqual(scriptBody);
  });
  it("reports clear Chinese recovery instructions if runner is missing and unrecoverable", async () => {
    fs.unlinkSync(path.join(mock.root, "scripts/artist-detective-live.py"));
    await expect(detectiveStart(request())).rejects.toThrow(/缺少画风迭代脚本 artist-detective-live\.py.*Setup 安装版/);
  });
});
