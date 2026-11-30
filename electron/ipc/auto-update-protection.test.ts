import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ install: '', temp: '', data: {} as any, release: vi.fn(), route: vi.fn(), get: vi.fn(), spawn: vi.fn(), quit: vi.fn(), send: vi.fn() }));
vi.mock('electron', () => ({app: {getVersion:()=>'2.2.5',getPath: (key: string) => key === 'temp' ? state.temp : path.join(state.install, 'app.exe'), quit: state.quit}}));
vi.mock('./store', () => ({readStore: () => state.data, getSettings: () => state.data.settings}));
vi.mock('./proxy', () => ({proxyConfig: () => ({}), proxyConfigForUrl: state.route}));
vi.mock('axios', () => ({default: {get: state.get}}));
vi.mock('child_process', () => ({spawn: state.spawn}));
vi.mock('./update', async (original) => ({
  ...await original<typeof import('./update')>(),
  updateSourceOrder: () => ['github'],
  latestGithubRelease: () => state.release(),
}));
const fixtureRelease = () => ({ version: '2.2.6', assets: [
    {name:'Langbai-NovelAI-Studio-Setup-2.2.6.exe', url:'https://github.com/test/setup.exe',size:4,id:123},
    {name:'latest.yml', url:'https://github.com/test/latest.yml',id:321},
  ]});
