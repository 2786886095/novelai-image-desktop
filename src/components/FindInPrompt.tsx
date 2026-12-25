import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Icon} from './icons';

const labels:Record<string,string[]> = {
 'zh-CN':['在当前提示词中查找','上一处','下一处','返回编辑','没有匹配项'],
 'zh-TW':['在目前提示詞中尋找','上一處','下一處','返回編輯','沒有符合項目'],
 'en-US':['Find in current prompt','Previous match','Next match','Return to editor','No matches'],
 'ja-JP':['現在のプロンプト内を検索','前の一致','次の一致','編集に戻る','一致なし'],
 'ko-KR':['현재 프롬프트에서 찾기','이전 일치','다음 일치','편집으로 돌아가기','일치 없음'],
};
const shortFind:Record<string,string>={'zh-CN':'查找','zh-TW':'尋找','en-US':'Find','ja-JP':'検索','ko-KR':'찾기'};
export function promptMatches(value:string,q:string){
 if(!q||q.length>value.length)return [];
 const literal=q.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&');
 return Array.from(value.matchAll(new RegExp(literal,'giu')),m=>[m.index!,m.index!+m[0].length] as const);
}
type FindProps={value:string;language:string;seed:string;editor:React.RefObject<HTMLTextAreaElement|null>;onClose:()=>void};
export function FindInPrompt({value,language,seed,onClose,editor}:FindProps){
 const t=labels[language]??labels['en-US'];
 const [q,setQ]=useState(seed);
 const matches=useMemo(()=>promptMatches(value,q),[value,q]);
 const [cursor,setCursor]=useState(()=>Math.max(0,matches.findIndex(([a,b])=>a===editor.current?.selectionStart&&b===editor.current?.selectionEnd)));
 const i=Math.min(cursor,Math.max(0,matches.length-1)),range=matches[i];
 const box=useRef<HTMLDivElement>(null),mark=useRef<HTMLElement>(null);
 const reveal=useRef(true);
 // The real textarea owns the caret, IME, undo and scroll. The mirror only paints ink.
 useLayoutEffect(()=>{
   const ta=editor.current, layer=box.current;
   if(!ta||!layer)return;
   const scroll=()=>{layer.scrollTop=ta.scrollTop;layer.scrollLeft=ta.scrollLeft;};
   const layout=()=>{
     const cs=getComputedStyle(ta);
     for(const prop of ['font-family','font-size','font-weight','font-style','line-height','letter-spacing','word-spacing','text-indent','text-transform','tab-size','direction','text-align','white-space','overflow-wrap','word-break','padding-top','padding-right','padding-bottom','padding-left'])
       layer.style.setProperty(prop,cs.getPropertyValue(prop));
     Object.assign(layer.style,{top:ta.offsetTop+ta.clientTop+'px',left:ta.offsetLeft+ta.clientLeft+'px',width:ta.clientWidth+'px',height:ta.clientHeight+'px'});
     scroll();
   };
   layout();const ro=new ResizeObserver(layout);ro.observe(ta);
   ta.addEventListener('scroll',scroll);return ()=>{ro.disconnect();ta.removeEventListener('scroll',scroll);};
 },[editor]);
 useLayoutEffect(()=>{
   if(!reveal.current)return;
   reveal.current=false;
   const ta=editor.current,layer=box.current,hit=mark.current;
   if(!ta||!layer||!range||!hit)return;
   ta.setSelectionRange(...range);
   const a=layer.getBoundingClientRect(),b=hit.getBoundingClientRect();
   if(b.top<a.top||b.bottom>a.bottom)ta.scrollTop+=b.top-a.top-a.height/3;
   layer.scrollTop=ta.scrollTop;
 });
 function move(d:number){if(matches.length){reveal.current=true;setCursor((i+d+matches.length)%matches.length);}}
 return <div className="prompt-finder" onKeyDown={e=>{
   if(e.nativeEvent.isComposing)return;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();}
 }}>
 <div className="prompt-find-bar" role="search" aria-label={t[0]}>
 <div className="prompt-find-field"><Icon name="search"/>
 <input autoFocus aria-label={t[0]} placeholder={t[0]} value={q} onFocus={e=>e.target.select()} onChange={e=>{reveal.current=true;setQ(e.target.value);setCursor(0);}} onKeyDown={e=>{if(!e.nativeEvent.isComposing&&e.key==='Enter'){e.preventDefault();e.stopPropagation();move(e.shiftKey?-1:1);}}}/>
 </div>
 <div className="prompt-find-actions"><small role="status" aria-atomic="true">{q?(range?(i+1)+'/'+matches.length:t[4]):''}</small>
 {[-1,1].map((d,k)=><button type="button" key={d} title={t[k+1]} aria-label={t[k+1]} disabled={matches.length<2} onClick={()=>move(d)}><Icon name="chevronDown" className={k?undefined:"prompt-find-previous"}/></button>)}
 <button type="button" aria-label={t[3]} title={t[3]} onClick={()=>onClose()}><Icon name="close"/></button></div></div>
 <div ref={box} aria-hidden="true" className="prompt-find-preview">{range?<>{value.slice(0,range[0])}<mark ref={mark}>{value.slice(...range)}</mark>{value.slice(range[1])}</>:value}{'\u200b'}</div></div>;
}
export function PromptFindButton({
 language,
 onClick,
 className,
 active = false,
 testId,
}:{
 language:string;
 onClick:()=>void;
 className?:string;
 active?:boolean;
 testId?:string;
}){
 const label=(labels[language]??labels['en-US'])[0];
 return <button
  type="button"
  className={className??"compact-icon-button prompt-find-toggle"}
  data-testid={testId}
  aria-pressed={active||undefined}
  title={label}
  aria-label={label}
  onClick={onClick}
 ><Icon name="search"/><span>{shortFind[language]??shortFind["en-US"]}</span></button>;
}
