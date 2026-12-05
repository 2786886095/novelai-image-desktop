import crypto from "crypto";

// Each paid generation call (generate/i2i/redraw/inpaint/upscale/augment) gets
// its own entry here instead of sharing one module-level AbortController. A
// slow-to-finish older call can no longer null out a newer call's controller
// out from under it, and "stop" cancels every job actually in flight instead
// of whichever one happened to hold a shared reference last.
import {AsyncLocalStorage} from 'node:async_hooks';
const owners=new AsyncLocalStorage<string>();
const jobOwners=new Map<string,string>();
export const withJobOwner=<T>(owner:string,fn:()=>T)=>owners.run(owner,fn);
export const hasActiveImageJobs=()=>jobs.size>0;
const jobs = new Map<string, AbortController>();

export function beginJob(): { id: string; controller: AbortController; end: () => void } {
  const id = crypto.randomUUID();
  const controller = new AbortController();
  jobs.set(id, controller);jobOwners.set(id,owners.getStore()??'ui');
  return {
    id,
    controller,
    end: () => {
      if (jobs.get(id) === controller){jobs.delete(id);jobOwners.delete(id);}
    },
  };
}

export function cancelAllJobs(owner?:string):boolean{
 let stopped=false;
 for(const [id,c] of jobs)if(owner===undefined||jobOwners.get(id)===owner){jobs.delete(id);jobOwners.delete(id);c.abort();stopped=true;}
 return stopped;
}
