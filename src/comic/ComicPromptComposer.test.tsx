import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {ReactElement} from 'react';
import {getBuiltinTemplates,type TemplateLibraryState} from '../../shared/template-library';
const h=vi.hoisted(()=>({slots:[] as any[],cursor:0,effects:[] as Array<()=>void>,settings:{} as any,api:vi.fn(),cancel:vi.fn(),get:vi.fn(),values:new Map<string,string>(),events:new Map<string,()=>void>(),copy:vi.fn()}));
vi.mock('react',async original=>({...await original<typeof import('react')>(),useId:()=> 'comic-ui-test',useState:(initial:any)=>{const n=h.cursor++;if(!(n in h.slots))h.slots[n]=typeof initial==='function'?initial():initial;return[h.slots[n],(next:any)=>{h.slots[n]=typeof next==='function'?next(h.slots[n]):next;}];},useRef:(initial:any)=>{const n=h.cursor++;return h.slots[n]??={current:initial};},useEffect:(fn:()=>void,deps:any[])=>{const n=h.cursor++,previous=h.slots[n];if(!previous||deps.some((v,i)=>v!==previous[i])){h.slots[n]=deps;h.effects.push(fn);}}}));
vi.mock('../store',()=>({useAppStore:Object.assign((selector:any)=>selector({settings:h.settings}),{getState:()=>({settings:h.settings})})}));
vi.mock('../components/ui',()=>({Button:'button',SelectMenu:'studio-select'}));vi.mock('../components/icons',()=>({Icon:'icon'}));
import {ComicPromptComposer,comicComposerSettingsContext,readComicComposerDraft,emptyComicComposerDraft} from './ComicPromptComposer';
const walk=(value:any):ReactElement<Record<string,any>>[]=>Array.isArray(value)?value.flatMap(walk):value&&typeof value==='object'&&'props'in value?[value,...walk(value.props.children)]:[];
const content=(value:any):string=>Array.isArray(value)?value.map(content).join(''):typeof value==='string'||typeof value==='number'?String(value):value?.props?content(value.props.children):'';
let props:any;
const render=()=>{h.cursor=0;const nodes=walk(ComicPromptComposer(props));const effects=h.effects.splice(0);effects.forEach(fn=>fn());return nodes;};
const field=(suffix:string)=>render().find(n=>n.props.id==='comic-ui-test-'+suffix)!;
const button=(label:string)=>render().find(n=>n.type==='button'&&content(n).includes(label))!;
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
const deferred=<T,>()=>{let resolve!:(x:T)=>void;const promise=new Promise<T>(r=>resolve=r);return {promise,resolve};};
const library=():TemplateLibraryState=>({revision:'library-1',custom:[],selection:{},builtins:getBuiltinTemplates(),warnings:[]});
const generated=(request:any,lines:string[])=>({ok:true,action:'generate',format:request.format,requestId:request.requestId,message:'fixture',countStatus:'exact',lines,expected:lines.length,notes:'continuity fixture'});
beforeEach(()=>{h.slots=[];h.cursor=0;h.effects=[];h.values.clear();h.events.clear();h.api.mockReset();h.cancel.mockReset().mockResolvedValue({ok:true});h.get.mockReset().mockResolvedValue(library());h.copy.mockReset().mockResolvedValue(undefined);h.settings={language:'en-US',convertApiUrl:'https://fixture.invalid/v1',convertApiModel:'model-one',convertApiKey:'synthetic-secret-never-persist'};props={draftKey:'fixture.comic-draft',language:'en-US',initialInput:'A girl opens a letter.'};vi.stubGlobal('localStorage',{getItem:(k:string)=>h.values.get(k)??null,setItem:(k:string,v:string)=>h.values.set(k,v)});vi.stubGlobal('window',{naiDesktop:{comicPrompt:h.api,cancelComicPrompt:h.cancel,templateLibraryGet:h.get},addEventListener:(k:string,fn:()=>void)=>h.events.set(k,fn),removeEventListener:(k:string)=>h.events.delete(k)});vi.stubGlobal('navigator',{clipboard:{writeText:h.copy}});});
afterEach(()=>vi.unstubAllGlobals());
const board=(r:any)=>{const panel={position:'top',camera:'medium',scene:'room',actors:'right',action:'opens letter',dialogue:['你好'],balloon:'right',sfx:'',transition:''};return {ok:true,action:'storyboard',storyboard:{nodes:'opening',pacing:'rising',cuts:'',characters:'black hair',pages:Array.from({length:r.totalPages},()=>({purpose:'opening',layout:'L1',ending:'',turn:'',cuts:'',panels:Array.from({length:r.format==='jp-page'?4:1},(_,i)=>({...panel,dialogue:i===0?['你好']:[]}))}))}}};
it('shows two comic templates and page units without any image three-mode controls or automatic API requests',async()=>{
 render();await tick();const nodes=render(),all=content(nodes);expect(all).toContain('Japanese full page');expect(all).toContain('Single panel');expect(all).toContain('Total pages');expect(all).not.toContain('Danbooru');expect(h.api).not.toHaveBeenCalled();expect(button('Create storyboard').props.disabled).toBe(true);expect(nodes.filter(n=>n.type==='button'&&n.props['aria-pressed']!==undefined)).toHaveLength(4);
});
it('only an explicit recommendation click calls the conversion IPC and fills editable pages with the real returned reason',async()=>{
 h.api.mockImplementation(async request=>({ok:true,requestId:request.requestId,action:'recommend',format:request.format,pages:7,reason:'Seven story beats.',beats:['arrival']}));render();await tick();button('Get AI recommendation').props.onClick();await tick();expect(h.api).toHaveBeenCalledOnce();expect(h.api.mock.calls[0][0]).toMatchObject({action:'recommend',format:'jp-page',input:props.initialInput,templateRevision:'library-1'});expect(field('pages').props.value).toBe('7');expect(content(render())).toContain('Seven story beats.');field('pages').props.onChange({target:{value:'9'}});expect(field('pages').props.value).toBe('9');
});
it('requires review, then compiles one page at a time without auto-importing',async()=>{
 props.onImport=vi.fn(async()=>true);h.api.mockImplementation(async r=>r.action==='storyboard'?board(r):generated(r,['1girl | girl, page '+r.batchFrom]));render();await tick();field('pages').props.onChange({target:{value:'6'}});button('Enter pages manually').props.onClick();button('Create storyboard').props.onClick();await tick();expect(h.api).toHaveBeenCalledOnce();expect(field('result')).toBeUndefined();button('Approve and compile pages').props.onClick();await tick();expect(h.api).toHaveBeenCalledTimes(7);expect(h.api.mock.calls.slice(1).map(([r])=>[r.pages,r.batchFrom])).toEqual([1,2,3,4,5,6].map(n=>[1,n]));expect(h.api.mock.calls[1][0].approvedPage).toContain('你好');expect(props.onImport).not.toHaveBeenCalled();expect(button('Confirm page import').props.disabled).toBe(false);button('Confirm page import').props.onClick();await tick();expect(props.onImport.mock.calls[0][0]).toHaveLength(6);
});
it('request failure and cancellation retain the existing draft and a late cancelled result cannot overwrite it',async()=>{
 const old=emptyComicComposerDraft(props.initialInput);old.result='1girl, retained draft';old.completedPages=1;h.values.set(props.draftKey,JSON.stringify(old));const pending=deferred<any>();h.api.mockReturnValue(pending.promise);render();await tick();button('Enter pages manually').props.onClick();button('Create storyboard').props.onClick();await tick();button('Cancel this request').props.onClick();expect(h.cancel).toHaveBeenCalledOnce();pending.resolve(generated(h.api.mock.calls[0][0],['1girl, must not overwrite']));await tick();expect(field('result').props.value).toBe('1girl, retained draft');
});
it('a changed input or manually edited result routes the response to old results instead of overwriting edits',async()=>{
 const old=emptyComicComposerDraft(props.initialInput);old.result='1girl, old';h.values.set(props.draftKey,JSON.stringify(old));const pending=deferred<any>();h.api.mockReturnValue(pending.promise);render();await tick();button('Enter pages manually').props.onClick();button('Create storyboard').props.onClick();await tick();field('input').props.onChange({target:{value:'Changed story'}});field('result').props.onChange({target:{value:'1girl, hand edited'}});pending.resolve(generated(h.api.mock.calls[0][0],Array(4).fill('1girl, old response')));await tick();expect(field('result').props.value).toBe('1girl, hand edited');expect(content(render())).toContain('An older request finished.');expect(content(render())).toContain('old response');
});
it('actual API model changes invalidate in-flight responses and keys are never serialized into drafts or contexts',async()=>{
 const before=comicComposerSettingsContext(h.settings);expect(before).not.toContain(h.settings.convertApiKey);expect(comicComposerSettingsContext({...h.settings,convertApiModel:'another-model'})).not.toBe(before);
 const pending=deferred<any>();h.api.mockReturnValue(pending.promise);render();await tick();button('Enter pages manually').props.onClick();button('Create storyboard').props.onClick();await tick();h.settings={...h.settings,convertApiModel:'model-two'};pending.resolve(generated(h.api.mock.calls[0][0],Array(4).fill('1girl, old-model')));await tick();expect(render().some(n=>n.props.id==='comic-ui-test-result')).toBe(false);expect(content(render())).toContain('An older request finished.');expect([...h.values.values()].join('')).not.toContain('synthetic-secret');
});
it('a credential change is compared only in memory and invalidates its response',async()=>{
 const pending=deferred<any>();h.api.mockReturnValue(pending.promise);render();await tick();button('Enter pages manually').props.onClick();button('Create storyboard').props.onClick();await tick();h.settings={...h.settings,convertApiKey:'synthetic-second-secret'};pending.resolve(generated(h.api.mock.calls[0][0],Array(4).fill('1girl, prior key')));await tick();expect(content(render())).toContain('An older request finished.');expect([...h.values.values()].join('')).not.toContain('synthetic-second-secret');
});
it('corrupt template library fails closed before conversion, while template metadata remains inspectable',async()=>{
 h.get.mockResolvedValue({...library(),readOnly:true,warnings:['corrupt library retained']});render();await tick();expect(button('Create storyboard').props.disabled).toBe(true);button('Enter pages manually').props.onClick();button('Create storyboard').props.onClick();await tick();expect(h.api).not.toHaveBeenCalled();expect(content(render())).toContain('corrupt library retained');
});
it('malformed generation cannot replace a valid old draft or import it automatically',async()=>{
 const old=emptyComicComposerDraft(props.initialInput);old.result='1girl, retained';h.values.set(props.draftKey,JSON.stringify(old));h.api.mockResolvedValue({ok:false,requestId:'fixture',format:'jp-page',action:'generate',message:'truncated',countStatus:'truncated',lines:['1girl, partial'],raw:'<<<PAGES\n1girl, partial'});render();await tick();button('Enter pages manually').props.onClick();button('Create storyboard').props.onClick();await tick();expect(field('result').props.value).toBe('1girl, retained');expect(content(render())).toContain('partial');expect(h.api).toHaveBeenCalledOnce();
});
it('draft survives a fresh mount and normal output has a copy action without requiring an import callback',async()=>{
 h.api.mockImplementation(async r=>r.action==='storyboard'?board(r):generated(r,['1girl, copy me']));render();await tick();button('Enter pages manually').props.onClick();button('Create storyboard').props.onClick();await tick();button('Approve and compile pages').props.onClick();await tick();button('Copy prompt draft').props.onClick();await tick();expect(h.copy).toHaveBeenCalledWith(Array(4).fill('1girl, copy me').join('\n'));expect([...h.values.values()].join('')).not.toContain('synthetic-secret');const saved=h.values.get(props.draftKey);h.slots=[];h.cursor=0;h.effects=[];render();await tick();expect(field('result').props.value).toBe(Array(4).fill('1girl, copy me').join('\n'));expect(saved).toBeTruthy();
});
it('malformed saved draft is left byte-identical instead of being replaced with an empty record',()=>{
 const raw='{broken';h.values.set(props.draftKey,raw);expect(readComicComposerDraft(localStorage,props.draftKey).corrupt).toBe(true);render();field('input').props.onChange({target:{value:'temporary'}});render();expect(h.values.get(props.draftKey)).toBe(raw);
});

