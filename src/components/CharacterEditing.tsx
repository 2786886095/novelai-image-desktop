import {memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode} from 'react';
import type {CharCaption, CharacterCardColumns} from '../types';

export const CHARACTER_CARD_COLUMNS_STORAGE_KEY = 'langbai.characterCardColumns';

export function normalizeCharacterCardColumns(value: unknown, fallback: CharacterCardColumns = 2): CharacterCardColumns {
 if (value === 1 || value === '1') return 1;
 if (value === 2 || value === '2') return 2;
 return fallback;
}

export function loadCharacterCardColumns(settingsValue?: unknown): CharacterCardColumns {
 if (settingsValue === 1 || settingsValue === 2) return settingsValue;
 try {
  if (typeof localStorage !== 'undefined') {
   const stored = localStorage.getItem(CHARACTER_CARD_COLUMNS_STORAGE_KEY);
   if (stored === '1') return 1;
   if (stored === '2') return 2;
  }
 } catch {
  // Ignore unavailable storage
 }
 return 2;
}

export function saveCharacterCardColumns(columns: CharacterCardColumns): CharacterCardColumns {
 const normalized = normalizeCharacterCardColumns(columns, 2);
 try {
  if (typeof localStorage !== 'undefined') {
   localStorage.setItem(CHARACTER_CARD_COLUMNS_STORAGE_KEY, String(normalized));
  }
 } catch {
  // Ignore unavailable storage
 }
 return normalized;
}

export function characterLayoutLabels(language: unknown) {
 const labels: Record<string, [string, string, string]> = {
  'zh-CN': ['角色卡片布局', '单列', '双列'],
  'zh-TW': ['角色卡片版面', '單欄', '雙欄'],
  'en-US': ['Character card layout', '1 col', '2 cols'],
  'ja-JP': ['キャラクターカード配置', '1列', '2列'],
  'ko-KR': ['캐릭터 카드 배치', '1열', '2열'],
 };
 const [group, single, double] = labels[String(language)] ?? labels['en-US'];
 return { group, single, double };
}

export function characterEnabledLabels(language: unknown) {
 const labels: Record<string, string[]> = {
  'zh-CN':['启用此角色','已启用','已暂停：内容保留，不参与生成'],
  'zh-TW':['啟用此角色','已啟用','已暫停：內容保留，不參與生成'],
  'en-US':['Enable this character','Enabled','Paused: content retained, excluded from generation'],
  'ja-JP':['このキャラクターを有効にする','有効','一時停止：内容を保持し、生成から除外'],
  'ko-KR':['이 캐릭터 활성화','활성화됨','일시 중지: 내용을 유지하고 생성에서 제외'],
 };
 const [label,on,off]=labels[String(language)]??labels['en-US'];
 return {label,on,off};
}

export function CharacterEnabledToggle({enabled, label, onLabel, offLabel, onChange}:{enabled:boolean;label:string;onLabel:string;offLabel:string;onChange:(enabled:boolean)=>void}) {
 return <button type="button" className="char-enabled-toggle" role="switch" aria-checked={enabled} aria-label={label} title={enabled?onLabel:offLabel} onClick={()=>onChange(!enabled)}><span className="char-enabled-track" aria-hidden="true"><span /></span><span>{enabled?onLabel:offLabel.split(':')[0].split('：')[0]}</span></button>;
}

export const characterEditLabels = (language: unknown) => {
 const strings: Record<string,string[]> = {
 'zh-CN':['拖动排序','同步位置','保留位置','角色顺序已更改','全部角色','选择要保存的角色'],
 'zh-TW':['拖曳排序','同步位置','保留位置','角色順序已變更','全部角色','選擇要儲存的角色'],
 'en-US':['Drag to reorder','Sync positions','Keep positions','Character order changed','All characters','Characters to save'],
 'ja-JP':['ドラッグして並べ替え','位置を同期','位置を保持','順序を変更しました','すべてのキャラクター','保存するキャラクター'],
 'ko-KR':['드래그하여 정렬','위치 동기화','위치 유지','캐릭터 순서 변경됨','모든 캐릭터','저장할 캐릭터'],
 };
 const [drag,sync,keep,changed,all,select] = strings[String(language)] ?? strings['en-US'];
 return {drag,sync,keep,changed,all,select};
};

export function reorderCharacters(items: CharCaption[], from: number, to: number) {
 if(from<0||to<0||from>=items.length||to>=items.length||from===to)return items;
 const next=[...items];next.splice(to,0,next.splice(from,1)[0]);return next;
}
export function syncCharacterSlots(items: CharCaption[], slots: CharCaption[]) {
 if(items.length!==slots.length || items.some(c=>!slots.some(s=>s.id===c.id))) return items;
 return items.map((c,i)=>({...c,x:slots[i].x,y:slots[i].y,useCoords:slots[i].useCoords}));
}

