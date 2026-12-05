import {PRECISE_REFERENCE_TYPES} from './types';
import {sections,type CardLabel,type CardData} from './quick-cards';
export const QUICK_BACKUP_KEY='studio:private-quick-cards/v1';
export const QUICK_ENTRY='data/desktop-quick-cards.json';
export type CardRecord={label:CardLabel,data:CardData};
const bad=():never=>{throw Error('快捷卡备份无效或过大，未恢复快捷卡。')};
const obj=(x:any)=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=(v:any,max:number)=>typeof v==='string'&&v.length<=max;
const keys=(v:any,allowed:readonly string[])=>obj(v)&&Object.keys(v).every(k=>allowed.includes(k));
const id=(v:any)=>str(v,128)&&!!v;
const validBase64=(v:any)=>str(v,48*1024*1024)&&v.length>0&&v.length%4===0&&!/[^A-Za-z0-9+/=]/.test(v)&&(v.indexOf('=')===-1||/^={1,2}$/.test(v.slice(v.indexOf('='))));
export function checkCardRecords(raw:unknown):CardRecord[]{
 if(!Array.isArray(raw)||raw.length>4096)bad();
 const rows=raw as CardRecord[],ids=new Set<string>();
 for(const row of rows){
  if(!obj(row)||!obj(row.label)||!obj(row.data))bad();
  const {label:l,data:d}=row;
  if(!keys(l,['id','name','sections'])||!id(l.id)||ids.has(l.id)||!str(l.name,64)||!l.name.trim()||!Array.isArray(l.sections)||!l.sections.length||l.sections.length>6||l.sections.some(k=>!sections.includes(k)))bad();
  ids.add(l.id);
  const has=(k:typeof sections[number])=>l.sections.includes(k);
  const canvas=['width','height','steps','cfgScale','cfgRescale','sampler','noiseSchedule'];
  const allowed=[...(has('canvas')?canvas:[]),...(has('style')?['stylePrompt']:[]),...(has('positive')?['positivePrompt']:[]),...(has('negative')?['negativePrompt']:[])];
  if(!keys(d,['params',...(has('precise')?['preciseReferences','refModel']:[]),...(has('characters')?['charCaptions']:[]),...(has('canvas')?['inpaintSizeMode']:[])])||!keys(d.params,allowed)||allowed.some(k=>!(k in d.params)))bad();
  if(d.inpaintSizeMode!==undefined&&!['original','custom'].includes(d.inpaintSizeMode))bad();
  for(const [k,v] of Object.entries(d.params))if(['width','height','steps','cfgScale','cfgRescale'].includes(k)?!Number.isFinite(v):!str(v,200000))bad();
  if(has('characters')&&(!Array.isArray(d.charCaptions)||d.charCaptions.length>32||d.charCaptions.some(c=>!keys(c,['id','name','enabled','prompt','negativePrompt','useCoords','x','y'])||!id(c.id)||!str(c.prompt,200000)||!str(c.negativePrompt??'',200000)||!str(c.name??'',128)||typeof c.useCoords!=='boolean'||(c.enabled!==undefined&&typeof c.enabled!=='boolean')||![c.x,c.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))))bad();
  if(has('precise')&&(!Array.isArray(d.preciseReferences)||!str(d.refModel,100)||d.preciseReferences.length>32||d.preciseReferences.some(r=>!keys(r,['id','base64','previewUrl','srcWidth','srcHeight','type','strength','fidelity','informationExtracted'])||!id(r.id)||!PRECISE_REFERENCE_TYPES.includes(r.type)||!validBase64(r.base64)||!Number.isFinite(r.strength)||!Number.isFinite(r.fidelity)||!str(r.previewUrl,48*1024*1024)||!/^data:image\/(png|jpeg|webp|gif|bmp|avif);base64,/i.test(r.previewUrl)||!validBase64(r.previewUrl.slice(r.previewUrl.indexOf(',')+1)))))bad();
 }
 return rows;
}

export function portableLocalCards(rows:CardRecord[]){
 const records:CardRecord[]=[],seen=new Set<string>();let skipped=0;
 for(const row of rows)try{
   const refs=row.data.preciseReferences?.map(ref=>{
     if(!validBase64(ref.base64))bad();
     const h=atob(ref.base64.slice(0,32));
     const mime=h.startsWith('GIF8')?'gif':h.startsWith('BM')?'bmp':h.slice(4,8)==='ftyp'?'avif':h.startsWith('RIFF')?'webp':h.charCodeAt(0)===255?'jpeg':h.startsWith('\x89PNG')?'png':bad();
     return {...ref,previewUrl:'data:image/'+mime+';base64,'+ref.base64};
   });
   const portable=refs?{...row,data:{...row.data,preciseReferences:refs}}:row;
   checkCardRecords([portable]);if(seen.has(row.label.id)||records.length>=4096)bad();
   records.push(portable);seen.add(row.label.id);
 }catch{skipped++}
 return {records,skipped};
}
