import {Icon} from './icons';
import {useEffect,useRef,useState} from 'react';
import {useAppStore} from '../store';
import type {ImageFavorite} from '../favorites-types';

// Share in-flight reads between the thumbnail, canvas and lightbox for the same source.
const MAX_READ_CACHE_ENTRIES = 256;
const reads=new Map<string,Promise<ImageFavorite|null>>(),listeners=new Map<string,Set<()=>void>>(),mutations=new Set<string>();
const favoriteIdBySrc=new Map<string,string>(),favoriteSrcsById=new Map<string,Set<string>>();
function untrackSrc(src:string){
 const prevId=favoriteIdBySrc.get(src);
 if(!prevId)return;
 favoriteIdBySrc.delete(src);
 const group=favoriteSrcsById.get(prevId);
 if(group){group.delete(src);if(!group.size)favoriteSrcsById.delete(prevId);}
}
function trackFavoriteSrc(src:string,item:ImageFavorite|null){
 untrackSrc(src);
 if(item?.id){
  favoriteIdBySrc.set(src,item.id);
  let group=favoriteSrcsById.get(item.id);
  if(!group){group=new Set();favoriteSrcsById.set(item.id,group);}
  group.add(src);
 }
}
function trimReadCache(){
 if(reads.size<=MAX_READ_CACHE_ENTRIES)return;
 for(const key of reads.keys()){
  if(reads.size<=MAX_READ_CACHE_ENTRIES)break;
  if(!listeners.has(key)){reads.delete(key);untrackSrc(key);}
 }
 while(reads.size>MAX_READ_CACHE_ENTRIES){
  const oldest=reads.keys().next().value;
  if(oldest===undefined)break;
  reads.delete(oldest);
  // Never evict favoriteId reverse-mappings for still-mounted buttons; they are
  // cleaned up on unmount so deleting a favorite always notifies every mounted copy.
  if(!listeners.has(oldest))untrackSrc(oldest);
 }
}
function status(src:string){
 let request=reads.get(src);
 if(!request){
  request=window.naiDesktop.favoritesStatus(src);
  reads.set(src,request);
  trimReadCache();
  void request.then(result=>{
   if(reads.get(src)===request||listeners.has(src))trackFavoriteSrc(src,result);
  }).catch(()=>{if(reads.get(src)===request)reads.delete(src);});
 }
 return request;
}
function invalidateAll(){reads.clear();favoriteIdBySrc.clear();favoriteSrcsById.clear();listeners.forEach(group=>group.forEach(refresh=>refresh()));}
function invalidateSrc(src:string,next?:ImageFavorite|null){
 if(next!==undefined){reads.set(src,Promise.resolve(next));trackFavoriteSrc(src,next);trimReadCache();}
 else {reads.delete(src);untrackSrc(src);}
 listeners.get(src)?.forEach(refresh=>refresh());
}
const onWindowFavoritesChanged=(event:Event)=>{
 const detail=(event as CustomEvent<{src?:string;item?:ImageFavorite|null;favoriteId?:string}>).detail;
 if(detail&&typeof detail.src==='string'&&detail.src){
  const targets=new Set<string>([detail.src]);
  const linkedId=detail.favoriteId??detail.item?.id??favoriteIdBySrc.get(detail.src);
  if(linkedId){
   favoriteSrcsById.get(linkedId)?.forEach(s=>targets.add(s));
  }
  if(detail.item?.filePath&&listeners.has(detail.item.filePath)){
   targets.add(detail.item.filePath);
  }
  for(const target of targets)invalidateSrc(target,detail.item);
  // Adding a favorite may also match another mounted path with identical SHA-256
  // that previously resolved to null (so it had no favoriteId mapping yet).
  if(detail.item){
   for(const mountedSrc of listeners.keys()){
    if(targets.has(mountedSrc)||favoriteIdBySrc.has(mountedSrc))continue;
    invalidateSrc(mountedSrc);
   }
  }
  return;
 }
 invalidateAll();
};
let totalListeners=0;
let disconnect:(()=>void)|undefined;
function subscribe(src:string,refresh:()=>void){
 if(!totalListeners){window.addEventListener('studio:favorites-changed',onWindowFavoritesChanged);disconnect=window.naiDesktop.onFavoritesChanged?.(invalidateAll);}
 let group=listeners.get(src);
 if(!group){group=new Set();listeners.set(src,group);}
 group.add(refresh);totalListeners++;
 return()=>{
  const current=listeners.get(src);
  if(current?.delete(refresh)){
   totalListeners--;
   if(!current.size){listeners.delete(src);reads.delete(src);untrackSrc(src);}
  }
  if(!totalListeners){window.removeEventListener('studio:favorites-changed',onWindowFavoritesChanged);disconnect?.();disconnect=undefined;reads.clear();favoriteIdBySrc.clear();favoriteSrcsById.clear();}
 };
}

