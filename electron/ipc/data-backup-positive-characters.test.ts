import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import JSZip from 'jszip';
const fixture=vi.hoisted(()=>({root:'',store:{settings:{},history:[],historyGroups:[],reverseHistory:[],convertHistory:[]} as any}));
vi.mock('electron',()=>({app:{getPath:()=>fixture.root,getVersion:()=> 'test'},dialog:{showOpenDialog:vi.fn()}}));
vi.mock('./store',()=>({credentialIssues:()=>[],defaultSettings:{},readStore:()=>fixture.store,writeStore:(value:unknown)=>{fixture.store=value;},ensureOutputDir:()=>fixture.root}));
vi.mock('./local-media',()=>({imageFileUrl:(p:string)=>p}));
vi.mock('./agent-store',()=>({readAgentWorkspace:()=>({conversations:[],characters:[],personas:[],lorebooks:[],samplerPresets:[]}),agentAttachmentsDirectory:()=>fixture.root,mergeImportedAgentWorkspace:vi.fn(()=>({imported:0,skipped:0,renamed:0}))}));
vi.mock('./artist-favorites',()=>({ARTIST_FAVORITE_COLLECTIONS:['random','v5-repair','artist-string-draw'],loadArtistFavoriteLibrary:vi.fn(async()=>({collections:{}})),importArtistFavoriteLibrary:vi.fn()}));
vi.mock('./reference-presets',()=>({listReferencePresets:async()=>({groups:[],presets:[]}),importReferencePresets:vi.fn()}));
import {ARTIST_FAVORITE_COLLECTIONS} from './artist-favorites';
import {exportDataBackup,importDataBackup,inspectDataBackup} from './data-backup';
beforeEach(async()=>{fixture.root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-portable-test-'));fixture.store={settings:{outputDir:fixture.root},history:[],historyGroups:[],reverseHistory:[],convertHistory:[]};const lib=await import('./artist-favorites');vi.mocked(lib.loadArtistFavoriteLibrary).mockResolvedValue({collections:Object.fromEntries(ARTIST_FAVORITE_COLLECTIONS.map(k=>[k,[]]))} as any);});
afterEach(async()=>{if(path.dirname(fixture.root)!==os.tmpdir()||!path.basename(fixture.root).startsWith('studio-portable-test-'))throw Error('invalid cleanup');await fs.rm(fixture.root,{recursive:true,force:true});});

const caption = (prompt='blue coat') => ({enabled:false,name:'Neutral character',prompt,negativePrompt:'red coat',useCoords:true,x:0,y:1});
const preset = (captions:any[]= [caption()]) => ({id:'same-source',name:'Neutral preset',prompt:'blue square',createdAt:'2026-10-11T00:00:00Z',captions});
async function restore(rows:any[]) {
 const zip=new JSZip();zip.file('manifest.json',JSON.stringify({format:'langbai-novelai-studio-backup',version:1,categories:[{category:'promptPresets',items:rows.length,bytes:0}]}));zip.file('data/prompt-presets.json',JSON.stringify({positivePromptPresets:rows}));
 const target=path.join(fixture.root,'input.naisbackup');await fs.writeFile(target,await zip.generateAsync({type:'nodebuffer'}));const report=await importDataBackup({path:target,categories:['promptPresets'],confirmConfigurationOverwrite:false});expect(report.ok,report.message).toBe(true);
}
it('backup restores named disabled characters, negative prompts and edge coordinates',async()=>{await restore([preset()]);expect(fixture.store.settings.positivePromptPresets[0].captions).toEqual([caption()]);});
it('same source ID, name and base prompt with different characters remain distinct and re-import idempotently',async()=>{const rows=[preset(),preset([caption('green coat')])];await restore(rows);expect(fixture.store.settings.positivePromptPresets).toHaveLength(2);expect(new Set(fixture.store.settings.positivePromptPresets.map((v:any)=>v.id)).size).toBe(2);await restore(rows);expect(fixture.store.settings.positivePromptPresets).toHaveLength(2);expect(fixture.store.settings.positivePromptPresets.map((v:any)=>v.captions[0].prompt)).toEqual(['blue coat','green coat']);});
it('legacy presets without characters and reordered caption fields do not duplicate',async()=>{await restore([{...preset(),captions:undefined},preset()]);expect(fixture.store.settings.positivePromptPresets).toHaveLength(2);await restore([{...preset(),captions:[]},preset([Object.fromEntries(Object.entries(caption()).reverse())])]);expect(fixture.store.settings.positivePromptPresets).toHaveLength(2);});
it('normalizes untrusted backup captions without importing transient IDs',async()=>{await restore([preset([{...caption(),id:'transient',x:-3,y:4},null,3])]);expect(fixture.store.settings.positivePromptPresets[0].captions).toEqual([{...caption(),x:0,y:1}]);});
it('absent source IDs still re-import idempotently after a name collision',async()=>{const rows=[{...preset(),id:undefined},{...preset([caption('green coat')]),id:undefined}];await restore(rows);await restore(rows);expect(fixture.store.settings.positivePromptPresets).toHaveLength(2);});

it('Windows prompt preset archive preserves quick cards/disabled roles and validates before importing',async()=>{
 const {QUICK_BACKUP_KEY:key,QUICK_ENTRY:entry}=await import('../../src/quick-card-backup');
 const rows=[{label:{id:'draft',name:'draft',sections:['characters','positive']},data:{params:{positivePrompt:'mountain'},charCaptions:[{...caption(),id:'role'}]}}];
 const out=await exportDataBackup({categories:['promptPresets'],destination:'internal',workspaceData:{[key]:JSON.stringify(rows)}});
 expect(out.ok,out.message).toBe(true);const zip=await JSZip.loadAsync(await fs.readFile(out.path!));expect(JSON.parse(await zip.file(entry)!.async('string'))).toEqual(rows);
 const opts={path:out.path!,categories:['promptPresets'] as ['promptPresets'],confirmConfigurationOverwrite:false};
 const report=await importDataBackup(opts);expect(report.ok,report.message).toBe(true);expect(report.quickCards).toEqual(rows);
 zip.file(entry,JSON.stringify([{...rows[0],data:{params:{positivePrompt:'x',apiKey:'unwanted'}}}]));await fs.writeFile(out.path!,await zip.generateAsync({type:'nodebuffer'}));
 expect((await importDataBackup(opts)).ok).toBe(false);
 zip.remove(entry);await fs.writeFile(out.path!,await zip.generateAsync({type:'nodebuffer'}));const older=await importDataBackup(opts);expect(older.ok).toBe(true);expect(older.quickCards).toBeUndefined();
});