export function AnimatedCollapse({open,children,id,className='',lazy=false}:{open:boolean;children:ReactNode;id?:string;className?:string;lazy?:boolean}) {
 const [visited,setVisited]=useState(open);
 useEffect(()=>{if(open)setVisited(true);},[open]);
 return <div id={id} className={`animated-collapse ${open?'is-open':''} ${className}`} inert={!open} aria-hidden={!open}><div>{!lazy||open||visited?children:null}</div></div>;
}

/** Use the compact slots, not hit-tested rows (which move during the drag). */
export function characterDropIndex(centers: number[], y: number) {
 if (!centers.length || !Number.isFinite(y)) return -1;
 return centers.reduce((best, center, index) => Math.abs(center-y)<Math.abs(centers[best]-y)?index:best, 0);
}

type CharacterDrag = {
  id: string; pointerId: number; handle: HTMLButtonElement; list: HTMLElement; scroller: HTMLElement;
  x: number; y: number; startX: number; startY: number; offsetX: number; offsetY: number;
  scrollTop: number; minHeight: string; paddingTop: string; anchor: string; ghost?: HTMLElement; frame?: number;
  rows: HTMLElement[]; tops: number[]; heights: number[]; transforms: string[];
  from: number; to: number; moved: boolean; lastTime: number;
};

function characterScroller(list: HTMLElement) {
  // In the dock the entire modal scrolls. Its inner .char-body may still have
  // overflow:auto but has no height limit, so testing overflow alone is wrong.
  const dock = list.closest<HTMLElement>('.workbench-dock');
  if (dock) return dock;
  let parent = list.parentElement;
  while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
  return parent ?? list;
}

function handleCenter(handle: HTMLElement) {
  const rect = handle.getBoundingClientRect();
  return rect.top + rect.height / 2;
}

/** Anchor the grabbed header in the *new*, single-column coordinate system. */
function alignCharacterDrag(d: CharacterDrag, row: HTMLElement) {
  const { list, scroller } = d;
  const rect = row.getBoundingClientRect();
  // The preview is now full width. In particular, a right-column grab must
  // keep its offset from the new left edge, not the old half-width card.
  d.offsetX = d.startX - rect.left;
  d.offsetY += handleCenter(d.handle) - rect.top;
  const wanted = scroller.scrollTop + rect.top + d.offsetY - d.startY;
  const extra = Math.max(0, wanted - (scroller.scrollHeight - scroller.clientHeight));
  // When a tall expanded editor folds, negative scroll is impossible. Reserve
  // just the missing space at the top; don't leave entire editors' worth of
  // empty scrollable area at the end of the compact list.
  if (wanted < 0) list.style.paddingTop = `${-wanted}px`;
  list.style.minHeight = `${list.getBoundingClientRect().height + extra}px`;
  scroller.scrollTop = Math.max(0, wanted);
}

