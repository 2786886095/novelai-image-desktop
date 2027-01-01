import {createHash} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import axios from 'axios';
import {detectInsufficientBalance} from '../../src/balance-error';
import * as proxyModule from './proxy';

const route='https://nai.langbai.cc/ai/encode-vibe';
const limit=16*1024*1024;
const sha=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
type Body={image:string;model:string;information_extracted?:number;focus_seed?:number;info_extract_seed?:number};
export function vibeResultKey(b:Body){
  return sha(JSON.stringify({version:1,model:b.model,image:sha(Buffer.from(b.image,'base64')),information:b.information_extracted??1,focusSeed:b.focus_seed??null,informationSeed:b.info_extract_seed??null}));
}
export const stationVibeScope=(token:string)=>'station:'+sha(token)+':';
const unresolved=new Set<string>(); // Never written to disk or logs.
const failure=(detail:string)=>Error('本站氛围编码：'+detail+'；未自动重新提交，未继续生图。');
type Reply={status:number;data:unknown;headers:Record<string,unknown>};
const mime=(r:Reply)=>String(r.headers['content-type']??'').split(';')[0].trim().toLowerCase();
function binary(r:Reply,lookup:boolean){
  const b=Buffer.isBuffer(r.data)?r.data:r.data instanceof ArrayBuffer?Buffer.from(r.data):undefined;
  const length=r.headers['content-length'];
  if(r.status!==200||!b?.length||b.length>limit||
    !(mime(r)==='application/binary'||(!lookup&&mime(r)==='application/octet-stream'))||
    (length!=null&&(!/^\d+$/.test(String(length))||Number(length)!==b.length))||
    /^\s*(?:<!doctype|<html|<\?xml|\{\s*"|\[\s*\{)/i.test(b.subarray(0,128).toString('utf8')))return;
  return b.toString('base64');
}
function pending(r:Reply){
  if(r.status!==202||mime(r)!=='application/json'||!Buffer.isBuffer(r.data)||r.data.length>8192)return false;
  try{return ['pending','dispatched'].includes(JSON.parse(r.data.toString('utf8')).status);}catch{return false;}
}
/** Caller verifies a bound station account; URLs are fixed and redirects forbidden. */
export async function encodeStationVibe(body:Body,token:string,signal?:AbortSignal,before?:()=>void|Promise<void>){
  const key=vibeResultKey(body),id=stationVibeScope(token)+key;
  let transport:Record<string,unknown>;
  try{transport=typeof proxyModule.proxyConfigForUrl==='function'?await proxyModule.proxyConfigForUrl('nai',route):proxyModule.proxyConfig('nai');}
  catch{transport=proxyModule.proxyConfig('nai');}
  const config={...transport,headers:{Authorization:'Bearer '+token,'Accept-Encoding':'identity'},
    maxRedirects:0,responseType:'arraybuffer' as const,maxContentLength:limit,decompress:false,signal,validateStatus:()=>true};
  signal?.throwIfAborted();await before?.();signal?.throwIfAborted();
  if(!unresolved.has(id)){
    if(unresolved.size>=1024)throw failure('待确认编码过多');
    unresolved.add(id);
    let r:Reply|undefined;
    try{r=await axios.post(route,body,{...config,timeout:600_000});}catch{signal?.throwIfAborted();}
    signal?.throwIfAborted();
    if(r){
      const result=binary(r,false);
      if(result){unresolved.delete(id);return result;}
      const balanceErr=detectInsufficientBalance(r.status,r.data,{isRelay:true});
      if(balanceErr){
        unresolved.delete(id);
        throw Object.assign(new Error(balanceErr.message),{insufficientBalance:balanceErr,relayStatus:r.status,relayNoResend:true});
      }
      if([400,401,403,413,422].includes(r.status)){unresolved.delete(id);throw failure('请求被拒绝（HTTP '+r.status+'）');}
    }
  }
  const deadline=Date.now()+180_000;
  for(let i=0;i<12;i++){
    signal?.throwIfAborted();
    const remaining=deadline-Date.now();if(remaining<=0)break;
    let r:Reply;
    try{r=await axios.get(route+'/result',{...config,params:{key},timeout:Math.min(20_000,remaining)});}
    catch{signal?.throwIfAborted();throw failure('查询中断，结果未确认');}
    signal?.throwIfAborted();
    const result=binary(r,true);
    if(result){unresolved.delete(id);return result;}
    if([404,405,501].includes(r.status))throw failure('未找到结果，或站点尚不支持取回');
    if(r.status===409)throw failure('服务端无法确认编码结果');
    const header=String(r.headers['retry-after']??'');
    if(!pending(r)||!/^\d+$/.test(header))throw failure('结果响应无效或不完整');
    const ms=Math.max(1000,Number(header)*1000);
    if(!Number.isSafeInteger(ms)||Date.now()+ms>=deadline||i===11)break;
    await sleep(ms,undefined,{signal});
  }
  throw failure('已停止等待，结果尚未确认');
}
