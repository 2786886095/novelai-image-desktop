import {expect,it} from 'vitest';
import {withJobOwner,beginJob,cancelAllJobs,hasActiveImageJobs} from './job-registry';
it('isolates UI, comic, batch and two agent owners across await boundaries',async()=>{
 const names=['ui','comic','batch','agent:A','agent:B'];
 const jobs=await Promise.all(names.map(owner=>withJobOwner(owner,async()=>{await Promise.resolve();return beginJob()})));
 try{cancelAllJobs('ui');cancelAllJobs('agent:A');expect(jobs.map(j=>j.controller.signal.aborted)).toEqual([true,false,false,true,false]);expect(hasActiveImageJobs()).toBe(true);}
 finally{jobs.forEach(j=>j.end())}
 expect(hasActiveImageJobs()).toBe(false);
});
