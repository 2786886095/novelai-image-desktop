import {it,vi,expect,afterEach} from 'vitest';
import {useAppStore as store} from './store';
import {captureSections} from './quick-cards';
const gate=<T,>()=>{let done!:(x:T)=>void;const promise=new Promise<T>(f=>done=f);return {promise,done}};
const acc={hasToken:true,accountId:'fixture',anlasBalance:1000} as any;
const item={id:'test',filePath:'test.png',date:'2026-12-05',actualSeed:1} as any;
function base(bridge:Record<string,unknown>){store.setState(store.getInitialState(),true);vi.stubGlobal('window',{naiDesktop:{setSetting:async()=>{},...bridge}});store.setState({account:acc,workbenchImage:{width:832,height:1216,filePath:'input.png'} as any,refreshAccount:async()=>acc,refreshHistory:async()=>{},params:{...store.getState().params,positivePrompt:'test'}})}
afterEach(()=>{vi.unstubAllGlobals();store.setState(store.getInitialState(),true)});
it('cancelled quote never submits or unlocks its successor',async()=>{
 const quote=gate<any>(),b=gate<any>(),called=gate<boolean>(),started=gate<boolean>();const post=vi.fn(async()=>({ok:false,message:'audit failure'}));base({quoteAnlas:()=>{called.done(true);return quote.promise},upscaleImage:post,cancel:async()=>{},generateCompatible:()=>{started.done(true);return b.promise}});
 const a=store.getState().upscaleCurrentImage();await called.promise;await store.getState().cancel();store.setState({settings:{imageProvider:'openai-images'} as any});const newer=store.getState().generate();await started.promise;expect(post).toHaveBeenCalledTimes(0);quote.done({ok:true,amount:1});await a;expect(post).toHaveBeenCalledTimes(0);expect(store.getState().isGenerating).toBe(true);b.done({ok:true,items:[],message:'done'});await newer;
});
it('saved image unlocks before pending history refresh',async()=>{
 const wait=gate<void>(),started=gate<boolean>();base({quoteAnlas:async()=>({ok:true,amount:1}),upscaleImage:async()=>({ok:true,item,message:'saved'})});store.setState({refreshHistory:()=>{started.done(true);return wait.promise}});const a=store.getState().upscaleCurrentImage();await started.promise;expect(store.getState().currentImage?.id).toBe('test');await a;expect(store.getState().isGenerating).toBe(false);expect(store.getState().applyQuickCard({params:{width:832}})).toBe(true);wait.done();expect(store.getState().isGenerating).toBe(false);
});
it('inpaint applies to visible prompt only and snapshots the visible editor',()=>{
 base({});store.setState({activeTab:'inpaint',inpaintPositivePrompt:'visible before'});const s=store.getState();expect(s.applyQuickCard(captureSections({...s,activeTab:'generate',params:{...s.params,positivePrompt:'card value'}},['positive']))).toBe(true);expect(store.getState().params.positivePrompt).toBe('test');expect(store.getState().inpaintPositivePrompt).toBe('card value');expect(captureSections(store.getState(),['positive']).params.positivePrompt).toBe('card value');
});

it('in-flight cancelled director result never changes newer task or submits twice',async()=>{
 const a=gate<any>(),called=gate<boolean>(),post=vi.fn(()=>{called.done(true);return a.promise}),b=gate<any>(),started=gate<boolean>();
 base({quoteAnlas:async()=>({ok:true,amount:1}),augmentImage:post,cancel:async()=>{},generateCompatible:()=>{started.done(true);return b.promise}});
 const old=store.getState().runDirectorTool();await called.promise;await store.getState().cancel();store.setState({settings:{imageProvider:'openai-images'} as any});
 const newer=store.getState().generate();await started.promise;const id=store.getState().activeGenerationRunId;a.done({ok:true,items:[item],message:'old'});await old;
 expect(store.getState().activeGenerationRunId).toBe(id);expect(store.getState().isGenerating).toBe(true);expect(store.getState().currentImage?.id).not.toBe(item.id);expect(post).toHaveBeenCalledTimes(1);
 b.done({ok:true,items:[],message:'done'});await newer;
});
it('OpenAI edit uses its own draft, does not silently apply unrelated fields',()=>{
 base({});store.setState({activeTab:'inpaint',settings:{inpaintEngine:'openai'} as any,openaiEditPrompt:'original edit'});
 expect(captureSections(store.getState(),['positive']).params.positivePrompt).toBe('original edit');
 expect(store.getState().applyQuickCard({params:{positivePrompt:'new edit'}})).toBe(true);
 expect(store.getState().openaiEditPrompt).toBe('new edit');expect(store.getState().params.positivePrompt).toBe('test');
 expect(store.getState().applyQuickCard({params:{positivePrompt:'ignore',width:1024}})).toBe(false);expect(store.getState().openaiEditPrompt).toBe('new edit');
});

it.each([['2026-12-05','',true],['other-date','',false],['2026-12-05','other-group',false]] as const)('cancelled paid pass reconciles only matching history date=%s group=%s',async(date,group,visible)=>{
 const first=gate<any>(),posted=gate<boolean>(),next=gate<any>(),started=gate<boolean>();
 const upscale=vi.fn(()=>{posted.done(true);return first.promise});
 base({quoteAnlas:async()=>({ok:true,amount:1}),upscaleImage:upscale,cancel:async()=>{},generateCompatible:()=>{started.done(true);return next.promise}});
 const run=store.getState().upscaleCurrentImage();await posted.promise;await store.getState().cancel();
 store.setState({selectedDate:date,selectedGroupId:group,currentImage:{...item,id:'other-preview'},settings:{imageProvider:'openai-images'} as any});
 const active=store.getState().generate();await started.promise;const id=store.getState().activeGenerationRunId;
 first.done({ok:true,item,message:'first pass saved'});await run;
 expect(upscale).toHaveBeenCalledTimes(1);expect(store.getState().history.some(x=>x.id===item.id)).toBe(visible);expect(store.getState().currentImage?.id).toBe('other-preview');expect(store.getState().selectedDate).toBe(date);expect(store.getState().activeGenerationRunId).toBe(id);expect(store.getState().isGenerating).toBe(true);
 next.done({ok:true,items:[],message:'done'});await active;
});
