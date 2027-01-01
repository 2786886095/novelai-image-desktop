import { assertUpdateOutputProtection } from "./update-output-protection";
import { installedAppDir } from "./app-mode";
import { getSettings, readStore } from "./store";
import { app } from "electron";
import type { BrowserWindow } from "electron";
import axios from "axios";
import { createHash } from "crypto";
import { spawn } from "child_process";
import { createReadStream, createWriteStream } from "fs";
import { mkdir, rm, lstat } from "fs/promises";
import { basename, join } from "path";
import { Transform } from "stream";
import { pipeline } from "stream/promises";
import type { UpdateProgressEvent } from "../../src/types";
import { proxyConfigForUrl } from "./proxy";
import {
  latestGithubRelease, GITHUB_LATEST_YAML_URL, GITHUB_RELEASE_URL, GITHUB_RELEASE_API_URL,
  CNB_LATEST_YAML_URL, cnbPinnedAssetUrl, updateSourceOrder,
  compareVersions,
  type RemoteReleaseAsset, type UpdateSource,
} from "./update";
import type {AppUpdateAdapter,AppUpdatePlan} from './agent-app-update';


let getMainWindow: (() => BrowserWindow | null) | undefined;
let prepareInstall: () => Promise<void> = async () => {};
let installFailed:()=>void=()=>{};
let downloadedInstallerPath = "";
let downloadedVersion = "";
let downloadInFlight: Promise<{ ok: boolean; message: string; source?: UpdateSource }> | null = null;
let installLaunchInFlight = false;
let automaticInstallTimer: NodeJS.Timeout | null = null;
let updateLease:symbol|null=null;
let downloadedSha512='';
const trustedPlans=new WeakMap<AppUpdatePlan,{asset:RemoteReleaseAsset;source:UpdateSource}>();

export function reserveAppUpdate():symbol {
 if(updateLease||downloadInFlight||installLaunchInFlight||automaticInstallTimer)throw Error('已有软件更新任务');
 return updateLease=Symbol('app-update');
}
export function releaseAppUpdate(lease:symbol){if(updateLease===lease)updateLease=null;}
export function appUpdateBusy(){return Boolean(updateLease||downloadInFlight||installLaunchInFlight||automaticInstallTimer);}

function send(payload: UpdateProgressEvent) {
  const mainWindow = getMainWindow?.();
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
  mainWindow.webContents.send("app:updateEvent", payload);
}

/** Retains the existing startup wiring contract used by electron/main.ts. */
export function wireAutoUpdater(getWindow: () => BrowserWindow | null, beforeInstall: () => Promise<void> = async () => {},onInstallFailure:()=>void=()=>{}) {
  getMainWindow = getWindow;
  prepareInstall = beforeInstall;
  installFailed=onInstallFailure;
}

function safeAssetName(value: string): string {
  const name = basename(String(value ?? "").trim());
  if (!name || name !== value || /[\\/]/.test(name)) throw new Error("更新文件名不安全");
  return name;
}

function findAsset(assets: RemoteReleaseAsset[], name: string): RemoteReleaseAsset {
  const found = assets.find((asset) => asset.name === name);
  if (!found) throw new Error(`远程发行版缺少 ${name}`);
  return found;
}

function validateDownloadUrl(url: string, source: UpdateSource) {
  const parsed = new URL(url);
  const allowed = source === "cnb"
    ? new Set(["cnb.cool", "asset.cnb.cool"])
    : new Set(["github.com", "api.github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"]);
  if (parsed.protocol !== "https:" || parsed.port || parsed.username || parsed.password || !allowed.has(parsed.hostname)) {
    throw new Error(`拒绝不受信任的更新地址：${parsed.hostname}`);
  }
}

const accessFailure = (e:any) => [403,404,408,429,500,502,503,504,618].includes(e?.response?.status)
  || ['ENOTFOUND','ETIMEDOUT','ECONNABORTED','ECONNRESET','EAI_AGAIN','ECONNREFUSED'].includes(e?.code);

function downloadAdvice(asset:string,host:string,e:any,source:UpdateSource="github") {
  const reason=e?.response?.status ? `HTTP ${e.response.status}` : String(e?.code || "连接失败");
  const page=source==="cnb"?"CNB.cool 发行页":"GitHub 发行页";
  return new Error(`${asset}：${host} 返回 ${reason}。请检查更新代理或切换节点，也可从 ${page}手动下载。`);
}

