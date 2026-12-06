import {DEFAULT_PARAMS, normalizeNAIBaseModel} from './types';
import type {GenerateParams,CharCaption,PreciseReferenceImage} from './types';
export const sections=['style','characters','precise','positive','negative','canvas'] as const;
export type Section=typeof sections[number];
export const DEFAULT_QUICK_CARD_ID='__studio_default_initial__';
export function buildDefaultInitialCardData(openaiInpaint=false):CardData {
 if(openaiInpaint) return {params:{positivePrompt:DEFAULT_PARAMS.positivePrompt}};
 const {stylePrompt,positivePrompt,negativePrompt,width,height,steps,cfgScale,cfgRescale,sampler,noiseSchedule}=DEFAULT_PARAMS;
 return {
  params:{stylePrompt,positivePrompt,negativePrompt,width,height,steps,cfgScale,cfgRescale,sampler,noiseSchedule},
  charCaptions:[],
  preciseReferences:[],
 };
}
type Draft={activeTab?:string;inpaintModel?:string;inpaintPositivePrompt?:string;openaiEditPrompt?:string;settings?:{inpaintEngine?:string}|null;inpaintSizeMode?:'original'|'custom';inpaintCustomSize?:{width:number;height:number};workbenchImage?:{width:number;height:number}|null;i2iOriginalImage?:{width:number;height:number}|null;inpaintSourceMode?:string;params:GenerateParams;charCaptions:CharCaption[];preciseReferences:PreciseReferenceImage[]};
export type CardData={inpaintSizeMode?:'original'|'custom';params:Partial<GenerateParams>;refModel?:GenerateParams["model"];charCaptions?:CharCaption[];preciseReferences?:PreciseReferenceImage[]};
export interface CardLabel {id:string;name:string;sections:Section[]}
export function captureSections(s:Draft,picked:readonly Section[]):CardData {
 const out:CardData={params:{}};
 const edit=s.activeTab==='inpaint';
 if(picked.includes('style'))out.params.stylePrompt=s.params.stylePrompt;
 if(picked.includes('positive'))out.params.positivePrompt=edit?(s.settings?.inpaintEngine==='openai'?s.openaiEditPrompt:s.inpaintPositivePrompt)??'':s.params.positivePrompt;
 if(picked.includes('negative'))out.params.negativePrompt=s.params.negativePrompt;
 if(picked.includes('canvas')){const {width,height,steps,cfgScale,cfgRescale,sampler,noiseSchedule}=s.params;Object.assign(out.params,{width,height,steps,cfgScale,cfgRescale,sampler,noiseSchedule});}
 if(edit&&picked.includes('canvas')){out.inpaintSizeMode=s.inpaintSizeMode;const img=s.inpaintSizeMode==='custom'?s.inpaintCustomSize:s.inpaintSourceMode==='original'?s.i2iOriginalImage??s.workbenchImage:s.workbenchImage;if(img)Object.assign(out.params,{width:img.width,height:img.height})}
 if(picked.includes('characters'))out.charCaptions=s.charCaptions.map(x=>({...x}));
 if(picked.includes('precise')){out.refModel=edit&&s.inpaintModel?normalizeNAIBaseModel(s.inpaintModel) as GenerateParams["model"]:s.params.model;out.preciseReferences=s.preciseReferences.map(x=>({...x}));}
 return out;
}
// Separate labels from large image payloads: opening the rail never loads image bytes.
async function db():Promise<IDBDatabase>{return new Promise((ok,no)=>{const r=indexedDB.open('studio-quick-cards',1);r.onupgradeneeded=()=>{r.result.createObjectStore('labels');r.result.createObjectStore('cards')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function read<T>(store:string,request:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{const d=await db();try{return await new Promise<T>((ok,no)=>{const r=request(d.transaction(store).objectStore(store));r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}finally{d.close()}}
export const listCards=()=>read<CardLabel[]>('labels',s=>s.getAll());
export const readCard=(id:string)=>read<CardData|undefined>('cards',s=>s.get(id));
export async function writeCard(label:CardLabel,data?:CardData){const d=await db();try{await new Promise<void>((ok,no)=>{const tx=d.transaction(['labels','cards'],'readwrite');tx.oncomplete=()=>ok();tx.onabort=()=>no(tx.error);if(data){tx.objectStore('labels').put(label,label.id);tx.objectStore('cards').put(data,label.id)}else{tx.objectStore('labels').delete(label.id);tx.objectStore('cards').delete(label.id)}})}finally{d.close()}}
// Read labels and payloads from one consistent IndexedDB snapshot.
export async function snapshotCards(includeImages=true){
 const d=await db();try{return await new Promise<{label:CardLabel,data:CardData}[]>((ok,no)=>{
  const tx=d.transaction(['labels','cards']),rows:{label:CardLabel,data:CardData}[]=[];
  const cursor=tx.objectStore('labels').openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;
    const label=c.value as CardLabel;if(!includeImages&&Array.isArray(label?.sections)&&label.sections.includes('precise')){c.continue();return}
    const r=tx.objectStore('cards').get(c.primaryKey);r.onsuccess=()=>{rows.push({label,data:r.result});c.continue()};};
  tx.oncomplete=()=>ok(rows);tx.onabort=()=>no(tx.error??Error('快捷卡数据不完整'));
 })}finally{d.close()}
}
// Merge all records in ONE transaction. Existing card IDs always win.
export async function mergeCardRecords(rows:readonly {label:CardLabel,data:CardData}[]){
 const d=await db();try{return await new Promise<{imported:number,skipped:number}>((ok,no)=>{
  const tx=d.transaction(['labels','cards'],'readwrite'),labels=tx.objectStore('labels'),cards=tx.objectStore('cards');let imported=0,skipped=0;
  for(const row of rows){const r=labels.getKey(row.label.id);r.onsuccess=()=>{if(r.result!==undefined){skipped++;return}labels.add(row.label,row.label.id);cards.add(row.data,row.label.id);imported++}}
  tx.oncomplete=()=>ok({imported,skipped});tx.onabort=()=>no(tx.error??Error('快捷卡未写入'));
 })}finally{d.close()}
}