export function useCharacterReorder(items: CharCaption[], commit: (items: CharCaption[]) => void) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [slots, setSlots] = useState<CharCaption[] | null>(null);
  const active = useRef<CharacterDrag | null>(null);
  const restore = useRef<{ drag: CharacterDrag; dropped: boolean } | null>(null);
  const current = useRef({ items, commit });
  current.current = { items, commit };
  const move = (id: string, target: string) => {
    const { items, commit } = current.current;
    const next = reorderCharacters(items, items.findIndex(c => c.id === id), items.findIndex(c => c.id === target));
    if (next === items) return false;
    setSlots(previous => previous ?? items.map(c => ({ ...c })));
    commit(next);
    return true;
  };
  const cleanup = () => {
    const d = active.current;
    active.current = null;
    if (!d) return;
    if (d.frame !== undefined) cancelAnimationFrame(d.frame);
    d.ghost?.remove();
    d.rows.forEach((row, i) => {
      row.style.transform = d.transforms[i] ?? '';
    });
    d.list.style.minHeight = d.minHeight;
    d.list.style.paddingTop = d.paddingTop;
    d.scroller.style.overflowAnchor = d.anchor;
    if (d.handle.hasPointerCapture(d.pointerId)) d.handle.releasePointerCapture(d.pointerId);
  };
  const finish = (dropped = false) => {
    const drag = active.current;
    if (drag?.moved) restore.current = { drag, dropped };
    cleanup();
    setDragId(null);
    setOverId(null);
  };
  useLayoutEffect(() => () => cleanup(), []);
  useEffect(() => {
    const cancel = () => { if (active.current) finish(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && active.current) { e.preventDefault(); e.stopPropagation(); cancel(); }
    };
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('blur', cancel); window.removeEventListener('keydown', key, true); };
  }, []);

  const paint = (d: CharacterDrag) => {
    const rect = d.list.getBoundingClientRect();
    if (d.ghost) {
      d.ghost.style.left = `${d.x - d.offsetX}px`;
      d.ghost.style.top = `${d.y - d.offsetY}px`;
    }
    const clip = d.scroller.getBoundingClientRect();
    const inside = d.x >= rect.left - 40 && d.x <= rect.right + 40 &&
      d.y >= Math.max(0, clip.top) - 24 && d.y <= Math.min(window.innerHeight, clip.bottom) + 24;
    const center = d.y - d.offsetY + d.heights[d.from] / 2;
    const to = inside ? characterDropIndex(d.tops.map((top, i) => rect.top + top + d.heights[i] / 2), center) : -1;
    if (to === d.to) return;
    d.to = to;
    setOverId(to < 0 ? null : d.rows[to].dataset.characterId ?? null);
    const order = d.rows.map((_, i) => i);
    order.splice(to < 0 ? d.from : to, 0, order.splice(d.from, 1)[0]);
    const gap = d.tops.length > 1 ? d.tops[1] - d.tops[0] - d.heights[0] : 0;
    let top = d.tops[0];
    for (const index of order) {
      d.rows[index].style.transform = `translateY(${top - d.tops[index]}px)`;
      top += d.heights[index] + gap;
    }
  };
  useLayoutEffect(() => {
    if (!dragId) {
      const pending = restore.current;
      restore.current = null;
      if (!pending) return;
      // Restore after React has put the grid and expanded editors back.
      const { drag: d, dropped } = pending;
      d.scroller.scrollTop = d.scrollTop;
      if (dropped && d.handle.isConnected) d.scroller.scrollTop += handleCenter(d.handle) - d.y;
      return;
    }
    const d = active.current;
    if (!d) return;
    d.rows = [...d.list.querySelectorAll<HTMLElement>(':scope > [data-character-id]')];
    d.from = d.rows.findIndex(row => row.dataset.characterId === d.id);
    const row = d.rows[d.from], head = row?.querySelector('.char-row-head');
    if (!head) { finish(); return; }
    alignCharacterDrag(d, row);
    const rect = d.list.getBoundingClientRect();
    const bounds = d.rows.map(item => item.getBoundingClientRect());
    d.tops = bounds.map(box => box.top - rect.top);
    d.heights = bounds.map(box => box.height);
    d.transforms = d.rows.map(item => item.style.transform);
    // Clone only the compact header, never editors or duplicate IDs.
    const ghost = document.createElement('div');
    ghost.className = 'char-row collapsed char-drag-preview';
    ghost.classList.toggle('is-paused', row.classList.contains('is-paused'));
    ghost.append(head.cloneNode(true));
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    ghost.style.width = `${bounds[d.from].width}px`;
    ghost.style.height = `${d.heights[d.from]}px`;
    d.ghost = ghost;
    document.body.append(ghost);
    d.to = -2;
    paint(d);
    const tick = (time: number) => {
      if (active.current !== d) return;
      const elapsed = Math.min(32, time - d.lastTime || 16);
      d.lastTime = time;
      const bounds = d.scroller.getBoundingClientRect();
      if (d.x >= bounds.left && d.x <= bounds.right) {
        const top = Math.max(0, bounds.top), bottom = Math.min(window.innerHeight, bounds.bottom);
        const speed = d.y < top + 40 ? -Math.min(1, (top + 40 - d.y) / 40)
          : d.y > bottom - 40 ? Math.min(1, (d.y - bottom + 40) / 40) : 0;
        if (speed) d.scroller.scrollTop += speed * elapsed * .65;
      }
      paint(d);
      d.frame = requestAnimationFrame(tick);
    };
    d.frame = requestAnimationFrame(tick);
  }, [dragId]);

  const cancelPointer = (e: PointerEvent<HTMLButtonElement>) => {
    if (active.current?.pointerId === e.pointerId) finish();
  };
  const handle = (id: string) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || items.length < 2 || active.current) return;
      const list = e.currentTarget.closest<HTMLElement>('[data-character-list]');
      if (!list) return;
      e.preventDefault();
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      const scroller = characterScroller(list);
      active.current = {
        id, pointerId: e.pointerId, handle: e.currentTarget, list, scroller,
        x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY,
        offsetX: 0, offsetY: e.clientY - handleCenter(e.currentTarget),
        scrollTop: scroller.scrollTop, minHeight: list.style.minHeight,
        paddingTop: list.style.paddingTop, anchor: scroller.style.overflowAnchor,
        rows: [], tops: [], heights: [], transforms: [], from: 0, to: -1, moved: false, lastTime: 0,
      };
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      const d = active.current;
      if (!d || e.pointerId !== d.pointerId) return;
      d.x = e.clientX;
      d.y = e.clientY;
      // Clicking the grip must not reflow the entire dock.
      if (!d.moved && Math.hypot(d.x - d.startX, d.y - d.startY) > 5) {
        d.moved = true;
        d.scroller.style.overflowAnchor = 'none';
        const height = Math.min(d.list.getBoundingClientRect().height, d.scroller.clientHeight);
        d.list.style.minHeight = `${height}px`;
        setDragId(id);
        setOverId(id);
      }
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      const d = active.current;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.ghost) { finish(); return; }
      d.x = e.clientX;
      d.y = e.clientY;
      paint(d);
      const target = d.rows[d.to]?.dataset.characterId;
      finish(Boolean(target && move(d.id, target)));
    },
    onPointerCancel: cancelPointer,
    onLostPointerCapture: cancelPointer,
    onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === 'Escape') { finish(); return; }
      if (active.current || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const index = items.findIndex(c => c.id === id) + (e.key === 'ArrowUp' ? -1 : 1);
      if (items[index]) move(id, items[index].id);
    },
  });
  return { dragId, overId, handle, slots, keep: () => setSlots(null), sync: () => {
    if (slots) commit(syncCharacterSlots(items, slots));
    setSlots(null);
  } };
}

