import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
const fixture=vi.hoisted(()=>({root:''}));
vi.mock('electron',()=>({app:{isPackaged:false,getPath:()=>fixture.root,getAppPath:()=>fixture.root},safeStorage:{isEncryptionAvailable:()=>true,encryptString:(s:string)=>Buffer.from(s),decryptString:(b:Buffer)=>b.toString()}}));
beforeEach(()=>{fixture.root=fs.mkdtempSync(path.join(os.tmpdir(),'relay-default-'));vi.resetModules();});
afterEach(()=>{
 vi.restoreAllMocks();
 if(path.dirname(fixture.root)!==path.resolve(os.tmpdir())||!path.basename(fixture.root).startsWith('relay-default-'))throw Error('Invalid fixture cleanup');
 fs.rmSync(fixture.root,{recursive:true,force:true});
});
it('enables relay endpoints for new users without enabling official retry',async()=>{
 const {getSettings}=await import('./store');const settings=getSettings();
 expect(settings.allowCustomEndpoint).toBe(true);
 expect(settings).not.toHaveProperty('allowCustomEndpointFallback');
 expect(settings.imageBaseUrl).toBe('https://image.novelai.net');
});
it.each([false,true])('preserves explicit saved relay choice %s on restart',async enabled=>{
 const store=await import('./store');store.setSetting('allowCustomEndpoint',enabled);
 vi.resetModules();const restored=await import('./store');
 expect(restored.getSetting('allowCustomEndpoint')).toBe(enabled);
 expect(restored.getSettings()).not.toHaveProperty('allowCustomEndpointFallback');
});
it('uses the new default for legacy settings missing the field without replacing relay URL',async()=>{
 fs.writeFileSync(path.join(fixture.root,'novelai-image-desktop.json'),JSON.stringify({settings:{imageBaseUrl:'https://relay.example',allowCustomEndpointFallback:true}}));
 const {getSettings}=await import('./store');const settings=getSettings();
 expect(settings.allowCustomEndpoint).toBe(true);
 expect(settings.imageBaseUrl).toBe('https://relay.example');
 expect(settings).not.toHaveProperty('allowCustomEndpointFallback');
});

it('keeps a disabled relay and its key bound on migration and rejects stale setting writes',async()=>{
 const url='https://old-relay.invalid/native',file=path.join(fixture.root,'novelai-image-desktop.json');
 fs.writeFileSync(file,JSON.stringify({token:'fixture-relay',settings:{apiBaseUrl:url,imageBaseUrl:url,allowCustomEndpoint:false,allowCustomEndpointFallback:true}}));
 const store=await import('./store');expect(store.getSettings()).toMatchObject({apiBaseUrl:url,imageBaseUrl:url,allowCustomEndpoint:false});
 expect(store.getSettings()).not.toHaveProperty('allowCustomEndpointFallback');expect(store.getToken()).toBe('fixture-relay');
 expect(()=>store.setSetting('allowCustomEndpointFallback' as never,true as never)).toThrow('已移除');
 const {resolveNovelAiGenerationBaseUrl}=await import('./nai');expect(()=>resolveNovelAiGenerationBaseUrl()).toThrow('未授权');
 store.setSetting('streamPreviewEnabled',false);
 expect(JSON.parse(fs.readFileSync(file,'utf8')).settings).not.toHaveProperty('allowCustomEndpointFallback');
});
it('allows same-origin path edits but refuses rebinding a retained legacy token in bulk settings writes',async()=>{
 const store=await import('./store');store.setSetting('imageBaseUrl','https://relay.invalid/raw');store.setToken('fixture-relay');
 store.setSetting('imageBaseUrl','https://relay.invalid/updated');
 const before=store.readStore();expect(()=>store.writeStore({...before,settings:{...before.settings,imageBaseUrl:'https://image.novelai.net'}})).toThrow('来源');
 expect(store.readStore().settings.imageBaseUrl).toBe('https://relay.invalid/updated');
});

it('keeps temporarily unreadable ciphertext bound during a bulk legacy settings write',async()=>{
 const url='https://locked-relay.invalid',file=path.join(fixture.root,'novelai-image-desktop.json');
 fs.writeFileSync(file,JSON.stringify({token:'enc:v1:YQ==',settings:{apiBaseUrl:url,imageBaseUrl:url,allowCustomEndpoint:true}}));
 const {safeStorage}=await import('electron');
 vi.spyOn(safeStorage,'decryptString').mockImplementation(()=>{throw Error('locked')});
 const store=await import('./store');const before=store.readStore();
 expect(store.credentialIssues()).toContain('token');
 expect(()=>store.writeStore({...before,settings:{...before.settings,imageBaseUrl:'https://image.novelai.net'}})).toThrow('来源');
 store.setSetting('streamPreviewEnabled',false);
 const persisted=JSON.parse(fs.readFileSync(file,'utf8'));expect(persisted.token).toBe('enc:v1:YQ==');expect(persisted.settings.imageBaseUrl).toBe(url);
});

it.each([
 {api:' ',image:'https://relay.invalid'}, {api:'nonsense',image:'https://image.novelai.net'},
 {api:'https://relay.invalid',image:null}, {api:'https://relay.invalid',image:'https:other.invalid'},
])('quarantines invalid legacy endpoints without locking settings or rebinding the key: %j',async({api,image})=>{
 const file=path.join(fixture.root,'novelai-image-desktop.json');
 fs.writeFileSync(file,JSON.stringify({token:'fixture-old',settings:{apiBaseUrl:api,imageBaseUrl:image,allowCustomEndpoint:true}}));
 const store=await import('./store'),nai=await import('./nai'),axios=(await import('axios')).default;
 const post=vi.spyOn(axios,'post').mockRejectedValue(Error('unexpected network'));
 expect(store.getSettings().imageBaseUrl).toBe(image??'');expect(store.getToken()).toBeUndefined();
 expect(()=>nai.resolveNovelAiGenerationBaseUrl()).toThrow('地址');
 expect(await nai.generateImage({...((await import('../../src/types')).DEFAULT_PARAMS),positivePrompt:'forest'})).toMatchObject({ok:false,message:expect.stringContaining('地址')});
 expect(post).not.toHaveBeenCalled();
 store.setSetting('streamPreviewEnabled',false);expect(store.readStore().token).toBe('fixture-old');
 const good='https://recovered.invalid';
 expect(()=>store.setSetting('imageBaseUrl',good)).toThrow('来源');
 store.clearToken();store.setSetting('imageBaseUrl',good);store.setSetting('apiBaseUrl',good);store.setToken('fixture-new');
 expect(store.getToken()).toBe('fixture-new');expect(nai.resolveNovelAiGenerationBaseUrl()).toBe(good);
});