it('single-panel failure retains successful pages and continuation retries the failed page',async()=>{let failed=false;h.api.mockImplementation(async r=>r.action==='storyboard'?board(r):r.batchFrom===2&&!failed?(failed=true,{ok:false,message:'timeout'}):generated(r,['1girl, page '+r.batchFrom]));render();await tick();button('Single panel').props.onClick();button('Enter pages manually').props.onClick();field('pages').props.onChange({target:{value:'3'}});button('Create storyboard').props.onClick();await tick();button('Approve and compile pages').props.onClick();await tick();expect(field('result').props.value).toBe('1girl, page 1');button('Resume at page').props.onClick();await tick();expect(h.api.mock.calls.slice(1).map(([r])=>r.batchFrom)).toEqual([1,2,2,3]);expect(field('result').props.value.split('\n')).toHaveLength(3)});
it('switching recommendation mode while planning is pending preserves the manually selected page count',async()=>{
 const pending=deferred<any>();h.api.mockReturnValue(pending.promise);render();await tick();button('Get AI recommendation').props.onClick();await tick();button('Enter pages manually').props.onClick();pending.resolve({ok:true,requestId:h.api.mock.calls[0][0].requestId,format:'jp-page',action:'recommend',pages:11,reason:'old recommendation'});await tick();expect(field('pages').props.value).toBe('4');expect(content(render())).toContain('An older request finished.');
});
it('changing the selected template while a request runs preserves the previous output',async()=>{
 const pending=deferred<any>();h.api.mockReturnValue(pending.promise);render();await tick();button('Enter pages manually').props.onClick();button('Create storyboard').props.onClick();await tick();h.get.mockResolvedValue({...library(),revision:'library-2'});pending.resolve(generated(h.api.mock.calls[0][0],Array(4).fill('1girl, old template')));await tick();expect(render().some(n=>n.props.id==='comic-ui-test-result')).toBe(false);expect(content(render())).toContain('An older request finished.');
});

