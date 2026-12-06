import {supportsNAIPreciseReference} from './types';
import {useEffect,useRef,useState} from 'react';
import {useAppStore} from './store';
import {sections,captureSections,listCards,writeCard,readCard,buildDefaultInitialCardData,DEFAULT_QUICK_CARD_ID,type CardLabel,type Section} from './quick-cards';
import './quick-cards.css';
const copy={
 'zh-CN':['快捷预设','画师串','角色提示词','精准参考','正面提示词','负面提示词','画面设置','新建卡片','卡片名称','保存当前选中项','取消','删除','只填入勾选项，不会开始生成。','已应用','返回历史','所选模型或档位不支持这些角色／参考图。','软件初始配置','默认'],
 'zh-TW':['快捷預設','畫師串','角色提示詞','精準參考','正面提示詞','負面提示詞','畫面設定','新增卡片','卡片名稱','儲存勾選項目','取消','刪除','只套用勾選項目，不會開始生成。','已套用','返回歷史','目前模型或檔位不支援這些角色／參考圖。','軟體初始設定','預設'],
 'en-US':['Quick presets','Artist style','Characters','Precise refs','Positive prompt','Negative prompt','Canvas settings','New card','Card name','Save selected fields','Cancel','Delete','Only selected fields change. No image is generated.','Applied','Back to history','Model or effort is incompatible with these references or characters.','Default initial settings','Default'],
 'ja-JP':['クイックプリセット','画風','キャラクター','精密参照','正のプロンプト','負のプロンプト','画像設定','カードを追加','カード名','選択項目を保存','キャンセル','削除','選択項目のみ適用し、生成は開始しません。','適用しました','履歴に戻る','モデルまたは生成モードが対応していません。','初期設定に戻す','初期値'],
 'ko-KR':['빠른 프리셋','작가 스타일','캐릭터','정밀 참조','긍정 프롬프트','부정 프롬프트','화면 설정','카드 추가','카드 이름','선택 항목 저장','취소','삭제','선택한 항목만 적용하며 생성하지 않습니다.','적용됨','기록으로 돌아가기','현재 모델 또는 모드가 지원하지 않습니다.','소프트웨어 초기 설정','기본']
};
export const quickCopy=(lang?:string)=>copy[lang as keyof typeof copy]??copy['en-US'];
export function QuickCards({language,back}:{language?:string;back:()=>void}){
 const t=quickCopy(language),[cards,setCards]=useState<CardLabel[]>([]),[edit,setEdit]=useState(false),[name,setName]=useState(''),[picked,setPicked]=useState<Section[]>(['style']),[busy,setBusy]=useState(false),[del,setDel]=useState(''),[error,setError]=useState('');
 const generating=useAppStore(s=>s.isGenerating);
 const openai=useAppStore(s=>s.activeTab==='inpaint'&&s.settings?.inpaintEngine==='openai');
 const allowPrecise=useAppStore(s=>supportsNAIPreciseReference(s.activeTab==='inpaint'?s.inpaintModel:s.params.model,s.params.effort));
 const allowed=sections.filter(k=>openai?k==='positive':k!=='precise'||allowPrecise);
 const selected=picked.filter(k=>allowed.includes(k));const epoch=useRef(0);
 useEffect(()=>{let live=true;const refresh=()=>{const n=++epoch.current;listCards().then(x=>{if(live&&n===epoch.current)setCards(x)},e=>{if(live)setError(String(e))})};refresh();window.addEventListener('langbai:workspace-imported',refresh);return ()=>{live=false;epoch.current++;window.removeEventListener('langbai:workspace-imported',refresh)}},[]);
 async function act(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(e){setError(String(e))}finally{setBusy(false)}}
 return <aside className="history-panel quick-cards"><header><strong>{t[0]}</strong><button type="button" className="btn secondary compact" onClick={back}>{t[14]}</button></header><small className="quick-cards-hint">{t[12]}</small>
 <button type="button" className="btn secondary quick-cards-new-btn" disabled={busy||edit} onClick={()=>{setPicked([openai?'positive':'style']);setEdit(true)}}>＋ {t[7]}</button>
 {edit&&<fieldset><legend>{t[7]}</legend><input autoFocus maxLength={64} aria-label={t[8]} placeholder={t[8]} value={name} onChange={e=>setName(e.target.value)}/>
 <div className="quick-cards-checks">{allowed.map(s=><label key={s}><input type="checkbox" checked={picked.includes(s)} onChange={e=>setPicked(e.target.checked?[...picked,s]:picked.filter(x=>x!==s))}/><span>{t[sections.indexOf(s)+1]}</span></label>)}</div>
 <div className="quick-cards-form-actions"><button type="button" className="btn primary compact" disabled={busy||!name.trim()||!selected.length} onClick={()=>void act(async()=>{const c={id:crypto.randomUUID(),name:name.trim(),sections:[...selected]};await writeCard(c,captureSections(useAppStore.getState(),selected));setCards(current=>[...current.filter(x=>x.id!==c.id),c]);setName('');setEdit(false)})}>{t[9]}</button><button type="button" className="btn secondary compact" onClick={()=>setEdit(false)}>{t[10]}</button></div></fieldset>}
 {error&&<small className="quick-cards-error" role="alert">{error}</small>}
 <article key={DEFAULT_QUICK_CARD_ID} className="quick-card-builtin">
  <button
   type="button"
   className="quick-card-apply"
   disabled={busy||generating}
   onClick={()=>void act(async()=>{
    const s=useAppStore.getState();
    const data=buildDefaultInitialCardData(openai);
    if(!s.applyQuickCard(data))throw Error(t[15]);
    s.setToast(t[13]+': '+t[16]);
   })}
  >
   <span className="quick-card-title-row"><strong>{t[16]}</strong><em className="quick-card-default-badge">{t[17]}</em></span>
   <small>{(openai?['positive'] as const:sections).map(x=>t[1+sections.indexOf(x)]).join(' · ')}</small>
  </button>
 </article>
 {cards.map(c=><article key={c.id}><button type="button" className="quick-card-apply" disabled={busy||generating} onClick={()=>void act(async()=>{const n=epoch.current,old=useAppStore.getState();const data=await readCard(c.id);if(n!==epoch.current||old.activeTab!==useAppStore.getState().activeTab||old.settings?.inpaintEngine!==useAppStore.getState().settings?.inpaintEngine)return;if(!data)throw Error(t[8]);const s=useAppStore.getState();if(!s.applyQuickCard(data))throw Error(t[15]);s.setToast(t[13]+': '+c.name)})}><strong>{c.name}</strong><small>{c.sections.map(x=>t[1+sections.indexOf(x)]).join(' · ')}</small></button>
 {del===c.id?<div className="quick-card-confirm"><button type="button" className="btn danger compact" disabled={busy} onClick={()=>void act(async()=>{await writeCard(c);setCards(current=>current.filter(x=>x.id!==c.id));setDel('')})}>{t[11]}?</button><button type="button" className="btn secondary compact" onClick={()=>setDel('')}>{t[10]}</button></div>:<button type="button" className="quick-card-delete" aria-label={t[11]+' '+c.name} onClick={()=>setDel(c.id)}>×</button>}</article>)}</aside>
}
