import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterAll,beforeEach,expect,it,vi} from 'vitest';
import type {AgentAttachment} from '../../src/agent/types';

const host=vi.hoisted(()=>({dir:'', handlers:new Map<string,Function>(),settings:{} as Record<string,unknown>, augment:vi.fn(), history:[] as any[]}));
vi.mock('electron',()=>({app:{getPath:()=>host.dir},dialog:{},shell:{},ipcMain:{handle:(k:string,fn:Function)=>host.handlers.set(k,fn)}}));
vi.mock('./nai',()=>({augmentImg:host.augment,quoteAnlasCost:async()=>({ok:true,amount:0})}));
vi.mock('./agent-workspace-location',()=>({agentWorkspaceDirectory:()=>host.dir,rebaseAgentWorkspaceFile:(p:string)=>p}));
vi.mock('./local-media-protocol',()=>({toLocalMediaUrl:()=>''}));
vi.mock('./store',()=>({getSettings:()=>({...host.settings,outputDir:path.join(host.dir,'outputs')}),setSetting:(k:string,v:unknown)=>{host.settings[k]=v},getHistory:()=>host.history,
 getHistoryReferenceItems:()=>host.history,fileExistsWithDirectoryCache:fs.existsSync,rotateBackupsSync:()=>{},
 readWithBackupRecoverySync:()=>undefined,atomicWriteFileSync:fs.writeFileSync}));
import {createEmptyAgentWorkspace,readAgentWorkspace,writeAgentWorkspace} from './agent-store';
import {createStudioPiTools} from './pi-studio-tools';
import {executeAgentTool} from './agent-tools';
import {startMcpServer} from './mcp-server';
import {createStudioDataTools} from './studio-data-tools';
import {createStudioAgentService,type StudioAgentDependencies} from '../../src/studio-agent';
import {DEFAULT_PARAMS} from '../../src/types';
vi.mock('../../src/store',()=>({useAppStore:{}}));

host.dir=fs.mkdtempSync(path.join(os.tmpdir(),'pi-session-tools-'));
afterAll(()=>fs.rmSync(host.dir,{recursive:true,force:true}));
const source=path.resolve('shared/official-image-metadata-fixtures/gray-alpha-8-plain.png');
function attachment(chat:string,id:string):AgentAttachment{
 const dir=path.join(host.dir,'attachments',chat);fs.mkdirSync(dir,{recursive:true});
 const filePath=path.join(dir,id+'.png');fs.copyFileSync(source,filePath);
 return {id,name:id+'.png',kind:'image',mime:'image/png',filePath,size:fs.statSync(filePath).size,createdAt:'2026-01-01'};
}
beforeEach(()=>{
 host.augment.mockReset().mockResolvedValue({ok:true,items:[]});host.history=[];host.settings={};
 const w=createEmptyAgentWorkspace(),base=w.conversations[0];
 w.conversations=['a','b'].map((id,i)=>({...base,id,runtimeSessionId:i?'a':'legacy-a',
  messages:[{id:'msg',role:'user',content:'',status:'complete',tools:[],createdAt:base.createdAt,attachments:[attachment(id,id)]}],
  draftAttachments:[attachment(id,id+'-unsent')]}));
 w.memories=[{id:'private',title:'secret',content:'other chat',scope:'conversation',conversationId:'b',createdAt:'',updatedAt:''}];
 writeAgentWorkspace(w);
});
const tools=(id:string)=>createStudioPiTools({sessionId:id,emit:()=>{}});
const run=(name:string,args:Record<string,unknown>,id='a')=>tools(id).find(t=>t.name==='langbai_'+name)!.execute(args,new AbortController().signal);

it('uses sent Pi attachments, not an unsent draft or a colliding legacy session',async()=>{
 expect(await run('read_image_metadata',{attachmentId:'a'})).toMatchObject({ok:true,data:{attachmentId:'a',found:true}});
 for(const id of ['a-unsent','b','unknown']) expect((await run('read_image_metadata',{attachmentId:id,conversationId:'b'})).ok).toBe(false);
 const legacy=(sessionId:string,id:string)=>executeAgentTool({tool:'langbai_read_image_metadata',sessionId,args:{attachmentId:id}},()=>{});
 expect((await legacy('a','b')).ok).toBe(true);
 expect((await legacy('a','a')).ok).toBe(false);
 expect((await legacy('','a')).ok).toBe(false);
});

