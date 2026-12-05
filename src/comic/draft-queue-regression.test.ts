import {it,expect,vi} from 'vitest';
import {parseV5Storyboard} from './v5-storyboard';
import {createComicProjectStore} from './project-store';
import {createComicGenerationQueue} from './generation-queue';
import {createTagComicPanel,TAG_COMIC_STORAGE_KEY} from './tag-comic';
import {DEFAULT_PARAMS,type TagComicProject,type GenerateResult} from '../types';

it('reads legacy blank dialogue slots as silent panels before counting bubbles',()=>{
 const panel={position:'',camera:'',scene:'',actors:'',action:'',dialogue:[''],balloon:'',sfx:'',transition:''};
 const raw=JSON.stringify({nodes:'n',pacing:'',cuts:'',characters:'c',pages:[{purpose:'p',layout:'L1',ending:'',turn:'',cuts:'',panels:Array(5).fill(panel)}]});
 expect(parseV5Storyboard(raw,1,false).pages[0].panels.map(p=>p.dialogue)).toEqual([[],[],[],[],[]]);
});

function setup(){
 const values=new Map<string,string>(),storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}};
 const store=createComicProjectStore({storage,params:()=>DEFAULT_PARAMS});
 store.update(p=>({...p,panels:[createTagComicPanel('first',1),createTagComicPanel('second',2)]}));
 let finish!:(r:GenerateResult)=>void;const pending=new Promise<GenerateResult>(r=>finish=r);
 const generate=vi.fn(()=>pending);
 const queue=createComicGenerationQueue({store,storage,hasToken:async()=>true,quote:async()=>1,generate,cancel:async()=>{}});
 function launch(){const {project,revision}=store.read();queue.launch(project.panels.map(p=>({panelId:p.id,ordinal:0})),{expectedRevision:revision,confirm:async()=>true});}
 function external(edit:(p:TagComicProject)=>void){const p=JSON.parse(storage.getItem(TAG_COMIC_STORAGE_KEY)!);edit(p);storage.setItem(TAG_COMIC_STORAGE_KEY,JSON.stringify(p));}
 const saved:GenerateResult={ok:true,message:'saved',items:[{id:'first-output',filePath:'1.png',fileUrl:'fixture:1',date:'today',createdAt:'today',groupId:'group',params:DEFAULT_PARAMS,actualSeed:1,model:'fixture',width:1,height:1}]};
 return {store,queue,launch,generate,external,finish:()=>finish(saved)};
}
for(const index of [0,1])for(const op of ['edit','delete']){
 it('protects '+(index?'waiting':'in-flight')+' panel on '+op+' during generation',async()=>{
  const f=setup();f.launch();await vi.waitFor(()=>expect(f.generate).toHaveBeenCalledTimes(1));
  const change=(p:TagComicProject)=>{if(op==='edit')p.panels[index].prompt='replacement';else p.panels.splice(index,1);return p;};
  expect(()=>f.store.update(change)).toThrow();
  f.external(change);f.finish();await f.queue.settled();
  expect(f.generate).toHaveBeenCalledTimes(1);expect(f.queue.getSnapshot().phase).toBe('failed');
  expect(f.store.read().project.panels.flatMap(p=>p.candidates).map(c=>c.historyItemId)).toEqual(index?['first-output']:[]);
 });
}
it('rechecks the project at the final dispatch boundary',async()=>{
 const f=setup();let changed=false;
 f.queue.subscribe(()=>{if(!changed&&f.queue.getSnapshot().inFlightPanelId){changed=true;f.external(p=>{p.panels[0].prompt='not approved';});}});
 // Resolve the stub so a baseline dispatch cannot stall the test.
 f.finish();f.launch();await f.queue.settled();expect(f.generate).not.toHaveBeenCalled();expect(f.queue.getSnapshot().phase).toBe('failed');
});