// Only read-only requests for the same release asset. No implicit cross-mirror
// fallback, implicit direct retry, persisted signed URL, or change to installation policy.
async function requestAsset(asset: RemoteReleaseAsset, type:"stream"|"text",signal?:AbortSignal,source:UpdateSource="github") {
  const candidates=[asset.url];
  if (source==="github" && asset.id && Number.isSafeInteger(asset.id) && asset.id>0)
    candidates.push(`${GITHUB_RELEASE_API_URL.replace(/latest$/, "assets")}/${asset.id}?download=${Date.now()}`);
  const settings=getSettings();
  for (let i=0;i<candidates.length;i++) {
    let url=candidates[i];
    for(let hops=0;;hops++) {
      validateDownloadUrl(url,source); signal?.throwIfAborted();
      const target=new URL(url);
      try {
        const res=await axios.get(url,{
          ...await proxyConfigForUrl("update",target.origin+target.pathname,settings),
          responseType:type, timeout:type==="text"?20_000:60_000, maxRedirects:0, signal,
          ...(type==="text"?{maxContentLength:64*1024,transformResponse:[(body:unknown)=>body]}:{}),
          headers:{Accept:"application/octet-stream","Cache-Control":"no-cache"},
          validateStatus:status=>status===200 || [301,302,303,307,308].includes(status),
        });
        if ([301,302,303,307,308].includes(res.status)) {
          res.data?.destroy?.();
          if(!res.headers.location || hops>=8)throw Error("更新下载重定向异常");
          url=new URL(res.headers.location,url).href;
          continue;
        }
        if (/text\/html|application\/json/i.test(String(res.headers?.["content-type"]))) {
          res.data?.destroy?.();
          const page=source==="cnb"?"CNB.cool 发行页":"GitHub 发行页";
          throw Error(`更新下载返回了网页或元数据，而不是发行附件。请检查代理或从 ${page}手动下载。`);
        }
        return res;
      } catch(e:any) {
        e?.response?.data?.destroy?.(); signal?.throwIfAborted();
        if(!accessFailure(e))throw e;
        if(i+1===candidates.length)throw downloadAdvice(asset.name,target.hostname,e,source);
        break;
      }
    }
  }
  throw Error("发行附件不可用");
}

async function sha512Base64(path: string): Promise<string> {
  const hash = createHash("sha512");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("base64");
}

async function downloadAsset(
  asset: RemoteReleaseAsset,
  destination: string,
  expectedSize: number,
  progressState: { completed: number; total: number },
  signal?:AbortSignal,
  progress?:(percent:number)=>void,
  source:UpdateSource="github",
) {
  const response = await requestAsset(asset,"stream",signal,source);
  let received = 0;
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      received += chunk.length;
      if(expectedSize>0&&received>expectedSize){callback(new Error('更新文件超出清单大小'));return;}
      const percent = progressState.total > 0
        ? Math.min(99, Math.round(((progressState.completed + received) / progressState.total) * 100))
        : 0;
      send({ kind: "progress", percent });
      progress?.(percent);
      callback(null, chunk);
    },
  });
  try {
    await pipeline(response.data, meter, createWriteStream(destination),{signal});
  } catch (error) {
    await rm(destination, { force: true });
    throw error;
  }
  if (expectedSize > 0 && received !== expectedSize) {
    await rm(destination, { force: true });
    throw new Error(`${asset.name} 大小校验失败`);
  }
  progressState.completed += received;
}

async function readTextAsset(asset: RemoteReleaseAsset, signal?:AbortSignal, source:UpdateSource="github"): Promise<string> {
  const response = await requestAsset(asset,"text",signal,source);
  return String(response.data ?? "");
}

function parseLatestYamlSha512(payload: string): string {
  const match = payload.match(/^sha512\s*:\s*["']?([^\s"']+)["']?\s*$/im);
  return match?.[1] ?? "";
}

