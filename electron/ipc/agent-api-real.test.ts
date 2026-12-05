import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import http from 'node:http';import {it,expect,vi,beforeEach,afterAll} from 'vitest';
const fixture=vi.hoisted(()=>({root:''}));
vi.mock('electron',()=>({app:{getPath:(key:string)=>key==='exe'?`${fixture.root}/app/Studio.exe`:`${fixture.root}/${key}`,getAppPath:()=>fixture.root,getVersion:()=> 'test',isPackaged:false},safeStorage:{isEncryptionAvailable:()=>true,encryptString:(v:string)=>Buffer.from(v).map(x=>x^73),decryptString:(b:Buffer)=>Buffer.from(b).map(x=>x^73).toString()},dialog:{showMessageBox:()=>{throw Error('Native confirmation must not be used')}}}));
const roots:string[]=[];
beforeEach(()=>{fixture.root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-api-real-'));roots.push(fixture.root);vi.resetModules();});
afterAll(()=>{for(const root of roots){if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('studio-api-real-'))throw Error('Invalid API fixture cleanup');fs.rmSync(root,{recursive:true,force:true});}});
it('real storage, encrypted credential, loopback bridge, no plaintext journal and no redirect',async()=>{
 const {createApiTools,desktopApiAdapter,API_TOOLS}=await import('./agent-api-tools');const {startHarnessBridge}=await import('./harness-bridge');const {getSettings,setSetting}=await import('./store');
 const server=http.createServer((req,res)=>{if(req.url==='/models'){expect(req.headers.authorization).toBe('Bearer fixture-key-only');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:[{id:'test-model'},{id:'fixture-key-only'}]}));}else{res.writeHead(302,{Location:'/models'});res.end();}});await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const port=(server.address() as import('node:net').AddressInfo).port;
 const approve=vi.fn(async()=>true),api=createApiTools(desktopApiAdapter(),approve);const journal=fs.mkdtempSync(path.join(fixture.root,'journal-'));const bridge=await startHarnessBridge({journal,tools:API_TOOLS,execute:api.execute});let n=0;
 const call=async(tool:string,args:Record<string,unknown>)=>{const res=await fetch(bridge.env.STUDIO_BRIDGE_URL+'/v1/tool',{method:'POST',headers:{Authorization:'Bearer '+bridge.env.STUDIO_BRIDGE_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({tool,args,sessionId:'one',callId:'api-'+n++})});const literal=await res.clone().text();expect(res.status,literal).toBe(200);return res.json();};
 try{
  setSetting('proxyMode','direct');
  const native=await call('langbai_api',{action:'read',profile:'novelai'});
  expect(native.data.editableFields.allowCustomEndpoint.type).toBe('boolean');
  expect(JSON.stringify(native)).not.toContain('allowCustomEndpointFallback');
  expect((await call('langbai_api',{action:'configure',profile:'novelai',expectedRevision:native.data.revision,patch:{allowCustomEndpointFallback:true}})).ok).toBe(false);
  expect(approve).not.toHaveBeenCalled();
  let read=await call('langbai_api',{action:'read',profile:'convert'});expect(read.ok,read.output).toBe(true);
  const configured=await call('langbai_api',{action:'configure',profile:'convert',expectedRevision:read.data.revision,patch:{baseUrl:`http://127.0.0.1:${port}`,model:'fixture-model'}});expect(configured.ok,configured.output).toBe(true);expect(getSettings().convertApiModel).toBe('fixture-model');
  read=await call('langbai_api',{action:'read',profile:'convert'});await call('langbai_api',{action:'credential',profile:'convert',expectedRevision:read.data.revision});const pending=await call('studio_api_input',{});const saved=await call('studio_resolve_api_input',{id:pending.data.id,value:'fixture-key-only'});expect(saved.ok,saved.output).toBe(true);expect(JSON.stringify(saved)).not.toContain('fixture-key-only');
  const tested=await call('langbai_api',{action:'test',profile:'convert'});expect(tested.ok,tested.output).toBe(true);expect(tested.data.models).toEqual(['test-model']);
  for(const file of fs.readdirSync(journal))expect(fs.readFileSync(path.join(journal,file),'utf8')).not.toContain('fixture-key-only');
  setSetting('convertApiUrl',`http://127.0.0.1:${port}/redirect`);expect((await call('langbai_api',{action:'test',profile:'convert'})).ok).toBe(false);expect(approve).toHaveBeenCalledTimes(1);
 }finally{await bridge.close();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

it('NovelAI Agent and native submissions keep a retained key on its authorized origin',async()=>{
 const {createApiTools,desktopApiAdapter,API_TOOLS}=await import('./agent-api-tools');
 const {startHarnessBridge}=await import('./harness-bridge');
 const {setSetting,setToken}=await import('./store');
 const {generateImage}=await import('./nai');const {DEFAULT_PARAMS}=await import('../../src/types');
 const listen=async(server:http.Server)=>{await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));return 'http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port;};
 let forwarded=0;const observed:{route:string;authorized:boolean}[]=[];
 const other=http.createServer((_req,res)=>{forwarded++;res.end();}),otherUrl=await listen(other);
 const first=http.createServer((req,res)=>{observed.push({route:req.method+' '+req.url,authorized:req.headers.authorization==='Bearer synthetic-native'});req.resume();res.writeHead(307,{Location:otherUrl+'/elsewhere'});res.end();}),origin=await listen(first);
 const approve=vi.fn(async()=>true),api=createApiTools(desktopApiAdapter(),approve);
 const bridge=await startHarnessBridge({journal:fs.mkdtempSync(path.join(fixture.root,'journal-')),tools:API_TOOLS,execute:api.execute});let n=0;
 const call=async(args:Record<string,unknown>)=>{
  const res=await fetch(bridge.env.STUDIO_BRIDGE_URL+'/v1/tool',{method:'POST',headers:{Authorization:'Bearer '+bridge.env.STUDIO_BRIDGE_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({tool:'langbai_api',args:{profile:'novelai',...args},sessionId:'native',callId:'n-'+n++})});
  expect(res.status).toBe(200);return res.json();
 };
 try{
  setSetting('proxyMode','direct');
  const configure=async(patch:Record<string,unknown>)=>call({action:'configure',expectedRevision:(await call({action:'read'})).data.revision,patch});
  expect((await configure({baseUrl:origin,imageUrl:origin,allowCustomEndpoint:false})).ok).toBe(true);
  setToken('synthetic-native');
  expect((await call({action:'test'})).ok).toBe(false);
  const generate=()=>generateImage({...DEFAULT_PARAMS,positivePrompt:'forest'});
  expect((await generate()).ok).toBe(false);expect(observed).toEqual([]);
  expect((await configure({allowCustomEndpoint:true})).ok).toBe(true);
  expect((await configure({baseUrl:otherUrl,imageUrl:otherUrl})).ok).toBe(false);expect(approve).toHaveBeenCalledTimes(2);
  expect((await call({action:'test'})).ok).toBe(false);expect((await generate()).ok).toBe(false);
  expect(observed).toEqual([{route:'GET /user/subscription',authorized:true},{route:'POST /ai/generate-image',authorized:true}]);
  expect(forwarded).toBe(0);
 }finally{await bridge.close();await Promise.all([first,other].map(server=>new Promise<void>(resolve=>server.close(()=>resolve()))));}
});
