import {expect,it,vi} from 'vitest';
import {backupRestoreBusy,guardedImport} from './guarded-import';
const idle={isGenerating:false,isGenerateQueueRunning:false,batchRunning:false,queueAdding:false,queuePaused:false,generationQueue:[]};
it.each([{queuePaused:true},{isGenerateQueueRunning:true},{batchRunning:true},{isGenerating:true},{queueAdding:true},{generationQueue:[1]}])('does not call IPC or prepare a rescue snapshot when busy %j',async patch=>{
 const save=vi.fn(async()=>1),restore=vi.fn(async()=>2);
 await guardedImport(()=>backupRestoreBusy({...idle,...patch}),save,restore);expect(save).not.toHaveBeenCalled();expect(restore).not.toHaveBeenCalled();
});
it('blocks import if a task starts during snapshot, permits the same restore once idle',async()=>{
 let busy=false;const restore=vi.fn(async(x:number)=>x+1);
 expect(await guardedImport(()=>busy,async()=>{busy=true;return 1},restore)).toBeUndefined();expect(restore).not.toHaveBeenCalled();
 busy=false;expect(await guardedImport(()=>busy,async()=>1,restore)).toBe(2);expect(restore).toHaveBeenCalledTimes(1);
});
