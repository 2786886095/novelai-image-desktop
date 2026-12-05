import type {GenerateParams,CharCaption,PreciseReferenceImage} from './types';
export const sections=['style','characters','precise','positive','negative','canvas'] as const;
export type Section=typeof sections[number];
type Draft={params:GenerateParams;charCaptions:CharCaption[];preciseReferences:PreciseReferenceImage[]};
export type CardData={params:Partial<GenerateParams>;refModel?:GenerateParams["model"];charCaptions?:CharCaption[];preciseReferences?:PreciseReferenceImage[]};
export interface CardLabel {id:string;name:string;sections:Section[]}
export function captureSections(s:Draft,picked:readonly Section[]):CardData {
 const out:CardData={params:{}};
 if(picked.includes('style'))out.params.stylePrompt=s.params.stylePrompt;
 if(picked.includes('positive'))out.params.positivePrompt=s.params.positivePrompt;
 if(picked.includes('negative'))out.params.negativePrompt=s.params.negativePrompt;
 if(picked.includes('canvas')){const {width,height,steps,cfgScale,cfgRescale,sampler,noiseSchedule}=s.params;Object.assign(out.params,{width,height,steps,cfgScale,cfgRescale,sampler,noiseSchedule});}
 if(picked.includes('characters'))out.charCaptions=s.charCaptions.map(x=>({...x}));
 if(picked.includes('precise')){out.refModel=s.params.model;out.preciseReferences=s.preciseReferences.map(x=>({...x}));}
 return out;
}
// Separate labels from large image payloads: opening the rail never loads image bytes.
async function db():Promise<IDBDatabase>{return new Promise((ok,no)=>{const r=indexedDB.open('studio-quick-cards',1);r.onupgradeneeded=()=>{r.result.createObjectStore('labels');r.result.createObjectStore('cards')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function read<T>(store:string,request:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{const d=await db();try{return await new Promise<T>((ok,no)=>{const r=request(d.transaction(store).objectStore(store));r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}finally{d.close()}}
export const listCards=()=>read<CardLabel[]>('labels',s=>s.getAll());
export const readCard=(id:string)=>read<CardData|undefined>('cards',s=>s.get(id));
export async function writeCard(label:CardLabel,data?:CardData){const d=await db();try{await new Promise<void>((ok,no)=>{const tx=d.transaction(['labels','cards'],'readwrite');tx.oncomplete=()=>ok();tx.onabort=()=>no(tx.error);if(data){tx.objectStore('labels').put(label,label.id);tx.objectStore('cards').put(data,label.id)}else{tx.objectStore('labels').delete(label.id);tx.objectStore('cards').delete(label.id)}})}finally{d.close()}}
