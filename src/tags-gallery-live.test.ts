import {expect,it} from 'vitest';
import {parseTagsGalleryPage,parseTagsGalleryDetail,tagsGalleryUrl} from './tags-gallery';
it('opens a V5 character by its native category and real sample model',()=>{
 const html='<main>hits=<b>1</b><a href="/en/character/miku" aria-label="Open detail: miku"><img src="/images/v45_character_miku.webp"></a></main>';
 const p=parseTagsGalleryPage(html,'v5:character');
 expect(p.items[0].id).toBe('v5:character/miku');
 expect(p.items[0].tags.characters).toEqual(['miku']);
 expect(tagsGalleryUrl('v5:character',1,'miku','favs')).toBe('https://tags.gallery/en/v5/character?q=miku');
 const detail=parseTagsGalleryDetail('<img src="/brand/a.svg"><img src="/images/v45_character_miku.webp"><img src="/images/v5_character_miku.webp"><button aria-label="COPY TAG — Copy tag: miku"></button><button aria-label="COPY — Copy tag: miku, solo"></button><button aria-label="Copy tag: related"></button><img src="/images/related.webp" alt="another character">','v5:character/miku');
 expect(detail.media.map(i=>i.displayUrl.split('/').pop())).toEqual(['v5_character_miku.webp','v45_character_miku.webp']);
 expect(detail.prompt).toBe('miku, solo');expect(detail.item.prompt).toBe('miku');
});