it('filters persisted memory reads, mutations and their receipts by the actual conversation',async()=>{
 const created=await run('memory_upsert',{title:'bird',content:'blue',scope:'conversation'});
 expect(created.ok).toBe(true);expect(created.output).not.toContain('other chat');
 const memory=readAgentWorkspace().memories.find(m=>m.title==='bird')!;
 expect(memory.conversationId).toBe('a');
 expect(await run('memory_upsert',{memoryId:memory.id,title:'bird',content:'green'})).toMatchObject({ok:true});
 expect((await run('memory_list',{query:'BLUE'})).data).toEqual([]);
 expect((await run('memory_list',{query:'GREEN'})).data).toMatchObject([{id:memory.id,conversationId:'a'}]);
 for(const tool of ['memory_delete','memory_upsert'])expect((await run(tool,{memoryId:'private',title:'changed',content:'changed'})).ok).toBe(false);
 expect((await run('memory_upsert',{scope:'conversation',conversationId:'b',title:'x',content:'x'})).ok).toBe(false);
 expect(await run('memory_delete',{memoryId:memory.id})).toMatchObject({ok:true,data:[]});
 expect(readAgentWorkspace().memories).toMatchObject([{id:'private',content:'other chat'}]);
});

it('forwards colorizePrompt to the isolated native operation; unknown director tools never execute',async()=>{
 expect(tools('a').find(t=>t.name==='langbai_director')!.parameters).toMatchObject({properties:{colorizePrompt:{type:'string'},tool:{enum:expect.arrayContaining(['colorize'])}}});
 for(const tool of ['unknown','colorize'])expect((await run('director',{attachmentId:'a',tool,colorizePrompt:'blue ink'})).ok).toBe(tool==='colorize');
 expect(host.augment).toHaveBeenCalledTimes(1);
 expect(host.augment).toHaveBeenCalledWith('colorize',expect.objectContaining({colorizePrompt:'blue ink'}),attachment('a','a').filePath);
});

it('authenticated MCP list/call uses its own image id and the same native colorize parameter',async()=>{
 host.history=[{id:'public-image',filePath:source,width:64,height:128}];
 const token='isolated-fixture';const server=await startMcpServer({port:0,token,window:()=>null});
 const rpc=async(method:string,params:unknown)=>(await fetch('http://127.0.0.1:'+server.port+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();
 try{
  expect((await rpc('tools/list',{})).result.tools.find((t:any)=>t.name==='director_tool').inputSchema.properties.colorizePrompt.type).toBe('string');
  const call=(image:string)=>rpc('tools/call',{name:'director_tool',arguments:{image,tool:'colorize',colorizePrompt:'red ink'}});
  expect((await call('a')).result.isError).toBe(true);
  const receipt=await call('public-image');expect(receipt.result?.isError,JSON.stringify(receipt)).toBeUndefined();
  expect(host.augment).toHaveBeenCalledOnce();expect(host.augment).toHaveBeenCalledWith('colorize',expect.objectContaining({colorizePrompt:'red ink'}),source);
 }finally{await server.close();}
});

it('only returns applied after the live renderer commits and reads back the Pi request',async()=>{
 const actions:string[]=[];
 let state={bootDone:true,settings:{},activeTab:'agent',params:{...DEFAULT_PARAMS,positivePrompt:'unsaved',negativePrompt:'keep'}} as ReturnType<StudioAgentDependencies['getState']>;
 const contents={isDestroyed:()=>false,send:(_channel:string,request:Parameters<typeof renderer.handle>[0])=>{
  actions.push(request.action);
  void renderer.handle(request).then(reply=>host.handlers.get('studio-agent:reply')!({sender:contents},request.id,reply));
 }};
 const renderer=createStudioAgentService({getState:()=>state,setState:patch=>{state={...state,...patch}},uuid:()=>'fixture',
  api:{getSettings:async()=>structuredClone(host.settings),commitStudioSetting:(...args:unknown[])=>host.handlers.get('studio-agent:commit')!({sender:contents},...args)} as StudioAgentDependencies['api']});
 createStudioDataTools(()=>({isDestroyed:()=>false,webContents:contents}) as any);
 const response=await run('apply_prompt',{positivePrompt:'cat',append:true});
 expect(response, response.output).toMatchObject({ok:true,data:{applied:true,fields:{positivePrompt:'unsaved, cat'}}});
 expect(actions).toEqual(['read','apply']);expect(state.params.negativePrompt).toBe('keep');
 expect(host.settings.lastGenerationState).toMatchObject({params:state.params});
 state={...state,isGenerating:true};
 expect((await run('apply_prompt',{positivePrompt:'rejected'})).ok).toBe(false);
 expect(state.params.positivePrompt).toBe('unsaved, cat');
});
