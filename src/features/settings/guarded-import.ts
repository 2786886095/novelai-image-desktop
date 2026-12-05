type TaskState={isGenerating:boolean;isGenerateQueueRunning:boolean;batchRunning:boolean;queueAdding:boolean;queuePaused:boolean;generationQueue:readonly unknown[]};
export const backupRestoreBusy=(s:TaskState)=>!!(s.isGenerating||s.isGenerateQueueRunning||s.batchRunning||s.queueAdding||s.queuePaused||s.generationQueue.length);
export async function guardedImport<T,R>(blocked:()=>boolean,prepare:()=>Promise<T>,restore:(snapshot:T)=>Promise<R>){
 if(blocked())return;
 const snapshot=await prepare();
 if(!blocked())return restore(snapshot);
}