/** Match the img2img input resize. Only the source layer is dimmed. */
export function CharacterPositionBackdrop({src}:{src?:string}) {
 return src ? <img key={src} src={src} alt="" aria-hidden="true" draggable={false}
   style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'fill', opacity:0.55, pointerEvents:'none'}}
   onError={e=>{e.currentTarget.hidden=true;}}/> : null;
}

export const CharacterPositionMarker=memo(function CharacterPositionMarker({caption,index,label,onCommit}:{caption:CharCaption;index:number;label:string;onCommit:(id:string,patch:Partial<CharCaption>)=>void}) {
 const drag=useRef<{rect:DOMRect;dx:number;dy:number;x:number;y:number}|null>(null);
 const reset=(button:HTMLButtonElement)=>{button.style.left=`${caption.x*100}%`;button.style.top=`${caption.y*100}%`;drag.current=null;};
 const update=(e:PointerEvent<HTMLButtonElement>)=>{
  const d=drag.current;if(!d)return;
  d.x=Math.min(1,Math.max(0,(e.clientX-d.rect.left-d.dx)/d.rect.width));
  d.y=Math.min(1,Math.max(0,(e.clientY-d.rect.top-d.dy)/d.rect.height));
  e.currentTarget.style.left=`${d.x*100}%`;e.currentTarget.style.top=`${d.y*100}%`;
 };
 return <button type="button" className="char-position-marker" style={{left:`${caption.x*100}%`,top:`${caption.y*100}%`}} aria-label={label}
  onPointerDown={e=>{
   if(e.button!==0)return;const rect=e.currentTarget.parentElement!.getBoundingClientRect();if(!rect.width||!rect.height)return;
   e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
   drag.current={rect,dx:e.clientX-rect.left-caption.x*rect.width,dy:e.clientY-rect.top-caption.y*rect.height,x:caption.x,y:caption.y};
  }}
  onPointerMove={update}
  onPointerUp={e=>{update(e);const d=drag.current;if(!d)return;drag.current=null;onCommit(caption.id,{x:d.x,y:d.y,useCoords:true});e.currentTarget.releasePointerCapture(e.pointerId);}}
  onPointerCancel={e=>reset(e.currentTarget)} onLostPointerCapture={e=>{if(drag.current)reset(e.currentTarget);}}
  onKeyDown={e=>{
   if(e.key==='Escape'){reset(e.currentTarget);return;}
   const step=e.shiftKey?.05:.01;let {x,y}=caption;
   if(e.key==='ArrowLeft')x-=step;else if(e.key==='ArrowRight')x+=step;else if(e.key==='ArrowUp')y-=step;else if(e.key==='ArrowDown')y+=step;else return;
   e.preventDefault();onCommit(caption.id,{x:Math.min(1,Math.max(0,x)),y:Math.min(1,Math.max(0,y)),useCoords:true});
  }}>{index+1}</button>;
});
