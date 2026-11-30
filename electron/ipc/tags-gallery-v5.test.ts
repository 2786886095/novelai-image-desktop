import {expect,it,vi} from 'vitest';
vi.mock('./gallery-network',()=>({galleryGet:vi.fn(async()=>{throw Error('fixture HTTP 403')}),optionalGalleryValue:vi.fn()}));
vi.mock('./store',()=>({getSettings:vi.fn(),setSetting:vi.fn()}));
vi.mock('electron',()=>({dialog:{}}));
import {searchOnlineGallery,getOnlineGalleryDetail} from './online-gallery';
import {galleryGet} from './gallery-network';
const source='tags-gallery';
it('browses all V5 artists without network',async()=>{
  const ids=new Set<string>();
  for(let page=1;page<=70;page++){
    const p=await searchOnlineGallery({source,page,pageSize:60});
    expect(p.total).toBe(4183);expect(p.hasMore).toBe(page<70);
    if(page===1)expect(p.items[0].title).toBe('bee (deadflow)');
    for(const item of p.items)ids.add(item.id);
  }
  expect(ids.size).toBe(4183);expect(galleryGet).not.toHaveBeenCalled();
});
it('keeps distinct ranks, searchable tags and genuine V5 samples',async()=>{
  for(const [sort,first] of [['count','ebifurya'],['score','bartolomeobari']]){
    expect((await searchOnlineGallery({source,sort})).items[0].title).toBe(first);
  }
  const p=await searchOnlineGallery({source,query:'bee_(deadflow)'});
  expect(p.items[0].id).toBe('v5_artist/bee_(deadflow)');
  for(const [slug,images] of [['freng',1],['twistedscarlett60',0]] as const){
    const d=await getOnlineGalleryDetail({source,id:'v5_artist/'+slug});
    expect(d.prompt).toBe(slug);expect(d.media.length).toBe(images);
  }
  await expect(getOnlineGalleryDetail({source,id:'v5_artist/unknown/..'})).rejects.toThrow();
  expect(galleryGet).not.toHaveBeenCalled();
  await expect(searchOnlineGallery({source,categoryPath:['artist']})).rejects.toThrow('fixture HTTP 403');
});
