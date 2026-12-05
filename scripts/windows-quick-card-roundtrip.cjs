/* Run after npm run build: electron scripts/windows-quick-card-roundtrip.cjs
 * Offline integration fixture, no UI automation or existing Studio profile. */
const electron=require('electron'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
const resolve=name=>path.join(__dirname,'../dist-electron',name);
const {QUICK_BACKUP_KEY,QUICK_ENTRY}=require(resolve('src/quick-card-backup.js'));
if(process.type==='browser'){
 const {app,ipcMain,BrowserWindow}=electron;
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-card-check-'));app.setPath('userData',root);
 const html=path.join(root,'index.html');fs.writeFileSync(html,'<!doctype html><title>Offline storage test</title>');
 const watchdog=setTimeout(()=>{console.error('storage check timed out');app.exit(2)},30000);
 ipcMain.handle('roundtrip',async(_,rows)=>{
   const {exportDataBackup,importDataBackup}=require(resolve('electron/ipc/data-backup.js'));
   const opts={categories:['promptPresets'],workspaceData:{[QUICK_BACKUP_KEY]:JSON.stringify(rows)},destination:'internal'};
   const out=await exportDataBackup(opts);assert.ok(out.ok,out.message);
   if(process.env.STUDIO_TEST_BACKUP_OUTPUT)fs.copyFileSync(out.path,process.env.STUDIO_TEST_BACKUP_OUTPUT);
   const zip=await require('jszip').loadAsync(fs.readFileSync(out.path));
   const manifest=await zip.file(QUICK_ENTRY).async('string');assert.ok(!manifest.includes('base64'));const ref=JSON.parse(manifest).flatMap(r=>r.data.preciseReferences||[])[0];assert.ok(zip.file(ref.imageAsset.asset));
   const result=await importDataBackup({path:out.path,categories:opts.categories,confirmConfigurationOverwrite:false});
   assert.ok(result.ok,result.message);assert.deepEqual(result.quickCards,rows);return result.quickCards;
 });
 ipcMain.once('finished',(_,err)=>{clearTimeout(watchdog);if(err)console.error(err);else console.log('PASS Windows Electron: real IndexedDB -> .naisbackup ZIP -> restore -> IndexedDB. Text, disabled character, reference bytes, duplicate skip, existing local edits retained, lightweight omission verified.');app.exit(err?1:0)});
 app.whenReady().then(async()=>{const w=new BrowserWindow({show:false,webPreferences:{preload:__filename,sandbox:false,contextIsolation:true}});await w.loadFile(html)});
}else if(process.type==='renderer'){
 window.addEventListener('DOMContentLoaded',()=>void (async()=>{
 const {writeCard,snapshotCards,mergeCardRecords,readCard}=require(resolve('src/quick-cards.js'));
 const l1={id:'prompt',name:'Draft',sections:['positive','characters']}, d1={params:{positivePrompt:'blue'},charCaptions:[{id:'role',enabled:false,prompt:'red',useCoords:false,x:.5,y:.5}]};
 const l2={id:'image',name:'Reference',sections:['precise']}, b='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=',d2={params:{},refModel:'nai-diffusion-5-full',preciseReferences:[{id:'r',base64:b,previewUrl:'file:///PRIVATE/never-archive-this-path.png',type:'character',strength:1,fidelity:1}]};
 await writeCard(l1,d1);await writeCard(l2,d2);assert.deepEqual((await snapshotCards(false)).map(r=>r.label.id),['prompt']);
 const {portableLocalCards}=require(resolve('src/quick-card-backup.js'));const {records:rows,skipped}=portableLocalCards(await snapshotCards());assert.equal(skipped,0);assert.ok(!JSON.stringify(rows).includes('PRIVATE'));assert.equal(rows.length,2);const restored=await electron.ipcRenderer.invoke('roundtrip',rows);
 await writeCard(l1);await writeCard(l2);assert.deepEqual(await snapshotCards(),[]);
 assert.deepEqual(await mergeCardRecords(restored),{imported:2,skipped:0});assert.deepEqual(await snapshotCards(),rows);
 await writeCard(l1,{...d1,params:{positivePrompt:'new local edit'}});assert.deepEqual(await mergeCardRecords(restored),{imported:0,skipped:2});
 assert.equal((await readCard(l1.id)).params.positivePrompt,'new local edit');electron.ipcRenderer.send('finished','');
 })().catch(e=>electron.ipcRenderer.send('finished',String(e.stack||e))));
}