export function __favoriteButtonCacheSizeForTests(){return reads.size;}
export function __resetFavoriteButtonCacheForTests(){reads.clear();favoriteIdBySrc.clear();favoriteSrcsById.clear();}

/** Toggling a bookmark never removes the original or archived image bytes. */
export function ImageFavoriteButton({src,compact=false,menuItem=false}:{src:string;compact?:boolean;menuItem?:boolean}) {
 const [item,setItem]=useState<ImageFavorite|null>(null),[busy,setBusy]=useState(false),[checking,setChecking]=useState(true),[error,setError]=useState('');
 const revision=useRef(0),pending=useRef(false);
 const language=useAppStore(s=>s.settings?.language),zh=String(language??'zh-CN').startsWith('zh');
 useEffect(()=>{
  const token=++revision.current;let read=0;setItem(null);setBusy(false);pending.current=false;setError('');
  const refresh=()=>{const current=++read;setChecking(true);void status(src).then(result=>{if(token===revision.current&&current===read)setItem(result);}).catch(e=>{if(token===revision.current&&current===read)setError(String(e));}).finally(()=>{if(token===revision.current&&current===read)setChecking(false);});};
  const unsubscribe=subscribe(src,refresh);refresh();return()=>{revision.current++;unsubscribe();};
 },[src]);
 const saved=!!item,label=busy?(zh?'处理中…':'Updating…'):saved?(zh?'取消收藏':'Remove from favorites'):(zh?'收藏图片':'Save to favorites');
 async function toggle(){
  if(pending.current||mutations.has(src)||checking)return;
  pending.current=true;mutations.add(src);setBusy(true);setError('');const token=revision.current;
  try{
   // Recheck at click time so another view's last mutation cannot turn removal into addition.
   const current=await window.naiDesktop.favoritesStatus(src);
   const next=current?(await window.naiDesktop.favoritesRemove(current.id),null):(await window.naiDesktop.favoritesAdd(src)).item;
   if(token===revision.current)setItem(next);
   window.dispatchEvent(new CustomEvent('studio:favorites-changed',{detail:{src,item:next,favoriteId:current?.id??next?.id}}));
  }catch(e){const message=e instanceof Error?e.message:String(e);if(token===revision.current)setError(message);useAppStore.getState().setToast(message);window.dispatchEvent(new CustomEvent('studio:favorites-changed',{detail:{src}}));}
  finally{mutations.delete(src);if(token===revision.current){pending.current=false;setBusy(false);}}
 }
 return <button type="button" className={`image-favorite-action${compact?' is-compact':''}`} role={menuItem?"menuitemcheckbox":undefined} aria-checked={menuItem?saved:undefined} aria-label={label} title={error||label} aria-pressed={menuItem?undefined:saved} disabled={!src||checking||busy} aria-busy={busy||checking} onClick={e=>{e.stopPropagation();void toggle();}}><Icon name={saved?'check':'star'}/>{!compact&&label}</button>;
}
