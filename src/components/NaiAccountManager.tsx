import {normalizeNovelAiEndpoint} from '../nai-endpoint';
import {imageGenerationEndpoint} from '../image-provider-contract';
import {modelsOriginsDiffer,normalizeNaiAccountInput,relayOperationMismatch} from '../nai-accounts';
import {naiAccountSummaryMatches,naiAccountRoute,type NaiAccountRoute,type NaiRelayProtocol} from '../nai-accounts';
import { useEffect, useLayoutEffect, useState, useRef, useCallback, useId, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { relayDashboardOrigin, nextNaiAccountLabel, NAI_ACCOUNT_METHODS, naiAccountTabKey, type NaiAccountsBridge, type NaiAccountMethod, type NaiAccountProfile, type NaiAccountValidationResult } from '../nai-accounts';
import { naiAccountText, type NaiAccountTextKey } from '../nai-accounts-locales';
import { useAppStore } from '../store';
import { Button, SelectMenuCompat } from './ui';
import { LuKeyRound, LuMail, LuGlobe, LuPlus, LuX, LuUserRound, LuEye, LuEyeOff, LuCopy, LuCircleCheck, LuCircleAlert, LuLoaderCircle, LuInfo, LuChevronDown } from 'react-icons/lu';
import {confirmAction} from './confirm';
import { motionReduced } from '../motion-system';
import './NaiAccountManager.css';
import {confirmRelayRecommendation} from './relay-recommendation-dialog';
export const novelAiRelayRecommendationUrl = 'https://nai.langbai.cc';
let relayRecommendationPending=false;
export function NaiRelayRecommendation({language,onError}:{language?:Parameters<typeof naiAccountText>[0];onError?:()=>void}) {
 return <Button type="button" aria-haspopup="dialog" title={naiAccountText(language,'relayBrowserHint')} onClick={async()=>{
  if(relayRecommendationPending)return;relayRecommendationPending=true;
  try { if(await confirmRelayRecommendation(language))await window.naiDesktop.openExternal(novelAiRelayRecommendationUrl); }
  catch { onError?.(); }
  finally {relayRecommendationPending=false;}
 }}><img src={`${import.meta.env.BASE_URL}relay-brand/brand-mark.svg`} width={18} height={18} alt="" aria-hidden="true" style={{objectFit:'contain',flexShrink:0}}/>{naiAccountText(language,'relayRecommendation')}</Button>;
}
function validationText(code:NaiAccountValidationResult['code']):NaiAccountTextKey {return code==='split-origin'?'validationSplitOrigin':code==='passed'?'validationPassed':code==='auth'?'validationAuth':code==='unsupported'?'validationUnsupported':code==='network'?'validationNetwork':code==='invalid-input'?'validationInput':code==='invalid-response'?'validationResponse':'validationHttp';}
export function NaiAccountFeedback({message,httpStatus,route,nt}:{message:NaiAccountTextKey|'';httpStatus?:number;route?:NaiAccountRoute;nt:(key:NaiAccountTextKey)=>string}) {
 if(!message)return null;
 const passed=message==='validationPassed'||message==='saved';
 const failed=(message.startsWith('validation')&&!passed)||['authFailed','networkFailed','otpUnsupported','loginChallenge','loginRateLimited','loginInvalidResponse','relayOpenFailed','relayInvalidLink','relayUnavailable','relayImportFailed'].includes(message);
 const pending=message==='validating';
 const kind=passed?'success':failed?'error':pending?'pending':'info';
 const title=passed?nt(message==='saved'?'validationSaved':'validationSuccess'):failed?nt('validationFailure'):nt(message);
 const icon=passed?<LuCircleCheck aria-hidden/>:failed?<LuCircleAlert aria-hidden/>:pending?<LuLoaderCircle aria-hidden/>:<LuInfo aria-hidden/>;
 return <div className={`nai-account-feedback nai-account-feedback--${kind}`} role={failed?'alert':'status'} aria-live={failed?'assertive':'polite'} aria-atomic="true" aria-busy={pending||undefined}>
 {(passed||failed||httpStatus!==undefined)?<details className="nai-account-feedback-details" key={message+':'+(route??'')} open={failed&&!!route||undefined}>
 <summary tabIndex={0}>{icon}<strong>{title}</strong><span className="nai-account-feedback-toggle">{nt('validationDetails')}<LuChevronDown aria-hidden/></span></summary>
 <p>{route&&<><code>GET {route}</code>{' · '}</>}{httpStatus!==undefined?`HTTP ${httpStatus}: `:''}{nt(message)}</p>
 </details>:<div className="nai-account-feedback-heading">{icon}<strong>{title}</strong></div>}
 </div>;
}
export function relayGenerationPreview(protocol:NaiRelayProtocol|undefined, api:string, image:string) {
 if(!api.trim()||modelsOriginsDiffer(protocol,api,image))return '';
 try {
   const bound=normalizeNaiAccountInput({method:'relay',label:'',token:'',relayProtocol:protocol,apiBaseUrl:api,imageBaseUrl:image}).imageBaseUrl;
   const u=new URL(bound);
   if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)return '';
   return protocol==='openai-images'?imageGenerationEndpoint(bound):normalizeNovelAiEndpoint(bound,'')+'/ai/generate-image';
 } catch{return '';}
}
function RelayRoutes({url,native,nt}:{url:string;native:boolean;nt:(key:NaiAccountTextKey)=>string}) {
 if(!url)return null;
 return <div className="nai-account-note" style={{overflowWrap:'anywhere'}}>
   {nt('generationEndpoint')}: <code>POST {url}</code>
   {native&&<><br/>{nt('streamEndpoint')}: <code>POST {url}-stream</code></>}
 </div>;
}
function bridge(): NaiAccountsBridge | undefined { return (window as unknown as { naiAccounts?: NaiAccountsBridge }).naiAccounts; }
export function NaiAccountDialogFrame({children,title,closeLabel,titleId,panelRef,onClose,closing=false}:{closing?:boolean;children:ReactNode;title:string;closeLabel:string;titleId:string;panelRef:RefObject<HTMLDivElement|null>;onClose:()=>void}) {
 return <div className={`nai-account-overlay${closing?' is-leaving':''}`} onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><div className="nai-account-panel" ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}><header className="nai-account-dialog-header"><h3 id={titleId}>{title}</h3><button type="button" aria-label={closeLabel} onClick={onClose}><LuX aria-hidden/></button></header>{children}</div></div>;
}
export function NaiAccountManager({variant='toolbar',onSelectionChange}:{variant?:'toolbar'|'settings';onSelectionChange?:(id:string|undefined)=>void}={}) {
 const language=useAppStore(s=>s.settings?.language); const nt=(key:NaiAccountTextKey)=>naiAccountText(language,key);
 const [open,setOpen]=useState(variant==='settings'),[accounts,setAccounts]=useState<NaiAccountProfile[]>([]),[method,setMethod]=useState<NaiAccountMethod>('token');
 const [revealed,setRevealed]=useState<{id:string;value:string}>(),[showToken,setShowToken]=useState(false);
 const secretRequest=useRef(0),deleteAbort=useRef<AbortController|null>(null);
 const nameInput=useRef<HTMLInputElement>(null),focusAfterDelete=useRef(false);
 const [confirming,setConfirming]=useState(false);
 const [label,setLabel]=useState('用户1'),[token,setToken]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [relayProtocol,setRelayProtocol]=useState<NaiRelayProtocol>('native'),[relayModel,setRelayModel]=useState(''),[route,setRoute]=useState<NaiAccountRoute>();
 const [api,setApi]=useState(''),[image,setImage]=useState(''),[message,setMessage]=useState<NaiAccountTextKey|''>(''),[httpStatus,setHttpStatus]=useState<number>();
 const invalidRoute=method==='relay'&&relayOperationMismatch(relayProtocol,api,image);
 const splitOrigin=method==='relay'&&modelsOriginsDiffer(relayProtocol,api,image);
 const draftRoute=relayGenerationPreview(relayProtocol,api,image);
 const [busy,setBusy]=useState(false),[selected,setSelected]=useState<string|undefined>(),[hostBusy,setHostBusy]=useState(false);
 useEffect(()=>{setLabel(nextNaiAccountLabel(accounts));},[accounts.map(a=>a.id).join('|')]);
 const [closing,setClosing]=useState(false); const closeTimer=useRef<number|undefined>(undefined);
 const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);const uid=useId();
 const clearSecrets=useCallback(()=>{secretRequest.current++;setRevealed(undefined);setShowToken(false);setToken('');setPassword('');},[]);
 const close=useCallback(()=>{deleteAbort.current?.abort();clearSecrets();setClosing(true);closeTimer.current=window.setTimeout(()=>{setOpen(false);setClosing(false);trigger.current?.focus();},motionReduced()?0:160);},[clearSecrets]);
 useEffect(()=>()=>{deleteAbort.current?.abort();secretRequest.current++;window.clearTimeout(closeTimer.current);},[]);
 const importNoticeId=useRef('');
 useEffect(()=>{const api=bridge();if(!api)return;const notice=(value:import('../../electron/ipc/relay-account-import').RelayImportNotice|undefined)=>{
  if(!value||value.id===importNoticeId.current)return;importNoticeId.current=value.id;
  const keys={imported:'relayImported','saved-busy':'relaySavedBusy','invalid-link':'relayInvalidLink',unavailable:'relayUnavailable',failed:'relayImportFailed'} as const;
  if(!(value.status in keys))return;setMessage(keys[value.status]);setClosing(false);if(variant==='toolbar')setOpen(true);
  if(value.selected)void syncActiveAccount().catch(()=>{});
  window.dispatchEvent(new Event('studio:nai-accounts-changed'));
 };const off=api.onRelayImportNotice?.(notice);void api.relayImportStatus?.().then(notice).catch(()=>{});return()=>off?.();},[]);
 const generating=useAppStore(s=>s.isGenerating);
 const refresh=async()=>{const [list,state]=await Promise.all([bridge()!.list(),bridge()!.state()]);setAccounts(list);setSelected(state.selectedId);setHostBusy(state.busy);if(state.migrationIssue)setMessage(state.migrationIssue.includes('NAI_ACCOUNT_VALIDATION:split-origin:')?'validationSplitOrigin':'migrationFailed');onSelectionChange?.(state.selectedId);};
 useEffect(()=>{if(!bridge())return;const changed=()=>void refresh().catch(()=>setMessage('unavailable'));window.addEventListener('studio:nai-accounts-changed',changed);void refresh().catch(()=>setMessage('unavailable'));const pollState=()=>void bridge()!.state().then(s=>{setSelected(s.selectedId);setHostBusy(s.busy);onSelectionChange?.(s.selectedId);}).catch(()=>{});const id=setInterval(()=>{if(document.hidden)return;pollState();},1500);const onVis=()=>{if(!document.hidden)pollState();};document.addEventListener('visibilitychange',onVis);return()=>{clearInterval(id);document.removeEventListener('visibilitychange',onVis);window.removeEventListener('studio:nai-accounts-changed',changed);};},[]);
 useEffect(()=>{
  if(!open||variant==='settings')return;panel.current?.focus();
  const keydown=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||event.target instanceof Element&&event.target.closest('.select-menu-popover,.app-confirm-backdrop'))return;
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
   if(event.key!=='Tab')return;
   const items=Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')??[]);
   if(!items.length){event.preventDefault();panel.current?.focus();return;}
   const first=items[0],last=items[items.length-1],active=document.activeElement;
   if(event.shiftKey&&(active===first||active===panel.current||!panel.current?.contains(active))){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&(active===last||active===panel.current||!panel.current?.contains(active))){event.preventDefault();first.focus();}
  };
  window.addEventListener('keydown',keydown,true);return()=>window.removeEventListener('keydown',keydown,true);
 },[open,close]);
 async function action(callback:()=>Promise<void>){setBusy(true);setHttpStatus(undefined);setRoute(undefined);try{await callback();await refresh();window.dispatchEvent(new Event('studio:nai-accounts-changed'));}catch(error){const match=String(error).match(/NAI_ACCOUNT_VALIDATION:([\w-]+):(\d+)(?::([/\w]+))?/);if(String(error).includes('NAI_ACCOUNT_DUPLICATE'))setMessage('duplicateAccount');else if(match){setHttpStatus(Number(match[2])||undefined);setRoute(naiAccountRoute(match[3]));setMessage(validationText(match[1] as NaiAccountValidationResult['code']));}else setMessage('failed');}finally{setBusy(false);}}
 async function add(){setMessage('validating');await action(async()=>{if(method==='official-login'){const input={label,email,password};setPassword('');try{const result=await bridge()!.login(input);if(!result.ok){if(result.validation){setHttpStatus(result.validation.status||undefined);setRoute(naiAccountRoute(result.validation.route));setMessage(validationText(result.validation.code));return;}setHttpStatus(result.status);setMessage(result.code==='otp-unsupported'?'otpUnsupported':result.code==='network'?'networkFailed':result.code==='challenge'?'loginChallenge':result.code==='rate-limited'?'loginRateLimited':result.code==='invalid-response'?'loginInvalidResponse':'authFailed');return;}}finally{input.password='';}}else{await bridge()!.add({label,token,method,...(method==='relay'?{relayProtocol,...(relayProtocol==='openai-images'?{relayModel}:{})}:{}),apiBaseUrl:method==='relay'?api:'https://api.novelai.net',imageBaseUrl:method==='relay'?image:'https://image.novelai.net'});setToken('');}await syncActiveAccount();setMessage('saved');});}
 const locked=busy||confirming||hostBusy||generating;
 useLayoutEffect(()=>{if(!busy&&focusAfterDelete.current){focusAfterDelete.current=false;const focused=document.activeElement;if(!focused||focused===document.body||!focused.isConnected||focused.closest('[inert],.app-confirm-backdrop.is-leaving'))nameInput.current?.focus({preventScroll:true});}},[busy,accounts.map(a=>a.id).join('|')]);
 async function removeAccount(account:NaiAccountProfile){
  if(locked)return;setConfirming(true);const controller=new AbortController();deleteAbort.current=controller;
  try{
   if(!await confirmAction(`${nt('confirmDelete')}\n${account.label}`,nt('remove'),undefined,controller.signal,{confirm:nt('remove'),cancel:nt('cancel')}))return;
   if(controller.signal.aborted)return;
   await action(async()=>{clearSecrets();await bridge()!.remove(account.id);await syncActiveAccount();focusAfterDelete.current=true;setMessage('deleted');});
  }finally{deleteAbort.current=null;setConfirming(false);}
 }
 useEffect(()=>{secretRequest.current++;setRevealed(undefined);},[selected,accounts.map(a=>a.id).join('|')]);
 async function syncActiveAccount(){const [settings,account]=await Promise.all([window.naiDesktop.getSettings(),window.naiDesktop.accountCached()]);if(naiAccountSummaryMatches(account,settings.naiAccountId)){const previous=useAppStore.getState();const changed=(previous.account.accountId??previous.settings?.naiAccountId)!==(account.accountId??settings.naiAccountId);useAppStore.setState({settings,account,...(changed?{currentAnlasSpent:null,lastAnlasSpent:null,insufficientBalanceAlert:null,insufficientBalanceDialogOpen:false,latestSingleQuote:null}:{})});}}
 async function keyAction(id:string,copy=false){
  if(!copy&&revealed?.id===id){secretRequest.current++;setRevealed(undefined);return;}
  const request=++secretRequest.current;setBusy(true);
  try{const value=await bridge()!.reveal(id);if(request!==secretRequest.current)return;
   if(copy){await navigator.clipboard.writeText(value);if(request===secretRequest.current)setMessage('keyCopied');}
   else setRevealed({id,value});
  }catch{if(request===secretRequest.current)setMessage(copy?'keyCopyFailed':'keyFailed');}finally{setBusy(false);}
 }
 async function select(id?:string){await action(async()=>{await bridge()!.select(id);setMessage('switched');await syncActiveAccount();void useAppStore.getState().refreshAccount().catch(()=>{});});}
 function chooseMethod(value:NaiAccountMethod){setMethod(value);clearSecrets();}
 if(!bridge())return null;
 const selector=<div className="nai-account-selector"><LuUserRound aria-hidden/><span className="nai-account-selector-label">{nt('selector')}</span><SelectMenuCompat aria-label={nt('selector')} disabled={locked} value={selected??''} onChange={e=>void select(e.target.value||undefined)}>{!selected&&<option value="" disabled>{nt('noAccount')}</option>}{accounts.map(a=><option key={a.id} value={a.id}>{a.label} · {nt(a.method==='token'?'officialToken':a.method==='relay'?'relay':'login')}</option>)}</SelectMenuCompat></div>;
 const content=<div className="nai-account-surface">
 <p className="nai-account-note">{nt('safety')}</p><h4 className="nai-account-form-title"><LuPlus aria-hidden/>{nt('addAccount')}</h4>
 <div className="nai-account-method-tabs" role="tablist" aria-label={nt('method')}>{NAI_ACCOUNT_METHODS.map(value=><button type="button" key={value} disabled={busy} role="tab" id={`${uid}-${value}`} aria-selected={value===method} aria-controls={`${uid}-fields`} tabIndex={value===method?0:-1} onClick={()=>chooseMethod(value)} onKeyDown={event=>{const next=naiAccountTabKey(value,event.key);if(next!==value){event.preventDefault();chooseMethod(next);event.currentTarget.parentElement?.querySelector<HTMLElement>(`[id="${uid}-${next}"]`)?.focus();}}}>{value==='token'?<LuKeyRound aria-hidden/>:value==='relay'?<LuGlobe aria-hidden/>:<LuMail aria-hidden/>}{nt(value==='token'?'officialToken':value==='relay'?'relay':'login')}</button>)}</div>
 <div className="nai-account-fields" key={method} role="tabpanel" id={`${uid}-fields`} aria-labelledby={`${uid}-${method}`}>
 <label>{nt('name')}<input ref={nameInput} disabled={busy} autoComplete="off" value={label} onChange={e=>setLabel(e.target.value)}/></label>
 {method==='official-login'?<><label>{nt('email')}<input disabled={busy} type="email" autoComplete="off" spellCheck={false} value={email} onChange={e=>setEmail(e.target.value)}/></label><label>{nt('password')}<input disabled={busy} type="password" autoComplete="off" spellCheck={false} value={password} onChange={e=>setPassword(e.target.value)}/></label><p className="nai-account-note">{nt('loginSafety')}</p></>:<label>{nt(method==='relay'?'relayToken':'officialToken')}<span className="nai-key-field"><input disabled={busy} type={showToken?'text':'password'} autoComplete="off" spellCheck={false} value={token} onChange={e=>setToken(e.target.value)}/><button type="button" aria-label={nt(showToken?'hideKey':'viewKey')} title={nt(showToken?'hideKey':'viewKey')} aria-pressed={showToken} onClick={()=>setShowToken(!showToken)}>{showToken?<LuEyeOff/>:<LuEye/>}</button></span></label>}
 {method==='relay'&&<><label>{nt('relayProtocol')}<SelectMenuCompat aria-label={nt('relayProtocol')} disabled={busy} value={relayProtocol} onChange={e=>setRelayProtocol(e.target.value as NaiRelayProtocol)}><option value="native">{nt('relayNative')}</option><option value="models">{nt('relayModels')}</option><option value="openai-images">{nt('relayOpenAi')}</option></SelectMenuCompat></label><label>{nt('api')}<input disabled={busy} placeholder="https://relay.example" autoComplete="off" value={api} onChange={e=>setApi(e.target.value)}/></label><p className="nai-account-note">{nt('apiHelp')}</p><button type="button" onClick={()=>{try{setApi(relayDashboardOrigin(api));setMessage('origin');}catch{setMessage('https');}}}>{nt('extract')}</button>{relayProtocol==='openai-images'?<label>{nt('relayModel')}<input disabled={busy} autoComplete="off" spellCheck={false} value={relayModel} onChange={e=>setRelayModel(e.target.value)}/></label>:<label>{nt('imageOptional')}<input disabled={busy} placeholder={relayProtocol==='models'?'https://relay.example/images':'https://images.relay.example'} autoComplete="off" value={image} onChange={e=>setImage(e.target.value)}/></label>}<p className="nai-account-note">{relayProtocol==='openai-images'?nt('relayOpenAiHelp'):relayProtocol==='models'?nt('relayModelsHelp'):nt('relaySafety')}</p> {splitOrigin?<p role="alert">{nt('validationSplitOrigin')}</p>:invalidRoute?<p role="alert">{nt('operationMismatch')}</p>:<RelayRoutes url={draftRoute} native={relayProtocol!=='openai-images'} nt={nt}/>}</>}
 <button type="button" className="nai-account-primary" disabled={locked||splitOrigin||invalidRoute||!label||(method==='official-login'?!email||!password:!token)||(method==='relay'&&(!api.trim()||relayProtocol==='openai-images'&&!relayModel.trim()))} onClick={()=>void add()}>{busy?nt('validating'):nt(method==='official-login'?'saveLogin':'save')}</button>
 </div>
 <ul className="nai-account-list">{accounts.map(a=><li key={a.id}>
 <div className="nai-account-row"><div className="nai-account-identity"><strong>{a.label}</strong><span className="nai-login-badge" title={nt('loginMethod')}>{a.method==='relay'?<LuGlobe/>:a.method==='official-login'?<LuMail/>:<LuKeyRound/>}{nt(a.method==='token'?'officialToken':a.method==='relay'?'relay':'login')}</span></div><div className="nai-account-actions"><button type="button" aria-pressed={a.id===selected} disabled={locked||a.id===selected} onClick={()=>void select(a.id)}>{nt(a.id===selected?'current':'useAccount')}</button><button type="button" disabled={locked} onClick={()=>void action(async()=>{setMessage('validating');const r=await bridge()!.probe(a.id);await syncActiveAccount();setHttpStatus(r.status===0?undefined:r.status);setRoute(naiAccountRoute(r.route));setMessage(r.code?validationText(r.code):r.status===200?'validationPassed':r.status===401||r.status===403?'validationAuth':'validationHttp');})}>{nt('probe')}</button><button type="button" disabled={locked} onClick={()=>void removeAccount(a)}>{nt('remove')}</button></div></div>
 {a.method==='relay'&&relayOperationMismatch(a.relayProtocol,a.apiBaseUrl,a.imageBaseUrl)&&<p role="alert">{nt('operationMismatch')}</p>}
 {a.method==='relay'&&<RelayRoutes url={relayGenerationPreview(a.relayProtocol,a.apiBaseUrl,a.imageBaseUrl)} native={a.relayProtocol!=='openai-images'} nt={nt}/>}
 <div className="nai-saved-key"><input readOnly type={revealed?.id===a.id?'text':'password'} aria-label={`${a.label} API Token`} autoComplete="off" spellCheck={false} value={revealed?.id===a.id?revealed.value:'••••••••••••'}/><button type="button" disabled={locked} aria-label={`${nt(revealed?.id===a.id?'hideKey':'viewKey')}: ${a.label}`} title={nt(revealed?.id===a.id?'hideKey':'viewKey')} aria-pressed={revealed?.id===a.id} onClick={()=>void keyAction(a.id)}>{revealed?.id===a.id?<LuEyeOff/>:<LuEye/>}</button><button type="button" disabled={locked} aria-label={`${nt('copyKey')}: ${a.label}`} title={nt('copyKey')} onClick={()=>void keyAction(a.id,true)}><LuCopy/></button></div>
 </li>)}</ul>
 <NaiAccountFeedback message={message} httpStatus={httpStatus} route={route} nt={nt}/>
 </div>;
 if(variant==='settings')return <section className="nai-account-settings" aria-label={nt('title')}><header><div><h3>{nt('title')}</h3><p className="nai-account-note">{nt('settingsHint')}</p></div></header>{selector}{content}</section>;
 return <section className="nai-account-manager">{selector}<button ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={()=>{setClosing(false);setOpen(true)}}><LuPlus aria-hidden/>{nt('manage')}</button><NaiRelayRecommendation language={language} onError={()=>{setMessage('relayOpenFailed');setClosing(false);setOpen(true)}}/>
 {open&&createPortal(<NaiAccountDialogFrame title={nt('title')} closeLabel={nt('close')} titleId={`${uid}-title`} panelRef={panel} onClose={close} closing={closing}>{selector}{content}</NaiAccountDialogFrame>,document.body)}</section>;
}
