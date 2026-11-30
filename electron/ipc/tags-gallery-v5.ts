import snapshot from '../../mobile/assets/tags/tags-gallery-v5-artists.json';
import {tagsGalleryItem,TAGS_GALLERY_ORIGIN} from '../../src/tags-gallery';
import type {OnlineGalleryDetail, OnlineGalleryPage} from '../../src/online-gallery';

const norm = (s:string) => s.replaceAll('_',' ').trim().toLowerCase();
const rows = snapshot.rows;
const byId = new Map(rows.map(r => ['v5_artist/'+r[0], r]));
const score = rows.map((_,i)=>i);
const names = [...score].sort((a,b)=>norm(rows[a][1]) < norm(rows[b][1]) ? -1 : norm(rows[a][1]) > norm(rows[b][1]) ? 1 : a-b);
function item([slug,title,display,thumb]:string[]) {
  const id = 'v5_artist/'+slug;
  const url = display ? TAGS_GALLERY_ORIGIN+display : '';
  const cover = {id,previewUrl:thumb ? TAGS_GALLERY_ORIGIN+thumb : url,displayUrl:url,downloadUrl:url,width:0,height:0,extension:'webp'};
  return {...tagsGalleryItem('artist/'+slug,title,cover),id};
}
export function searchV5Artists(page:number,pageSize:number,query:string,sort='favs'):OnlineGalleryPage {
  const order = sort==='name' ? names : sort==='count' ? snapshot.order.count : sort==='score' ? score : snapshot.order.favs;
  const q=norm(query);
  const hits=q ? order.filter(i=>norm(rows[i][1]).includes(q)) : order;
  const offset=(page-1)*pageSize;
  return {source:'tags-gallery',page,pageSize,total:hits.length,hasMore:offset+pageSize<hits.length,items:hits.slice(offset,offset+pageSize).map(i=>item(rows[i]))};
}
export function detailV5Artist(id:string):OnlineGalleryDetail {
  const row=byId.get(id); if(!row)throw Error('TAGS_GALLERY_INVALID_ID');
  const artist=item(row);
  return {item:artist,media:artist.mediaCount?[artist.cover]:[],prompt:artist.prompt,negativePrompt:'',note:'',categoryPath:['v5_artist'],metadata:{model:'NAI Diffusion V5',sourceUrl:artist.sourceUrl,capturedAt:snapshot.capturedAt}};
}