let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'nai-update-integration-'));
  state.install = path.join(root, 'installed'); state.temp = path.join(root, 'temp'); fs.mkdirSync(state.install); fs.mkdirSync(state.temp);
  state.data = {settings:{outputDir: path.join(root, 'Pictures')}, history:[]};
  vi.resetModules(); vi.clearAllMocks(); state.release.mockImplementation(fixtureRelease); state.route.mockResolvedValue({proxy:false});
  state.get.mockImplementation(async (url: string) => url.endsWith('.yml')
    ? {data:`version: 2.2.6\npath: Langbai-NovelAI-Studio-Setup-2.2.6.exe\nsha512: ${createHash('sha512').update('test').digest('base64')}`} : {data:Readable.from([Buffer.from('test')])});
  state.spawn.mockImplementation(() => Object.assign(new EventEmitter(), {unref:vi.fn()}));
});
afterEach(() => { vi.useRealTimers(); fs.rmSync(root, {recursive:true,force:true}); });
async function updater() {
  const api = await import('./auto-update');
  api.wireAutoUpdater(() => ({isDestroyed:()=>false, webContents:{isDestroyed:()=>false,send:state.send}} as any));
  return api;
}
describe.skipIf(process.platform !== 'win32')('in-app update protection wiring', () => {
  it('stops before downloads and never spawns/quits for unsafe output', async () => {
    state.data.settings.outputDir = path.join(state.install, 'custom-images');
    const api = await updater();
    expect(await api.downloadUpdate()).toMatchObject({ok:false,message:expect.stringContaining('更新已停止')});
    expect(state.get).not.toHaveBeenCalled(); expect(state.spawn).not.toHaveBeenCalled(); expect(state.quit).not.toHaveBeenCalled();
    expect(state.send).toHaveBeenLastCalledWith('app:updateEvent',expect.objectContaining({kind:'error'}));
  });
  it('rechecks a changed directory after the verified installer downloads', async () => {
    vi.useFakeTimers(); const api = await updater();
    expect(await api.downloadUpdate()).toMatchObject({ok:true});
    state.data.settings.outputDir = path.join(state.install, 'new-output');
    await vi.advanceTimersByTimeAsync(900);
    expect(state.spawn).not.toHaveBeenCalled(); expect(state.quit).not.toHaveBeenCalled();
    expect(state.send).toHaveBeenLastCalledWith('app:updateEvent',expect.objectContaining({kind:'error'}));
  });
  it('lets the verified new installer migrate the default Tavern directory without blocking the download', async () => {
    vi.useFakeTimers();
    const workspace=path.join(state.install,'LangbaiWorkspace');fs.mkdirSync(workspace);fs.writeFileSync(path.join(workspace,'agent-workspace.json'),'keep');
    const api=await updater();expect(await api.downloadUpdate()).toMatchObject({ok:true});await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(()=>expect(state.spawn).toHaveBeenCalledTimes(1));expect(fs.readFileSync(path.join(workspace,'agent-workspace.json'),'utf8')).toBe('keep');
  });
  it('installs silently without the assisted installer wizard', async () => {
    vi.useFakeTimers(); const api = await updater();
    expect(await api.downloadUpdate()).toMatchObject({ok:true});
    await vi.advanceTimersByTimeAsync(900);
    await vi.waitFor(()=>expect(state.spawn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Setup-2.2.6.exe'),['/S','--updated','--force-run'],expect.objectContaining({windowsHide:true})));
    api.installUpdate(); expect(state.spawn).toHaveBeenCalledTimes(1);
  });
});

it.skipIf(process.platform!=='win32')('waits for shutdown and quits only after the silent installer spawns',async()=>{
 vi.useFakeTimers();const api=await updater();let done!:()=>void;
 const prepare=vi.fn(()=>new Promise<void>(resolve=>{done=resolve;}));
 api.wireAutoUpdater(()=>null,prepare);await api.downloadUpdate();await vi.advanceTimersByTimeAsync(900);
 await vi.waitFor(()=>expect(prepare).toHaveBeenCalledTimes(1));expect(state.spawn).not.toHaveBeenCalled();
 done();await vi.waitFor(()=>expect(state.spawn).toHaveBeenCalledTimes(1));expect(state.quit).not.toHaveBeenCalled();
 state.spawn.mock.results[0].value.emit('spawn');await vi.advanceTimersByTimeAsync(450);expect(state.quit).toHaveBeenCalledTimes(1);
});
it.skipIf(process.platform!=='win32')('leaves the app open and allows retry if process launch throws',async()=>{
 vi.useFakeTimers();const api=await updater();state.spawn.mockImplementationOnce(()=>{throw Error('launch failed');});
 await api.downloadUpdate();await vi.advanceTimersByTimeAsync(900);
 expect(state.quit).not.toHaveBeenCalled();await vi.waitFor(()=>expect(state.send).toHaveBeenLastCalledWith('app:updateEvent',expect.objectContaining({kind:'error'})));
 await api.installUpdate();expect(state.spawn).toHaveBeenCalledTimes(2);
});
it.skipIf(process.platform!=='win32')('never starts an installer if graceful shutdown fails',async()=>{
 vi.useFakeTimers();const api=await updater();api.wireAutoUpdater(()=>null,async()=>{throw Error('shutdown failed');});
 await api.downloadUpdate();await api.installUpdate();expect(state.spawn).not.toHaveBeenCalled();expect(state.quit).not.toHaveBeenCalled();
});

it.skipIf(process.platform!=='win32')('rejects an installer changed after successful download',async()=>{
 vi.useFakeTimers();const api=await updater();await api.downloadUpdate();
 fs.writeFileSync(path.join(state.temp,'langbai-novelai-update','2.2.6','Langbai-NovelAI-Studio-Setup-2.2.6.exe'),'evil');
 await vi.advanceTimersByTimeAsync(900);expect(state.spawn).not.toHaveBeenCalled();expect(state.quit).not.toHaveBeenCalled();
 await vi.waitFor(()=>expect(state.send).toHaveBeenLastCalledWith('app:updateEvent',expect.objectContaining({kind:'error',message:expect.stringContaining('发生变化')})));
});
it.skipIf(process.platform!=='win32')('pins the Agent plan and keeps UI update out until acknowledged handoff',async()=>{
 vi.useFakeTimers();const api=await updater(),adapter=api.desktopAppUpdateAdapter(()=>{}),signal=new AbortController().signal;
 const plan=await adapter.plan(signal);expect(plan?.version).toBe('2.2.6');expect(state.get).toHaveBeenCalledTimes(1);
 adapter.reserve();expect((await api.downloadUpdate()).ok).toBe(false);await expect(api.installUpdate()).rejects.toThrow('独占');
 await adapter.download(plan!,signal,()=>{});await vi.advanceTimersByTimeAsync(1000);expect(state.spawn).not.toHaveBeenCalled();
 const started=vi.fn(async()=>{});const launched=adapter.install(plan!,signal,started);
 await vi.waitFor(()=>expect(state.spawn).toHaveBeenCalledTimes(1));expect(started).not.toHaveBeenCalled();
 state.spawn.mock.results[0].value.emit('spawn');await launched;expect(started).toHaveBeenCalledTimes(1);adapter.release();
 await vi.advanceTimersByTimeAsync(450);expect(state.quit).toHaveBeenCalledTimes(1);
});
it.skipIf(process.platform!=='win32')('aborted plan download cannot launch or schedule installation',async()=>{
 const api=await updater(),adapter=api.desktopAppUpdateAdapter(()=>{}),controller=new AbortController();const plan=await adapter.plan(controller.signal);
 adapter.reserve();controller.abort();await expect(adapter.download(plan!,controller.signal,()=>{})).rejects.toThrow();adapter.release();
 expect(state.spawn).not.toHaveBeenCalled();expect(state.get).toHaveBeenCalledTimes(1);
});
it.skipIf(process.platform!=='win32')('installer cancellation during shutdown retains the app and restores exit guarding',async()=>{
 const api=await updater(),adapter=api.desktopAppUpdateAdapter(()=>{}),controller=new AbortController(),failed=vi.fn();
 const plan=await adapter.plan(controller.signal);adapter.reserve();await adapter.download(plan!,controller.signal,()=>{});
 api.wireAutoUpdater(()=>null,async()=>{controller.abort();},failed);
 await expect(adapter.install(plan!,controller.signal,async()=>{})).rejects.toThrow();adapter.release();
 await api.installUpdate(); // A stale UI install action cannot reuse the cancelled download.
 expect(failed).toHaveBeenCalledTimes(1);expect(state.spawn).not.toHaveBeenCalled();expect(state.quit).not.toHaveBeenCalled();
});
it.skipIf(process.platform!=='win32')('a receipt failure after spawn never allows a duplicate installer',async()=>{
 const api=await updater(),adapter=api.desktopAppUpdateAdapter(()=>{}),signal=new AbortController().signal;
 const plan=await adapter.plan(signal);adapter.reserve();await adapter.download(plan!,signal,()=>{});
 const failed=expect(adapter.install(plan!,signal,async()=>{throw Error('receipt disk full');})).rejects.toThrow('receipt disk full');
 await vi.waitFor(()=>expect(state.spawn).toHaveBeenCalledTimes(1));state.spawn.mock.results[0].value.emit('spawn');await failed;adapter.release();
 expect(api.appUpdateBusy()).toBe(true);expect((await api.downloadUpdate()).ok).toBe(false);expect(state.spawn).toHaveBeenCalledTimes(1);
});
it.skipIf(process.platform!=='win32')('mismatched release manifests stop before downloading an executable',async()=>{
 const api=await updater();state.get.mockResolvedValueOnce({data:`version: 2.2.7\npath: other.exe\nsha512: ${createHash('sha512').update('test').digest('base64')}`});
 await expect(api.planAppUpdate()).rejects.toThrow('不一致');expect(state.get).toHaveBeenCalledTimes(1);expect(state.spawn).not.toHaveBeenCalled();
});
it.skipIf(process.platform!=='win32')('actual HTTP approval hands the pinned update to the real downloader before bridge shutdown',async()=>{
 const api=await updater();
 const {createAppUpdateActions}=await import('./agent-app-update');
 const {createImageApprovals}=await import('./harness-image-approval');
 const {startHarnessBridge}=await import('./harness-bridge');
 let approvalsCount=0,started!:()=>void,approvalQueued!:()=>void;
 const ready=new Promise<void>(resolve=>approvalQueued=resolve),done=new Promise<void>(resolve=>started=resolve),approvals=createImageApprovals(15000);
 let installing:Promise<any>|undefined;
 const actions=createAppUpdateActions(path.join(root,'operations'),api.desktopAppUpdateAdapter(message=>{if(message.startsWith('安装程序已启动'))started();}),request=>{approvalsCount++;const pending=approvals.wait(request);approvalQueued();return pending;});
 const journal=path.join(root,'journal');
 const bridge=await startHarnessBridge({journal,tools:['langbai_software_action','studio_image_approval','studio_resolve_image_approval'],execute:request=>request.tool==='langbai_software_action'?actions.execute(request):Promise.resolve(approvals.execute(request)),afterResponse:actions.afterResponse});
 const call=async(tool:string,args:Record<string,unknown>,callId:string)=>{
  const reply=await fetch(bridge.env.STUDIO_BRIDGE_URL+'/v1/tool',{method:'POST',headers:{Authorization:`Bearer ${bridge.env.STUDIO_BRIDGE_TOKEN}`},body:JSON.stringify({tool,args,callId,sessionId:'s'})});return reply.json();
 };
 try{
  api.wireAutoUpdater(()=>null,async()=>{
   const receipts=fs.readdirSync(journal).filter(n=>n.endsWith('.json')).map(n=>JSON.parse(fs.readFileSync(path.join(journal,n),'utf8')));
   expect(receipts.some(r=>r.state==='complete'&&r.result?.data?.queued)).toBe(true);
   await bridge.close();
  });
  state.spawn.mockImplementation(()=>{const emitter=Object.assign(new EventEmitter(),{unref:vi.fn()});queueMicrotask(()=>emitter.emit('spawn'));return emitter;});
  const checked=await call('langbai_software_action',{action:'app.update.check'},'check');
  installing=call('langbai_software_action',{action:'app.update.install',expectedRevision:checked.data.revision},'install');
  // Wait for the real approval queue insertion, not a 1s wall-clock polling budget.
  await Promise.race([ready,installing.then(value=>{throw Error('Update ended before approval: '+JSON.stringify(value));})]);
  const pending=(await call('studio_image_approval',{},'read-queued')).data;expect(pending).not.toBeNull();
  expect(pending.parameters.version).toBe('2.2.6');expect(pending.parameters.downloadBytes).toBe(4);
  await call('studio_resolve_image_approval',{id:pending.id,approved:true},'approve');
  expect((await installing).data.queued).toBe(true);await done;await actions.settled();
  expect(approvalsCount).toBe(1);expect(actions.operation?.state).toBe('installer_started');expect(state.get).toHaveBeenCalledTimes(2);expect(state.spawn).toHaveBeenCalledTimes(1);
  expect(fs.readFileSync(path.join(state.temp,'langbai-novelai-update','2.2.6','Langbai-NovelAI-Studio-Setup-2.2.6.exe'),'utf8')).toBe('test');
  await vi.waitFor(()=>expect(state.quit).toHaveBeenCalledTimes(1));
 }finally{approvals.close();await bridge.close();await actions.cancel().catch(()=>{});await installing?.catch(()=>{});}
});

const forbidden = () => Object.assign(Error('Request failed with status code 403'), {response:{status:403}});
const manifest = () => `version: 2.2.6\npath: Langbai-NovelAI-Studio-Setup-2.2.6.exe\nsha512: ${createHash('sha512').update('test').digest('base64')}`;
const fullManifest = () => manifest() + `\nfiles:\n  - url: Langbai-NovelAI-Studio-Setup-2.2.6.exe\n    size: 4\n    sha512: ${createHash('sha512').update('test').digest('base64')}`;
describe('update routes under proxy denial',()=>{
 it('plans and downloads the pinned tag when the release API returns 403',async()=>{
  state.release.mockRejectedValueOnce(forbidden());
  state.get.mockResolvedValueOnce({data:fullManifest()}).mockResolvedValueOnce({data:Readable.from(['test'])});
  const api=await updater(),adapter=api.desktopAppUpdateAdapter(()=>{}),signal=new AbortController().signal;
  const plan=await api.planAppUpdate(signal);adapter.reserve();
  try{await adapter.download(plan,signal,()=>{});}finally{adapter.release();}
  expect(state.get.mock.calls.map(c=>c[0])).toEqual(['https://github.com/2786886095/novelai-image-desktop/releases/latest/download/latest.yml','https://github.com/2786886095/novelai-image-desktop/releases/download/v2.2.6/Langbai-NovelAI-Studio-Setup-2.2.6.exe']);
  expect(state.spawn).not.toHaveBeenCalled();
 });
 it('uses the asset ID after 403 and resolves PAC for the CDN redirect',async()=>{
  const cdn='https://release-assets.githubusercontent.com/file?private=signature';
  state.get.mockRejectedValueOnce(forbidden()).mockResolvedValueOnce({status:302,headers:{location:cdn},data:''}).mockResolvedValueOnce({data:manifest()});
  await (await updater()).planAppUpdate();
  expect(state.get.mock.calls[1][0]).toMatch(/^https:\/\/api.github.com\/repos\/2786886095\/novelai-image-desktop\/releases\/assets\/321[?]/);
  expect(state.get.mock.calls[1][1].headers.Accept).toBe('application/octet-stream');
  expect(state.route.mock.calls.map(c=>c[1])).toContain(cdn.split('?')[0]);
 });
 it.each([['test',true],['evil',false]] as const)('checks executable bytes on the API fallback (%s)',async(bytes,valid)=>{
  state.get.mockResolvedValueOnce({data:manifest()}).mockRejectedValueOnce(forbidden()).mockResolvedValueOnce({data:Readable.from([bytes])});
  const api=await updater(),adapter=api.desktopAppUpdateAdapter(()=>{}),signal=new AbortController().signal;
  const plan=await api.planAppUpdate(signal);adapter.reserve();
  try {
    const download=adapter.download(plan,signal,()=>{});
    if(valid)await download;else await expect(download).rejects.toThrow('完整性校验失败');
    expect(state.get.mock.calls[2][0]).toMatch(/releases\/assets\/123[?]/);
    expect(state.spawn).not.toHaveBeenCalled();
  }finally{adapter.release();}
 });
 it('refuses an off-site redirect without contacting it',async()=>{
  state.get.mockResolvedValueOnce({status:302,headers:{location:'https://example.org/update'},data:''});
  await expect((await updater()).planAppUpdate()).rejects.toThrow(/不受信任/);expect(state.get).toHaveBeenCalledTimes(1);
 });
 it('stops on a bad fallback manifest without fetching executable bytes',async()=>{
  state.release.mockRejectedValueOnce(forbidden());state.get.mockResolvedValueOnce({data:fullManifest().replace('size: 4','size: -1')});
  await expect((await updater()).planAppUpdate()).rejects.toThrow(/大小/);expect(state.get).toHaveBeenCalledTimes(1);
 });
 it('explains a persistent asset 403 without claiming the proxy is the cause',async()=>{
  state.get.mockRejectedValue(forbidden());await expect((await updater()).planAppUpdate()).rejects.toThrow(/403.*代理.*手动/);expect(state.get).toHaveBeenCalledTimes(2);
 });
});