const isFailoverEligibleError = (error: any): boolean => {
  if (accessFailure(error)) return true;
  const msg = String(error?.message ?? "");
  return /返回 HTTP \d+|返回 连接失败|返回了网页或元数据|重定向异常|发行附件不可用|ETIMEDOUT|ECONNRESET|ECONNABORTED|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|timeout/i.test(msg);
};

async function planAppUpdateForSource(source: UpdateSource, signal?: AbortSignal): Promise<AppUpdatePlan> {
  signal?.throwIfAborted();
  let version:string, setup:RemoteReleaseAsset, manifest:string;
  const validVersion=(value:string)=>/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(value);
  const parseManifestSetup=(yamlText:string)=>{
    const parser=require("js-yaml");
    const doc=parser.load(yamlText,{schema:parser.JSON_SCHEMA});
    const parsedVersion=String(doc?.version??"");
    if(!validVersion(parsedVersion))throw Error("发行版本格式无效");
    const name=`Langbai-NovelAI-Studio-Setup-${parsedVersion}.exe`;
    const matches=Array.isArray(doc.files)?doc.files.filter((f:any)=>f?.url===name):[];
    if(matches.length!==1 || doc.path!==name || matches[0].sha512!==doc.sha512)throw Error("更新清单的安装包与校验值不一致");
    const pinnedUrl=source==="cnb"
      ? cnbPinnedAssetUrl(parsedVersion,name)
      : GITHUB_RELEASE_URL.replace(/latest$/,`download/v${parsedVersion}/${name}`);
    return {version:parsedVersion,setup:{name,size:matches[0].size,url:pinnedUrl}};
  };
  if(source==="cnb") {
    // Public CNB.cool release manifest; never use a floating "latest" installer URL.
    manifest=await readTextAsset({name:"latest.yml",url:CNB_LATEST_YAML_URL},signal,"cnb");
    ({version,setup}=parseManifestSetup(manifest));
  } else {
    let release;
    try { release=await latestGithubRelease(); }
    catch(e) { signal?.throwIfAborted(); if(!accessFailure(e))throw e; }
    signal?.throwIfAborted();
    if(release) {
      version=release.version;
      if(!validVersion(version))throw Error('发行版本格式无效');
      setup=findAsset(release.assets,`Langbai-NovelAI-Studio-Setup-${version}.exe`);
      manifest=await readTextAsset(findAsset(release.assets,"latest.yml"),signal,"github");
    } else {
      // API quota is shared by users of an exit node. The public manifest is
      // independently available; never use a floating "latest" installer URL.
      manifest=await readTextAsset({name:"latest.yml",url:GITHUB_LATEST_YAML_URL},signal,"github");
      ({version,setup}=parseManifestSetup(manifest));
    }
  }
  const sourceLabel = source === "cnb" ? "CNB.cool" : "GitHub";
  const expectedHash = parseLatestYamlSha512(manifest);
  if (!/^[A-Za-z0-9+/]{86}==$/.test(expectedHash)) throw new Error(`${sourceLabel} 更新清单缺少完整性校验值`);
  const manifestVersion=/^version:\s*["']?([^\s"']+)/m.exec(manifest)?.[1];
  const manifestPath=/^path:\s*["']?([^\r\n"']+)/m.exec(manifest)?.[1]?.trim();
  if(manifestVersion!==version||manifestPath!==setup.name||setup.name!==`Langbai-NovelAI-Studio-Setup-${version}.exe`)throw Error('发行版与更新清单版本或安装包不一致');
  if(!Number.isSafeInteger(setup.size)||setup.size===undefined||setup.size<=0||setup.size>2*1024*1024*1024)throw Error('安装包大小无效');
  validateDownloadUrl(setup.url,source);
  const plan=Object.freeze({version:version,bytes:setup.size,sha512:expectedHash,sourceUrl:setup.url});
  trustedPlans.set(plan,{asset:{...setup},source});return plan;
}

export async function planAppUpdate(signal?:AbortSignal, preferredSource?:string):Promise<AppUpdatePlan>{
  signal?.throwIfAborted();
  const order = updateSourceOrder(preferredSource ?? getSettings()?.updateSource);
  let lastError: unknown;
  for (let i = 0; i < order.length; i++) {
    try {
      return await planAppUpdateForSource(order[i], signal);
    } catch (error) {
      signal?.throwIfAborted();
      lastError = error;
      if (i + 1 >= order.length || !isFailoverEligibleError(error)) {
        throw error;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError ?? "更新规划失败"));
}

async function downloadPlan(plan:AppUpdatePlan,signal?:AbortSignal,progress?:(percent:number)=>void):Promise<{path:string;version:string}>{
  const entry=trustedPlans.get(plan);if(!entry)throw Error('更新计划不是本机查询结果');
  const {asset:setup,source}=entry;
  signal?.throwIfAborted();

  const updateDir = join(app.getPath("temp"), "langbai-novelai-update", plan.version);
  await mkdir(updateDir, { recursive: true });
  const installerPath = join(updateDir, safeAssetName(setup.name));
  const expectedSize = setup.size ?? 0;
  await downloadAsset(
    setup,
    installerPath,
    expectedSize,
    { completed: 0, total: expectedSize },
    signal,progress,source,
  );
  signal?.throwIfAborted();
  if (await sha512Base64(installerPath) !== plan.sha512) {
    await rm(installerPath, { force: true });
    throw new Error(`${source === "cnb" ? "CNB.cool" : "GitHub"} 安装包完整性校验失败`);
  }
  downloadedSha512=plan.sha512;
  return { path: installerPath, version: plan.version };
}

async function runDownload(preferredSource: string): Promise<{ ok: boolean; message: string; source?: UpdateSource }> {
  if (process.platform !== "win32") {
    return { ok: false, message: "当前平台请从发行页面手动下载安装包。" };
  }
  try { assertUpdateOutputProtection(installedAppDir(), readStore(), {installerMigratesWorkspace:true,comfyUserData:app.getPath("userData")}); }
  catch (error) { const message = error instanceof Error ? error.message : String(error); send({ kind: "error", message }); return { ok: false, message }; }
  downloadedInstallerPath = "";
  downloadedVersion = "";
  send({ kind: "checking" });

  const order = updateSourceOrder(preferredSource);
  const errors: string[] = [];
  for (let i = 0; i < order.length; i++) {
    const source = order[i];
    try {
      const plan = await planAppUpdateForSource(source);
      const result = await downloadPlan(plan);
      downloadedInstallerPath = result.path;
      downloadedVersion = result.version;
      send({ kind: "progress", percent: 100 });
      send({ kind: "downloaded", version: result.version });
      scheduleAutomaticInstall();
      return { ok: true, message: "安装包下载完成，正在自动重启安装", source };
    } catch (error: any) {
      const label = source === "cnb" ? "CNB.cool" : "GitHub";
      errors.push(`${label}：${error?.message ?? String(error)}`);
      if (i + 1 >= order.length || !isFailoverEligibleError(error)) {
        break;
      }
    }
  }

  const message = `更新下载失败：${errors.join("；")}`;
  send({ kind: "error", message });
  return { ok: false, message };
}

/** Download from the preferred official source with automatic failover (GitHub <-> CNB.cool). */
export function downloadUpdate(preferredSource: string = "github"): Promise<{ ok: boolean; message: string; source?: UpdateSource }> {
  if(updateLease||installLaunchInFlight)return Promise.resolve({ok:false,message:'软件更新已交接，请等待当前任务完成'});
  if(automaticInstallTimer)return Promise.resolve({ok:true,message:'安装包已验证，正在准备自动安装'});
  if (!downloadInFlight) {
    downloadInFlight = runDownload(preferredSource).finally(() => {
      downloadInFlight = null;
    });
  }
  return downloadInFlight;
}

/** Silent upgrade; NSIS retains the registered installation scope and directory. */
export function automaticInstallerArgs(): string[] {
  return ["/S", "--updated", "--force-run"];
}

function scheduleAutomaticInstall() {
  if (automaticInstallTimer) clearTimeout(automaticInstallTimer);
  automaticInstallTimer = setTimeout(() => {
    automaticInstallTimer = null;
    void installUpdate();
  }, 850);
}

/** Install the verified download without the interactive first-install wizard. */
export async function installUpdate(lease?:symbol,signal?:AbortSignal,onStarted?:()=>Promise<void>) {
  if(updateLease&&updateLease!==lease)throw Error('软件更新由已批准任务独占');
  if (process.platform !== "win32" || !downloadedInstallerPath || installLaunchInFlight) {if(lease)throw Error('当前没有可安装的软件更新');return;}
  try { assertUpdateOutputProtection(installedAppDir(), readStore(), {installerMigratesWorkspace:true,comfyUserData:app.getPath("userData")}); }
  catch (error) { send({ kind: "error", message: error instanceof Error ? error.message : String(error) }); if(lease)throw error;return; }
  installLaunchInFlight = true;
  let processStarted=false;
  try {
    signal?.throwIfAborted();
    const verify=async()=>{const stat=await lstat(downloadedInstallerPath);if(!stat.isFile()||stat.isSymbolicLink()||!downloadedSha512||await sha512Base64(downloadedInstallerPath)!==downloadedSha512)throw Error('已下载安装包发生变化，未启动安装');};
    await verify();
    await prepareInstall();
    signal?.throwIfAborted();await verify();
    // Settings may change while the runtime is stopping.
    assertUpdateOutputProtection(installedAppDir(), readStore(), {installerMigratesWorkspace:true,comfyUserData:app.getPath("userData")});
    signal?.throwIfAborted();
    const child = spawn(downloadedInstallerPath, automaticInstallerArgs(), {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    let resolveLaunch!:()=>void,rejectLaunch!:(error:Error)=>void;
    const launched=onStarted?new Promise<void>((resolve,reject)=>{resolveLaunch=resolve;rejectLaunch=reject;}):null;
    child.once("error", (error) => {
      if(!processStarted){installLaunchInFlight = false;installFailed();}
      send({ kind: "error", message: `自动安装启动失败：${error.message}` });
      rejectLaunch?.(error);
    });
    child.once("spawn", () => {
      processStarted=true;
      console.info(`[update] launching verified silent installer for ${downloadedVersion}`);
      void (async()=>{try{await onStarted?.();resolveLaunch?.();setTimeout(() => app.quit(), 450);}catch(error){rejectLaunch?.(error instanceof Error?error:Error(String(error)));send({kind:'error',message:'安装已启动，但交接记录保存失败，请核对安装结果。'});}})();
    });
    child.unref();
    if(launched)await launched;
  } catch (error) {
    if(!processStarted){installLaunchInFlight = false;installFailed();}
    send({kind: "error", message: `自动安装启动失败：${error instanceof Error ? error.message : String(error)}`});
    if(lease)throw error;
  }
}

/** Uses exactly the immutable plan shown in Agent approval; never fetches a new latest release. */
export function desktopAppUpdateAdapter(log:(message:string)=>void):AppUpdateAdapter {
 let lease:symbol|undefined;
 return {currentVersion:()=>app.getVersion(),supported:()=>process.platform==='win32',busy:appUpdateBusy,
  plan:async signal=>{const plan=await planAppUpdate(signal,getSettings()?.updateSource);return compareVersions(plan.version,app.getVersion())>0?plan:null;},
  reserve:()=>{lease=reserveAppUpdate();},release:()=>{
   if(lease&&updateLease===lease&&!installLaunchInFlight){
    // Cancellation/failure invalidates the prepared capability, not just the
    // lease. A stale settings-page Install button must not run a cancelled job.
    downloadedInstallerPath='';downloadedVersion='';downloadedSha512='';
    send({kind:'error',message:'软件更新已停止；未启动安装。'});
   }
   if(lease)releaseAppUpdate(lease);lease=undefined;
  },
  download:async(plan,signal,progress)=>{
   if(!lease||updateLease!==lease)throw Error('更新任务未取得独占交接');
   assertUpdateOutputProtection(installedAppDir(),readStore(),{installerMigratesWorkspace:true,comfyUserData:app.getPath("userData")});
   downloadedInstallerPath='';downloadedVersion='';downloadedSha512='';
   const result=await downloadPlan(plan,signal,progress);signal.throwIfAborted();
   downloadedInstallerPath=result.path;downloadedVersion=result.version;
   progress(100);send({kind:'progress',percent:100});send({kind:'downloaded',version:result.version});
  },
  install:async(plan,signal,onStarted)=>{if(!lease||updateLease!==lease||downloadedVersion!==plan.version)throw Error('待安装版本与已批准版本不一致');await installUpdate(lease,signal,onStarted);},log,
 };
}
