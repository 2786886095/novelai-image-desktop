import {it,expect,afterEach,vi} from 'vitest';
import {captureSections} from './quick-cards';
import {useAppStore} from './store';
afterEach(()=>{vi.unstubAllGlobals();useAppStore.setState(useAppStore.getInitialState(),true)});
it('applies selected card sections atomically without submitting, replacing unrelated prompts, or enabling paused characters',()=>{
 const s=useAppStore.getState();const c={id:'role',enabled:false,prompt:'saved role',negativePrompt:'no red',x:0,y:1,useCoords:true};
 const card=captureSections({...s,params:{...s.params,width:832,height:1216,positivePrompt:'must not leak',stylePrompt:'saved artist'},charCaptions:[c]},['characters','style','canvas']);
 expect(card.params).not.toHaveProperty('positivePrompt');expect(card.params).not.toHaveProperty('seed');
 expect(s.applyQuickCard(card)).toBe(true);const next=useAppStore.getState();expect(next.params.stylePrompt).toBe('saved artist');expect(next.params.positivePrompt).toBe(s.params.positivePrompt);expect(next.charCaptions).toEqual([c]);expect(next.isGenerating).toBe(false);
 useAppStore.setState({isGenerating:true});expect(s.applyQuickCard({params:{width:640}})).toBe(false);expect(useAppStore.getState().params.width).toBe(832);
});
it('round trips paused text across cold loads and unrelated parameter saves, without undoing intentional deletion',async()=>{
 const c={id:'off',enabled:false,prompt:'retained',negativePrompt:'other',x:0,y:1,useCoords:true};
 let settings:any={persistGenerateParams:false,lastGenerationState:{params:{},charCaptions:[c]}};
 vi.stubGlobal('window',{naiDesktop:{setSetting:async(k:string,v:any)=>{settings={...settings,[k]:structuredClone(v)}},getSettings:async()=>settings,onGenerationPreview:()=>()=>{},onUpdateEvent:()=>()=>{},getHistory:async()=>[],accountCached:async()=>({}),isFirstRun:async()=>false,getHistoryDates:async()=>[],getHistoryGroups:async()=>[],isPortable:async()=>false}});
 const cold=async()=>{useAppStore.setState(useAppStore.getInitialState(),true);await useAppStore.getState().load()};await cold();useAppStore.getState().applyParams({width:832});await cold();expect(useAppStore.getState().charCaptions).toEqual([c]);useAppStore.getState().clearCharCaptions();await cold();expect(useAppStore.getState().charCaptions).toEqual([]);
});
it('restores both prompts and precise image plus strength without touching other fields; rejects incompatible model or effort',()=>{
 const s=useAppStore.getState(),params={...s.params,model:'nai-diffusion-5-full' as const,effort:'high' as const,positivePrompt:'sky',negativePrompt:'rain'};
 const ref={id:'r',type:'character' as const,strength:1,fidelity:1,base64:'fixture',previewUrl:'data:image/png;base64,fixture'};
 const card=captureSections({...s,params,preciseReferences:[ref]},['precise','positive','negative']);
 useAppStore.setState({params:{...params,positivePrompt:'old',negativePrompt:'old'}});expect(s.applyQuickCard(card)).toBe(true);
 expect(useAppStore.getState().preciseReferences).toEqual([ref]);expect(useAppStore.getState().params.negativePrompt).toBe('rain');
 useAppStore.setState({params:{...params,positivePrompt:'keep',effort:'medium' as any}});expect(s.applyQuickCard(card)).toBe(false);expect(useAppStore.getState().params.positivePrompt).toBe('keep');
});
