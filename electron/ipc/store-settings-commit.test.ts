import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
const fixture=vi.hoisted(()=>({root:''}));
vi.mock('electron',()=>({app:{isPackaged:false,getPath:()=>fixture.root,getAppPath:()=>fixture.root},safeStorage:{isEncryptionAvailable:()=>true,encryptString:(s:string)=>Buffer.from(s),decryptString:(b:Buffer)=>b.toString()}}));
beforeEach(()=>{fixture.root=fs.mkdtempSync(path.join(os.tmpdir(),'settings-commit-'));vi.resetModules();});
afterEach(()=>{
 vi.restoreAllMocks();
 if(path.dirname(fixture.root)!==path.resolve(os.tmpdir())||!path.basename(fixture.root).startsWith('settings-commit-'))throw Error('Invalid fixture cleanup');
 fs.rmSync(fixture.root,{recursive:true,force:true});
});
it('a failed language save retains both disk and the last committed in-memory setting',async()=>{
 const {setSetting,getSetting}=await import('./store');
 setSetting('language','en-US');
 const file=path.join(fixture.root,'novelai-image-desktop.json'),before=fs.readFileSync(file);
 vi.spyOn(fs,'renameSync').mockImplementation(()=>{throw Object.assign(new Error('busy fixture'),{code:'EPERM'});});
 expect(()=>setSetting('language','ja-JP')).toThrow('busy fixture');
 expect(getSetting('language')).toBe('en-US');
 expect(fs.readFileSync(file)).toEqual(before);
});

it('cached history serialization and deferred async flushes round-trip validly with addHistory and flushPendingStoreWrites',async()=>{
 const {addHistory,setSetting,getSetting,getHistory,flushPendingStoreWrites}=await import('./store');
 const imgA=path.join(fixture.root,'a.png');
 const imgB=path.join(fixture.root,'b.png');
 fs.writeFileSync(imgA,'png-a');
 fs.writeFileSync(imgB,'png-b');
 const make=(id:string,filePath:string)=>({id,filePath,fileUrl:'',date:'2026-12-07',createdAt:'2026-12-07T00:00:00.000Z',params:{} as any,actualSeed:1,model:'test',width:512,height:512});
 addHistory([make('id-1',imgA)]);
 setSetting('theme','dark');
 addHistory([make('id-2',imgB)]);
 setSetting('streamPreviewEnabled',false);
 flushPendingStoreWrites();
 const file=path.join(fixture.root,'novelai-image-desktop.json');
 const parsed=JSON.parse(fs.readFileSync(file,'utf8'));
 expect(parsed.settings.theme).toBe('dark');
 expect(parsed.settings.streamPreviewEnabled).toBe(false);
 expect(parsed.history.map((h:any)=>h.id)).toEqual(['id-2','id-1']);
 expect(getSetting('theme')).toBe('dark');
 expect(getHistory().map((h)=>h.id)).toEqual(['id-2','id-1']);
});