it('uses Studio menus for the active format and color, without duplicating the active title',async()=>{
 render();await tick();
 const menus=()=>render().filter(n=>String(n.type)==='studio-select');
 const [template,color]=menus();expect(menus()).toHaveLength(2);
 expect(template.props.options).toHaveLength(4);expect(template.props.options.every((o:any)=>o.value.startsWith('comic.jp-page'))).toBe(true);
 expect(content(render())).not.toContain(template.props.options[0].label);
 expect(color.props.options.map((o:any)=>o.value)).toEqual(['color','mono']);color.props.onChange('mono');expect(menus()[1].props.value).toBe('mono');
 button('Single panel').props.onClick();expect(menus()[0].props.options).toHaveLength(3);expect(menus()[0].props.options.every((o:any)=>o.value.startsWith('comic.single-panel'))).toBe(true);
 expect(h.api).not.toHaveBeenCalled();
});

it('clears dialogue through review, saves, and reopens the same editable five-panel board',async()=>{
 h.api.mockImplementation(async r=>{
  const reply=board({...r,totalPages:1});const panels=reply.storyboard.pages[0].panels;
  panels.push({...panels[0],dialogue:[]});panels.forEach((p,i)=>p.dialogue=i===0?['erase me','keep me']:i<3?['keep me']:[]);
  return reply;
 });
 render();await tick();button('Enter pages manually').props.onClick();field('pages').props.onChange({target:{value:'1'}});
 button('Create storyboard').props.onClick();await tick();
 const {StoryboardReview}=await import('./StoryboardReview');
 const review=()=>render().find(n=>n.type===StoryboardReview)!;
 const lines=walk(StoryboardReview(review().props as any)).find(n=>n.type==='textarea'&&n.props.value==='erase me\nkeep me')!;
 lines.props.onChange({target:{value:''}});render();
 expect(JSON.parse(h.values.get(props.draftKey)!).storyboard.pages[0].panels[0].dialogue).toEqual([]);
 h.slots=[];h.cursor=0;render();await tick();
 const panels=review().props.board.pages[0].panels;
 expect(panels).toHaveLength(5);expect(panels.map((p:any)=>p.dialogue)).toEqual([[],['keep me'],['keep me'],[],[]]);expect(field('input').props.value).toBe(props.initialInput);
});
it('keeps old drafts with no storyboard and editable drafts that are not yet valid submissions',()=>{
 const old=emptyComicComposerDraft('original story');old.result='old output';const load=(v:unknown)=>readComicComposerDraft({getItem:()=>JSON.stringify(v)},props.draftKey);
 expect(load(old)).toMatchObject({corrupt:false,draft:{input:old.input,result:old.result}});
 const b=board({totalPages:1,format:'jp-page'}).storyboard;
 b.pages[0].panels[0].dialogue=['one','two','three'];
 const draft=load({...old,storyboard:b,pages:'2',format:'single-panel'});
 expect(draft.corrupt).toBe(false);expect(draft.draft.storyboard?.pages[0].panels[0].dialogue).toEqual(['one','two','three']);
});
it('does not submit a paid conversion after edits during the async template preflight',async()=>{
 render();await tick();button('Enter pages manually').props.onClick();
 const gate=deferred<TemplateLibraryState>();h.get.mockReturnValueOnce(gate.promise);
 button('Create storyboard').props.onClick();field('input').props.onChange({target:{value:'new story'}});
 gate.resolve(library());await tick();expect(h.api).not.toHaveBeenCalled();expect(field('input').props.value).toBe('new story');
});
