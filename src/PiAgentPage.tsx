import {pageUi} from "./desktop-page-ui";
import {EffortControl, effortText} from './components/EffortControl';
import {supportsNAIMediumEffort} from './types';
import {AgentModelCollection} from './components/AgentModelCollection';
import {selectedAgentModels,selectedAgentModelPatch,normalizeSavedAgentModels,agentProviderKey} from './agent/model-selections';
import {PreviewImageViewer} from './components/PreviewImageViewer';
import {AnchoredPopover} from './components/AnchoredPopover';
import {createStudioScrollFollower} from './agent/scroll-follower';
import { normalizeStudioComposerActions, studioComposerActionLabel } from './agent/composer-actions';
import { appendStudioComposerRecovery, createStudioComposerInteractions, studioSendRecoveryDecision, type StudioComposerFlight, type StudioComposerRecovery } from './agent/composer-interaction';
import {AgentFileAttachments} from './components/AgentFileAttachments';
import {agentDraftAttachmentIssue} from './agent/attachment-feedback';
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { LuArrowDown, LuArrowUp, LuCheck, LuChevronDown, LuCopy, LuImage, LuLoaderCircle, LuMessageSquare, LuPencil, LuPlus, LuSearch, LuSettings, LuSparkles, LuSquare, LuArchive, LuArchiveRestore, LuTrash2, LuEllipsis, LuX, LuUserRound, LuBot, LuNetwork, LuWrench, LuGauge, LuFileText, LuShieldCheck, LuZap, LuPanelLeftOpen, LuPanelLeftClose, LuPanelRightOpen, LuPanelRightClose } from 'react-icons/lu';
import type { AgentComposerAction, AgentConversation, AgentAttachment, AgentEvent, AgentMessage, AgentPermissionRequest, AgentWorkspaceData } from './agent/types';
import { AGENT_PROVIDER_PRESETS, agentProviderRequiresApiKey, inferAgentProviderPreset } from './agent/provider-catalog';
import { studioSourceUrl, studioWebSources, studioContextMeter, preparedStudioPreview, studioToolStatus, studioUxText, validStudioModelConfig } from './agent/ux';
import { clampCompactThreshold } from './agent/context';
import type { AppSettings } from './types';
import { useAppStore } from './store';
import {confirmAction} from './components/confirm';
import {MotionDisclosure} from './components/MotionDisclosure';
import {useStudioRegionMotion} from './use-studio-motion';
import {normalizeAgentUiPreferences,type AgentUiPreferences} from './agent/preferences';
import { AppPortal, SelectMenu, SelectMenuCompat } from './components/ui';
import './pi-agent-page.css';
import {useDisclosurePresence,disclosureAttributes} from './components/disclosure-motion';
import {AgentQuestionCards} from './components/AgentQuestionCards';
import type {AgentQuestionRequest} from './agent/types';
import {AgentResourcePanel} from './components/AgentResourcePanel';
import {studioSessionOptions,type StudioConversationOptions} from './agent/workspace-controls';
import {agentComposerClipboard} from './image-paste';
import {LuClipboardPaste} from 'react-icons/lu';

function providerIcon(id: string): ReactNode {
  if(id==='custom')return <LuWrench/>;
  return <span className="pi-provider-brand"><img className="brand-light" src={`${import.meta.env.BASE_URL}provider-logos/light/${id}.png`} alt=""/><img className="brand-dark" src={`${import.meta.env.BASE_URL}provider-logos/dark/${id}.png`} alt=""/></span>;
}

function AgentDialog({title, children, close}: {title: string; children: ReactNode; close: () => void}) {
  const ref=useRef<HTMLElement>(null),id=useId();
  useLayoutEffect(()=>{ref.current?.querySelector<HTMLElement>('[autofocus],input,button')?.focus({preventScroll:true});},[]);
  return <AppPortal><div className="modal-backdrop pi-dialog-mask" onMouseDown={event=>{if(event.target===event.currentTarget)close();}} onKeyDown={event=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();close();}}}>
    <section ref={ref} className="pi-agent pi-modal" role="dialog" aria-modal="true" aria-labelledby={id}>
    <header><h2 id={id}>{title}</h2><button type="button" className="pi-icon" aria-label={studioUxText(useAppStore.getState().settings?.language, 'close')} onClick={close}><LuX /></button></header>{children}
    </section></div></AppPortal>;

}

function AgentToolGroup({message, language, children}: {message: AgentMessage; language: unknown; children: ReactNode}) {
  const [expanded, setExpanded] = useState<boolean>();
  const id = useId();
  const attention = message.tools.some(tool => ['pending', 'running', 'error'].includes(tool.status));
  const open = expanded ?? attention;
  return <section className="pi-tool-group"><button type="button" className="pi-tool-toggle" aria-expanded={open} aria-controls={id} onClick={()=>setExpanded(!open)}>
    {message.tools.some(tool=>tool.status==='error')?<LuX aria-hidden/>:attention?<LuLoaderCircle aria-hidden/>:<LuCheck aria-hidden/>}<span>{studioUxText(language,'toolProgress',String(message.tools.length))}</span><LuChevronDown className={open?'is-expanded':''} aria-hidden/>
  </button><MotionDisclosure id={id} open={open}><div className="pi-tools">{children}</div></MotionDisclosure></section>;
}

export function AgentWebSources({preview, language, onOpen}: {preview: ReturnType<typeof studioWebSources>; language: unknown; onOpen: (url: string) => void}) {
  if (!preview) return null;
  const t = (key: string) => studioUxText(language,key);
  return <section className="pi-web-sources" aria-label={t('webSources')}><strong>{t('webSources')}</strong>{preview.fetchedAt&&<p className="pi-muted">{t('fetchedAt')} <time>{preview.fetchedAt}</time></p>}<p className="pi-notice">{t('sourceWarning')}</p>{preview.warning&&<p>{preview.warning}</p>}{preview.invalid?<p role="alert">{t('invalidSources')}</p>:!preview.sources.length&&<p>{t('emptySources')}</p>}{preview.blocked>0&&<p>{t('blockedSources')}</p>}<ol>{preview.sources.map(source=><li key={source.url}><a href={source.url} onClick={event=>{event.preventDefault();onOpen(source.url)}} onAuxClick={event=>{event.preventDefault();if(event.button===1)onOpen(source.url)}}>{source.title}</a><small>{new URL(source.url).hostname}</small>{source.snippet&&<p>{source.snippet}</p>}</li>)}</ol></section>;
}

export function AgentAttachmentIcon({kind}: Pick<AgentAttachment, 'kind'>) {
  return kind === 'image' ? <LuImage aria-hidden/> : <LuFileText aria-hidden/>;
}

/** Sent files remain visible even when the user supplied no typed message. */
export function AgentMessageFiles({attachments, language}: {attachments: AgentAttachment[]; language: unknown}) {
  return <AgentFileAttachments attachments={attachments} language={language} mode="message"/>;
}

/** Append a streamed text delta idempotently without cloning the entire workspace tree. */
export function applyMessageDelta(
  current: AgentWorkspaceData,
  conversationId: string,
  messageId: string,
  delta: string,
  offset?: number,
): AgentWorkspaceData | null {
  if (!delta) return null;
  const convIndex = current.conversations.findIndex((chat) => chat.id === conversationId);
  if (convIndex < 0) return null;
  const conv = current.conversations[convIndex];
  const msgIndex = conv.messages.findIndex((item) => item.id === messageId);
  if (msgIndex < 0) return null;
  const msg = conv.messages[msgIndex];
  let append = delta;
  if (typeof offset === "number" && offset >= 0) {
    if (msg.content.length >= offset + delta.length) return null;
    if (msg.content.length > offset) append = delta.slice(msg.content.length - offset);
  }
  if (!append) return null;
  const nextMessages = conv.messages.slice();
  nextMessages[msgIndex] = { ...msg, content: msg.content + append };
  const nextConversations = current.conversations.slice();
  nextConversations[convIndex] = { ...conv, messages: nextMessages };
  return { ...current, conversations: nextConversations };
}

interface PiAgentMessageRowProps {
  message: AgentMessage;
  language: unknown;
  promptTemplates?: AppSettings['promptTemplates'];
  controlsBusy: boolean;
  copiedId: string;
  hidePreparedPlan: boolean;
  t: (key: string, name?: string) => string;
  renderPlan: (value: Record<string, unknown>, actions?: boolean) => ReactNode;
  onRetryDraft: (messageId: string) => void;
  onCopy: (value: string, id: string) => void;
  onOpenSource: (url: string) => void;
  onPreviewImage: (item: AgentAttachment) => void;
  onReattach: () => void;
  onContinueImage: (item: AgentAttachment) => void;
  onEditRequest: (content: string, actions?: AgentComposerAction[]) => void;
}

const PiAgentMessageRow = memo(function PiAgentMessageRow({
  message,
  language,
  promptTemplates,
  controlsBusy,
  copiedId,
  hidePreparedPlan,
  t,
  renderPlan,
  onRetryDraft,
  onCopy,
  onOpenSource,
  onPreviewImage,
  onReattach,
  onContinueImage,
  onEditRequest,
}: PiAgentMessageRowProps) {
  return <article className={`pi-message pi-message-${message.role}`}>
    <div className="pi-message-role"><span className="pi-message-avatar">{message.role==='user'?<LuUserRound aria-hidden/>:<LuSparkles aria-hidden/>}</span>{t(message.role === 'user' ? 'you' : 'title')}</div>
    {message.content && <div className="pi-message-body"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>{message.content}</ReactMarkdown></div>}
    {message.error && <div role="alert" className="pi-notice pi-notice-error"><strong>{t('statusError')}</strong><p>{message.error}</p><small>{t('errorHint')}</small><button disabled={controlsBusy} onClick={()=>onRetryDraft(message.id)}>{t('retryDraft')}</button><button onClick={()=>onCopy(message.error??'',message.id)}>{t('copy')}</button></div>}
    {message.status === 'aborted' && <p className="pi-muted">{t('statusStopped')}</p>}
    {message.tools.length > 0 && <AgentToolGroup message={message} language={language}>{message.tools.map((tool) => {
      const preview = preparedStudioPreview(tool);
      const web = studioWebSources(tool);
      return <div key={tool.id} className="pi-tool"><div className="pi-tool-heading">{['pending','running'].includes(tool.status)?<LuLoaderCircle aria-hidden/>:tool.status==='completed'?<LuCheck aria-hidden/>:<LuX aria-hidden/>}<span>{tool.name === 'langbai_prepare_generation' ? t('planTitle') : tool.title}</span><span className={`pi-status pi-status-${tool.status}`}>{t(studioToolStatus(tool.status))}</span></div>
        {preview && !hidePreparedPlan && renderPlan(preview)}
        {tool.status==='error'&&<p role="alert" className="pi-notice pi-notice-error">{tool.error||t('statusError')}</p>}
        {tool.status === 'denied' && <p>{t('cancelledSafe')}</p>}
        <AgentWebSources preview={web} language={language} onOpen={onOpenSource}/>
        {(tool.output || tool.error) && <details><summary>{t('details')}</summary><pre>{tool.error || tool.output}</pre></details>}
      </div>;
    })}</AgentToolGroup>}
    {message.attachments.filter((item) => item.kind === 'image').map((item) => <div key={item.id} className="pi-image-wrap">{item.fileUrl && !item.unavailable ? <button className="pi-image-button" aria-label={t('preview')} onClick={()=>onPreviewImage(item)}><img className="pi-result-image" src={item.fileUrl} alt={item.name}/></button> : <div className="pi-notice"><p>{t('missingImage')}</p><button disabled={controlsBusy} onClick={onReattach}>{t('reattach')}</button></div>}{message.role==='assistant' && <button disabled={controlsBusy||!!item.unavailable} onClick={()=>onContinueImage(item)}><LuPencil/>{t('continueImage')}</button>}</div>)}
    <AgentMessageFiles attachments={message.attachments} language={language}/>
    {!!message.actions?.length && <div className="pi-selected-actions pi-message-selections">{message.actions.map((action,index)=><span key={index}><LuWrench aria-hidden/>{studioComposerActionLabel(action,language,promptTemplates)}</span>)}</div>}
    {message.content && <footer className="pi-message-actions"><button title={t('copy')} onClick={()=>onCopy(message.content,message.id)}><LuCopy/>{t(copiedId===message.id?'copied':'copy')}</button>{message.role==='user' && <button onClick={()=>onEditRequest(message.content,message.actions)}><LuPencil/>{t('editRequest')}</button>}</footer>}
  </article>;
}, (prev, next) =>
  prev.message === next.message &&
  prev.language === next.language &&
  prev.promptTemplates === next.promptTemplates &&
  prev.controlsBusy === next.controlsBusy &&
  (prev.copiedId === prev.message.id) === (next.copiedId === next.message.id) &&
  prev.hidePreparedPlan === next.hidePreparedPlan
);

/** Studio's own tools and durable conversations; no new general Agent powers. */
export default function PiAgentPage({ active }: { active: boolean }) {
  const settings = useAppStore((state) => state.settings);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const imageModel = useAppStore(state => state.params.model);
  const imageEffort = useAppStore(state => state.params.effort);
  const setImageParam = useAppStore(state => state.setParam);
  const effortAnchor = useRef<HTMLButtonElement>(null);
  const [effortOpen, setEffortOpen] = useState(false);
  const closeEffort = useCallback(() => setEffortOpen(false), []);
  const t = useCallback((key: string, name?: string) => studioUxText(settings?.language, key, name), [settings?.language]);
  const [workspace, setWorkspace] = useState<AgentWorkspaceData>();
  const latestWorkspace = useRef<AgentWorkspaceData | undefined>(undefined);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [archivedView, setArchivedView] = useState(settings?.agentUiPreferences?.archivedView??false);
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelDraft, setModelDraft] = useState<Partial<AppSettings>>({});
  const [providerPreset, setProviderPreset] = useState('');
  const [saving, setSaving] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [uploading,setUploading]=useState(false),[dragging,setDragging]=useState(false);
  const uploadLock=useRef(false);
  const composerInteractions=useRef(createStudioComposerInteractions());
  const draftTextRef=useRef<Record<string,string>>({});
  const draftActionsRef=useRef<Record<string,AgentComposerAction[]>>({});
  type RecoveryEntry=StudioComposerRecovery & {id:number};
  const recoveryRef=useRef<Record<string,RecoveryEntry[]>>({});
  const [sendRecoveries,setSendRecoveries]=useState<Record<string,RecoveryEntry[]>>({});
  const chatErrors=useRef<Record<string,string>>({});
  const selectedModels=settings?selectedAgentModels(settings):[];
  const [draftActions, setDraftActions] = useState<Record<string, AgentComposerAction[]>>({});
  const contextRef=useRef<HTMLButtonElement>(null),[contextOpen,setContextOpen]=useState(false);
  const closeContext=useCallback(()=>setContextOpen(false),[]);
  const [configError, setConfigError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(()=>settings?.agentUiPreferences?.sidebarOpen??window.innerWidth>760);
  const [resourcesOpen,setResourcesOpen]=useState(settings?.agentUiPreferences?.resourcesOpen??false);
  const [resourceTab,setResourceTab]=useState<NonNullable<AgentUiPreferences['resourceTab']>>(settings?.agentUiPreferences?.resourceTab??'presets');
  const sidebarPresent=useDisclosurePresence(sidebarOpen),resourcesPresent=useDisclosurePresence(resourcesOpen);
  const leftToggle=useRef<HTMLButtonElement>(null),rightToggle=useRef<HTMLButtonElement>(null);
  const [optionsBusy,setOptionsBusy]=useState(false);
  const [composerHeight,setComposerHeight]=useState(()=>{if(settings?.agentUiPreferences?.composerHeight)return settings.agentUiPreferences.composerHeight;try{return Math.max(108,Math.min(420,Number(localStorage.getItem('studio-agent-composer-height'))||154));}catch{return 154;}});
  const preferencesReady=useRef(!!settings),preferenceWrite=useRef(Promise.resolve());
  const flushPreferences=useRef<(()=>void)|undefined>(undefined);
  useEffect(()=>()=>{flushPreferences.current?.();},[]);
  useEffect(()=>{if(settings&&!preferencesReady.current){const value=normalizeAgentUiPreferences(settings.agentUiPreferences);setSidebarOpen(value.sidebarOpen??window.innerWidth>760);setResourcesOpen(value.resourcesOpen??false);setArchivedView(value.archivedView??false);setResourceTab(value.resourceTab??'presets');if(value.composerHeight)setComposerHeight(value.composerHeight);preferencesReady.current=true;}},[settings]);
  useEffect(()=>{
    if(!preferencesReady.current)return;
    const value=normalizeAgentUiPreferences({sidebarOpen,resourcesOpen,archivedView,resourceTab,composerHeight});
    const save=()=>{preferenceWrite.current=preferenceWrite.current.then(async()=>{await window.naiDesktop.setSetting('agentUiPreferences',value);useAppStore.setState(state=>({settings:state.settings?{...state.settings,agentUiPreferences:value}:state.settings}));}).catch(reason=>{useAppStore.getState().setToast(String(reason));});};
    // Debounce dragging, flush on unmount; serialize writes so old replies cannot win.
    flushPreferences.current=save;
    const timer=window.setTimeout(()=>{save();flushPreferences.current=undefined;},200);
    return()=>{window.clearTimeout(timer);};
  },[sidebarOpen,resourcesOpen,archivedView,resourceTab,composerHeight]);
  const resizePress=useRef<{y:number;height:number}|null>(null);
  const [questions,setQuestions]=useState<AgentQuestionRequest[]>([]);
  const [permissions, setPermissions] = useState<AgentPermissionRequest[]>([]);
  const [answering, setAnswering] = useState(false);
  const [image, setImage] = useState<AgentAttachment>();
  const [chatAction, setChatAction] = useState<AgentConversation>();
  const [chatName, setChatName] = useState('');
  const [copied, setCopied] = useState('');
  const [away, setAway] = useState(false);
  const transcript = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const following = useRef(true);
  const scrollFollower=useRef<ReturnType<typeof createStudioScrollFollower>|undefined>(undefined);
  const touchY=useRef<number|undefined>(undefined);
  useLayoutEffect(()=>{const el=transcript.current;if(!el)return;const follower=createStudioScrollFollower(el,requestAnimationFrame,cancelAnimationFrame,value=>{following.current=value;setAway(!value);},()=>!el.querySelector(".pi-empty"));scrollFollower.current=follower;const observer=new ResizeObserver(()=>follower.pin());observer.observe(el);if(el.firstElementChild)observer.observe(el.firstElementChild);return()=>{observer.disconnect();follower.dispose();scrollFollower.current=undefined;};},[]);
  const readingPositions = useRef<Record<string, {top: number; following: boolean}>>({});
  const restoredChat = useRef<string | undefined>(undefined);
  const selectedId = useRef<string | undefined>(undefined);
  const updateWorkspace = useCallback((value: AgentWorkspaceData) => { latestWorkspace.current = value; setWorkspace(value); }, []);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    setLoading(true);
    void Promise.all([window.naiDesktop.getAgentWorkspace(), window.naiDesktop.getAgentPendingPermissions(),window.naiDesktop.getAgentPendingQuestions?.()??Promise.resolve([])])
      .then(([value, pending, pendingQuestions]) => { if (alive) { updateWorkspace(value); setPermissions(pending);setQuestions(pendingQuestions); setError(''); } })
      .catch((reason) => { if (alive) setError(String(reason)); }).finally(() => { if (alive) setLoading(false); });
    let pendingDeltas: Array<{ conversationId: string; messageId: string; delta: string; offset?: number }> = [];
    let deltaRaf = 0;
    const flushDeltas = () => {
      if (deltaRaf) {
        cancelAnimationFrame(deltaRaf);
        deltaRaf = 0;
      }
      if (!alive || !pendingDeltas.length) {
        pendingDeltas = [];
        return;
      }
      const batch = pendingDeltas;
      pendingDeltas = [];
      let next = latestWorkspace.current;
      if (!next) return;
      let changed = false;
      for (const item of batch) {
        const updated = applyMessageDelta(next, item.conversationId, item.messageId, item.delta, item.offset);
        if (updated) {
          next = updated;
          changed = true;
        }
      }
      if (changed) updateWorkspace(next);
    };
    const unsubscribe = window.naiDesktop.onAgentEvent((event: AgentEvent) => {
      if (!alive) return;
      if (event.kind === 'message-delta') {
        const last = pendingDeltas[pendingDeltas.length - 1];
        const contiguous =
          last &&
          last.conversationId === event.conversationId &&
          last.messageId === event.messageId &&
          ((last.offset === undefined && event.offset === undefined) ||
            (last.offset !== undefined &&
              event.offset !== undefined &&
              last.offset + last.delta.length === event.offset));
        if (contiguous) {
          last.delta += event.delta;
        } else {
          pendingDeltas.push({
            conversationId: event.conversationId,
            messageId: event.messageId,
            delta: event.delta,
            offset: event.offset,
          });
        }
        if (!deltaRaf) deltaRaf = requestAnimationFrame(flushDeltas);
        return;
      }
      if (pendingDeltas.length) flushDeltas();
      if (event.kind === 'workspace') updateWorkspace(event.workspace);
      if (event.kind === 'error' && (!event.conversationId || event.conversationId === selectedId.current)) setError(event.message);
      if(event.kind==='question')setQuestions(current=>[...current.filter(q=>q.id!==event.request.id),event.request]);
      if(event.kind==='question-resolved')setQuestions(current=>current.filter(q=>q.id!==event.requestId));
      if (event.kind === 'permission') setPermissions((current) => [...current.filter((item) => item.id !== event.request.id), event.request]);
      if (event.kind === 'permission-resolved') setPermissions((current) => current.filter((item) => item.id !== event.permissionId));
    });
    return () => { alive = false; if (deltaRaf) cancelAnimationFrame(deltaRaf); pendingDeltas = []; unsubscribe(); };
  }, [active, updateWorkspace]);

  const chat = useMemo(() => workspace?.conversations.find((item) => item.id === workspace.selectedConversationId) ?? workspace?.conversations.find(item=>!item.archivedAt), [workspace]);
  const archived = !!chat?.archivedAt;
  selectedId.current = chat?.id;
  const configured = !!settings?.agentApiBaseUrl?.trim() && !!settings.agentApiModel?.trim() &&
    (!agentProviderRequiresApiKey(settings.agentApiProtocol, settings.agentApiBaseUrl) || !!settings.agentApiKey?.trim());
  const pendingQuestion=questions.find(q=>q.conversationId===chat?.id);
  const pending = permissions.find((item) => item.conversationId === chat?.id);
  const running = busy || compacting || !!pending || !!pendingQuestion || chat?.status === 'running' || chat?.status === 'waiting-permission';
  // Local preference persistence blocks conflicting edits, but is not a model run.
  const controlsBusy = running || optionsBusy;
  const navigationBusy = controlsBusy || uploading;
  const sessionOptions=studioSessionOptions(chat);
  const text = chat ? drafts[chat.id] ?? '' : '';
  const selectedActions = chat ? draftActions[chat.id] ?? [] : [];
  const draftIssue=agentDraftAttachmentIssue(chat?.draftAttachments??[]);
  const currentRecoveries=chat?sendRecoveries[chat.id]??[]:[];
  useEffect(() => {if(chat)try{const cached=sessionStorage.getItem(`studio-agent-actions:${chat.id}`);if(cached&&draftActionsRef.current[chat.id]===undefined){const actions=normalizeStudioComposerActions(JSON.parse(cached));draftActionsRef.current[chat.id]=actions;setDraftActions(current=>({...current,[chat.id]:current[chat.id]??actions}));}}catch{/* Optional named-selection cache. */}},[chat?.id]);
  useEffect(() => {
    setError(chat?chatErrors.current[chat.id]??'':'');
    if (chat) {
      try { const saved = sessionStorage.getItem(`studio-agent-draft:${chat.id}`); if (saved&&draftTextRef.current[chat.id]===undefined){draftTextRef.current[chat.id]=saved;setDrafts((current) => ({ ...current, [chat.id]: current[chat.id] ?? saved }));} } catch { /* Optional session cache. */ }
    }
  }, [chat?.id]);
  useLayoutEffect(() => {
    if (!chat || !transcript.current || restoredChat.current === chat.id) return;
    const saved = readingPositions.current[chat.id];
    following.current = saved?.following ?? true;
    const empty = !!transcript.current.querySelector(".pi-empty");
    scrollFollower.current?.restore(following.current);
    setAway(!empty && !following.current);
    transcript.current.scrollTop = !empty && following.current ? transcript.current.scrollHeight : saved?.top ?? 0;
    restoredChat.current = chat.id;
  }, [chat?.id]);
  useEffect(() => {
    const el = transcript.current;
    if (following.current && el) scrollFollower.current?.pin();
  }, [chat?.id, chat?.messages, pending, pendingQuestion?.id]);
  const resizeMax=()=>Math.max(108,Math.min(420,(inputRef.current?.closest('.pi-main')?.clientHeight??window.innerHeight)*.5));
  const effectiveComposerHeight=Math.min(composerHeight,resizeMax());
  const resizeComposer=(value:number)=>{const next=Math.round(Math.max(108,Math.min(resizeMax(),value)));setComposerHeight(next);try{localStorage.setItem('studio-agent-composer-height',String(next));}catch{/* Optional layout preference. */}};
  const saveOptions=async(patch:Partial<StudioConversationOptions>)=>{
    if(!chat||controlsBusy||archived)return;setOptionsBusy(true);setError('');
    try{const result=await window.naiDesktop.setStudioConversationOptions(chat.id,patch);if(result.ok)updateWorkspace(result.workspace);else setError(result.message??t('statusError'));}
    catch(reason){setError(String(reason));}finally{setOptionsBusy(false);}
  };

  const setText = (value: string, id = chat?.id) => {
    if (!id) return;
    draftTextRef.current[id]=value;composerInteractions.current.edited(id);
    setDrafts((current) => ({ ...current, [id]: value }));
    try { sessionStorage.setItem(`studio-agent-draft:${id}`, value); } catch { /* Draft still retained while page is mounted. */ }
  };
  const prefill = (value: string) => { setText(value); inputRef.current?.focus(); };
  const setChatActions = (value: AgentComposerAction[], id=chat?.id) => {
    if(!id)return; const actions=normalizeStudioComposerActions(value);
    draftActionsRef.current[id]=actions;composerInteractions.current.edited(id);
    setDraftActions(current=>({...current,[id]:actions}));
    try{sessionStorage.setItem(`studio-agent-actions:${id}`,JSON.stringify(actions));}catch{/* Remains in memory. */}
  };
  const mutateChat = async (action: Promise<{ok: boolean; workspace: AgentWorkspaceData; message?: string}>) => {
    if (chat && transcript.current) readingPositions.current[chat.id] = {top: transcript.current.scrollTop, following: following.current};
    try { const result = await action; if (result.ok) { updateWorkspace(result.workspace); if(window.innerWidth<=760)setSidebarOpen(false); } else setError(result.message ?? t('statusError')); }
    catch (reason) { setError(String(reason)); }
  };
  const importResources=async(kind:'presets'|'worldbooks'|'characters')=>{
    if(controlsBusy)return;setOptionsBusy(true);setError('');
    try{const result=await window.naiDesktop.importStudioResources(kind);if(result.ok){updateWorkspace(result.workspace);if(!result.cancelled&&result.message)useAppStore.getState().setToast(result.message);}else setError(result.message??t('statusError'));}catch(reason){setError(String(reason));}finally{setOptionsBusy(false);}
  };
  const setChatError=(id:string,value:string)=>{chatErrors.current[id]=value;if(selectedId.current===id)setError(value);};
  const updateRecovery=(id:string,entries:RecoveryEntry[])=>{recoveryRef.current={...recoveryRef.current,[id]:entries};setSendRecoveries(recoveryRef.current);};
  const dismissRecovery=(id:string,recoveryId:number)=>updateRecovery(id,(recoveryRef.current[id]??[]).filter(item=>item.id!==recoveryId));
  const appendRecovery=(id:string,recoveryId:number)=>{
    if(selectedId.current!==id)return;
    const recovery=recoveryRef.current[id]?.find(item=>item.id===recoveryId);if(!recovery)return;
    const merged=appendStudioComposerRecovery({text:draftTextRef.current[id]??'',actions:draftActionsRef.current[id]??[]},recovery);
    if(!merged){setChatError(id,t('unsentActionLimit'));return;}
    setText(merged.text,id);setChatActions(merged.actions,id);dismissRecovery(id,recoveryId);inputRef.current?.focus();
  };
  const run = async () => {
    if (archived || !chat || controlsBusy || uploadLock.current || !configured || selectedId.current!==chat.id) return;
    const id=chat.id,source=latestWorkspace.current?.conversations.find(item=>item.id===id)??chat;
    const input=draftTextRef.current[id]??text,actions=normalizeStudioComposerActions(draftActionsRef.current[id]??selectedActions);
    const issue=agentDraftAttachmentIssue(source.draftAttachments);if(issue){setChatError(id,t(issue.key));return;}
    if(!input.trim()&&!actions.length&&!source.draftAttachments.length)return;
    const flight=composerInteractions.current.beginSend(id);if(!flight)return;
    const attachmentIds=source.draftAttachments.map(item=>item.id);
    const before=source.messages.filter(item=>item.role==='user').length;
    setText('',id);setChatActions([],id);const clearedRevision=composerInteractions.current.revision(id);
    setChatError(id,'');setBusy(true);scrollFollower.current?.latest();
    const recover=async(message:string)=>{
      let confirmedUsers:number|undefined;
      try {const fresh=await window.naiDesktop.getAgentWorkspace();confirmedUsers=fresh.conversations.find(item=>item.id===id)?.messages.filter(item=>item.role==='user').length;}
      catch {/* Unknown admission must never automatically repopulate a retry. */}
      const observedUsers=latestWorkspace.current?.conversations.find(item=>item.id===id)?.messages.filter(item=>item.role==='user').length;
      const decision=studioSendRecoveryDecision({beforeUsers:before,observedUsers,confirmedUsers,clearedRevision,currentRevision:composerInteractions.current.revision(id)});
      if(decision==='restore'){setText(input,id);setChatActions(actions,id);}
      else if(decision==='retain'&&(input||actions.length))updateRecovery(id,[...(recoveryRef.current[id]??[]),{id:flight.id,text:input,actions}]);
      setChatError(id,message);
    };
    try {const result=await window.naiDesktop.sendAgentMessage({conversationId:id,text:input.trim(),actions,attachmentIds});if(!result.ok)await recover(result.message??t('statusError'));}
    catch(reason){await recover(String(reason));}
    finally {if(composerInteractions.current.finish(flight))setBusy(false);}
  };
  const beginUpload=(id:string)=>{
    if(uploadLock.current){setChatError(id,t('attachmentImportBusy'));return;}
    const flight=composerInteractions.current.beginUpload(id);if(!flight)return;
    uploadLock.current=true;setUploading(true);setChatError(id,'');return flight;
  };
  const finishUpload=(flight:StudioComposerFlight)=>{if(composerInteractions.current.finish(flight)){uploadLock.current=false;setUploading(false);}};
  const refreshImportedWorkspace=async(id:string)=>{
    const value=await window.naiDesktop.getAgentWorkspace(),selected=selectedId.current;
    // A late import may update its origin's files, never pull a different chat
    // back into view if selection changed outside these disabled controls.
    updateWorkspace(selected&&selected!==id&&value.conversations.some(item=>item.id===selected)?{...value,selectedConversationId:selected}:value);
  };
  const importAttachments = async (sourcePaths?: string[]) => {
    if (archived || !chat) return;
    const id=chat.id,flight=beginUpload(id);if(!flight)return;
    try {
      const result=await window.naiDesktop.importAgentFiles(id,sourcePaths);
      if(result.cancelled)return;
      if(!result.ok){setChatError(id,result.message??t('statusError'));return;}
      await refreshImportedWorkspace(id);
    } catch(reason){setChatError(id,String(reason));}
    finally {finishUpload(flight);}
  };
  const importDataForChat=async(id:string,files:File[]|Array<{name:string;bytes:Uint8Array}>)=>{
    if(!files.length)return;
    if(files.length>64)throw Error(t('attachmentLimit'));
    let total=0;const inputs:Array<{name:string;bytes:Uint8Array}>=[];
    for(const file of files){const isFile=typeof (file as File).arrayBuffer==='function';const size=isFile?(file as File).size:(file as {bytes:Uint8Array}).bytes.length;total+=size;if(!size||size>48*1024*1024||total>192*1024*1024)throw Error(t('attachmentLimit'));inputs.push({name:file.name||'clipboard.png',bytes:isFile?new Uint8Array(await (file as File).arrayBuffer()):(file as {bytes:Uint8Array}).bytes});}
    const result=await window.naiDesktop.importAgentFileData(id,inputs);if(!result.ok)throw Error(result.message??t('statusError'));
    await refreshImportedWorkspace(id);
  };
  const importFileData=async(files:File[]|Array<{name:string;bytes:Uint8Array}>)=>{
    if(archived||!chat||!files.length)return;
    const id=chat.id,flight=beginUpload(id);if(!flight)return;
    try{await importDataForChat(id,files);}catch(reason){setChatError(id,String(reason));}finally{finishUpload(flight);}
  };
  const importClipboardFiles=async(imagesOnly=false)=>{
    if(archived||!chat)return;
    const id=chat.id,flight=beginUpload(id);if(!flight)return;
    try{
      const files=await (imagesOnly ? window.naiDesktop.readClipboardImageFiles() : window.naiDesktop.readAgentClipboardFiles());
      if (!files.length && imagesOnly) {setChatError(id,t('pasteImageEmpty'));return;}
      await importDataForChat(id,files);
    } catch(reason){setChatError(id,String(reason));}finally{finishUpload(flight);}
  };
  const compact = async () => {
    if (archived || !chat || controlsBusy || !configured) return;
    setCompacting(true); setError('');
    try {
      const result = await window.naiDesktop.compactAgentConversation(chat.id);
      if (!result.ok) setError(result.message ?? t('statusError'));
      updateWorkspace(await window.naiDesktop.getAgentWorkspace());
    } catch (reason) { setError(String(reason)); }
    finally { setCompacting(false); }
  };
  const chooseModel = async (id: string) => {
    setSaving(true);
    try { const selected=selectedModels.find(m=>m.id===id);if(!selected)return;for(const [key,value] of Object.entries(selectedAgentModelPatch(selected)))await window.naiDesktop.setSetting(key as keyof AppSettings,value as never); await refreshSettings(); setModelPickerOpen(false); }
    catch (reason) { setError(String(reason)); }
    finally { setSaving(false); }
  };
  const openSettings = () => { setProviderPreset(inferAgentProviderPreset(settings?.agentApiProtocol??'openai-compatible',settings?.agentApiBaseUrl??'')); setModelDraft({ agentApiProtocol: settings?.agentApiProtocol ?? 'openai-compatible', agentApiBaseUrl: settings?.agentApiBaseUrl ?? '', agentApiModel: settings?.agentApiModel ?? '', agentApiKey: settings?.agentApiKey ?? '', agentVisionEnabled: settings?.agentVisionEnabled !== false, agentProviderName: settings?.agentProviderName, agentContextWindow: settings?.agentContextWindow, agentMaxOutputTokens: settings?.agentMaxOutputTokens,agentReasoningEffort:settings?.agentReasoningEffort??"auto",savedAgentModels:[...normalizeSavedAgentModels(settings?.savedAgentModels).filter(m=>m.providerKey!==agentProviderKey(settings!)),...selectedModels],language:settings?.language }); setConfigError(''); setSettingsOpen(true); };
  const saveModel = async () => {
    if (saving) return;
    if (!validStudioModelConfig(String(modelDraft.agentApiBaseUrl ?? ''), String(modelDraft.agentApiModel ?? ''))) { setConfigError(t('configInvalid')); return; }
    setSaving(true); setConfigError('');
    try {
      for (const [key, value] of Object.entries({...modelDraft,...(normalizeSavedAgentModels(modelDraft.savedAgentModels).find(m=>m.providerKey===agentProviderKey(modelDraft as AppSettings)&&m.id===modelDraft.agentApiModel)?selectedAgentModelPatch(normalizeSavedAgentModels(modelDraft.savedAgentModels).find(m=>m.providerKey===agentProviderKey(modelDraft as AppSettings)&&m.id===modelDraft.agentApiModel)!):{})})) await window.naiDesktop.setSetting(key as keyof AppSettings, value as never);
      await refreshSettings(); setSettingsOpen(false); setError('');
    } catch (reason) { setConfigError(String(reason)); }
    finally { setSaving(false); }
  };
  const respond = async (response: 'once' | 'reject', revise = false) => {
    if (!pending || answering) return;
    setAnswering(true);
    try {
      const result = await window.naiDesktop.respondAgentPermission(pending.id, response);
      if (!result.ok) setError(result.message ?? t('statusError'));
      else { setPermissions((current) => current.filter((item) => item.id !== pending.id)); if (revise) prefill(t('changePlanDraft')); }
    } catch (reason) { setError(String(reason)); }
    finally { setAnswering(false); }
  };
  const openSource = async (value: string) => {
    const url = studioSourceUrl(value);
    if (!url) {setError(t('blockedSources'));return;}
    try { await window.naiDesktop.openExternal(url); } catch (reason) {setError(String(reason));}
  };
  const copy = async (value: string, id: string) => {
    try { await navigator.clipboard.writeText(value); setCopied(id); }
    catch (reason) { setError(String(reason)); }
  };
  const plan = (value: Record<string, unknown>, actions = false) => <section className={`pi-plan ${actions ? 'pi-plan-pending' : ''}`} aria-label={t('planTitle')}>
    <header><LuSparkles aria-hidden/><strong>{t('planTitle')}</strong>{actions && <span>{t('statusPending')}</span>}</header>
    <div className="pi-plan-body">
    {(actions || 'estimatedAnlas' in value) && <p className="pi-cost">{typeof value.estimatedAnlas === 'number' ? t('estimatedCost',String(value.estimatedAnlas)) : t('unknownCost')}</p>}
    <dl>{[['model',value.model],['size',value.width && value.height ? `${value.width} × ${value.height}` : undefined],['effort',value.effort],['steps',value.steps],['count',value.count]].filter(([,v])=>v!==undefined).map(([key,v])=><div key={String(key)}><dt>{key==='effort' ? effortText(settings?.language).title : t(String(key))}</dt><dd>{String(v)}</dd></div>)}</dl>
    {value.positivePrompt != null && <div className="pi-plan-prompt"><span>{t('prompt')}</span><p>{String(value.positivePrompt)}</p></div>}
    {actions && <><p>{t('confirmationHint')}</p><p className="pi-cost">{t('paidWarning')}</p></>}</div>
    {actions && <footer><button disabled={answering} onClick={()=>void respond('reject')}>{t('cancel')}</button><button disabled={answering} onClick={()=>void respond('reject',true)}><LuPencil/>{t('changePlan')}</button><button className="pi-primary" disabled={answering} onClick={()=>void respond('once')}><LuCheck/>{t('confirm')}</button></footer>}
  </section>;
  const handleRetryDraft = (messageId: string) => {
    const index = chat?.messages.findIndex((item) => item.id === messageId) ?? -1;
    const request = chat?.messages.slice(0, index).reverse().find((item) => item.role === 'user');
    if (request) {
      prefill(request.content);
      setChatActions(request.actions ?? []);
    }
  };
  const lastMessageId = chat?.messages.at(-1)?.id;
  const renderMessage = (message: AgentMessage) => <PiAgentMessageRow
    key={message.id}
    message={message}
    language={settings?.language}
    promptTemplates={settings?.promptTemplates}
    controlsBusy={controlsBusy}
    copiedId={copied}
    hidePreparedPlan={Boolean(pending && message.id === lastMessageId)}
    t={t}
    renderPlan={plan}
    onRetryDraft={handleRetryDraft}
    onCopy={(value, id) => void copy(value, id)}
    onOpenSource={(url) => void openSource(url)}
    onPreviewImage={setImage}
    onReattach={() => void importAttachments()}
    onContinueImage={(item) => { prefill(t('continueImageDraft')); void importAttachments([item.filePath]); }}
    onEditRequest={(content, actions) => { prefill(content); setChatActions(actions ?? []); }}
  />;
  const meter = studioContextMeter(chat?.context);
  const chatListMotion=useStudioRegionMotion(archivedView);
  const chats = workspace?.conversations.filter(item=>!!item.archivedAt===archivedView).filter((item)=>item.title.toLocaleLowerCase().includes(search.toLocaleLowerCase())) ?? [];

  const changeArchived = async (id: string, value: boolean) => {
    if (navigationBusy) return;
    try {const result=await window.naiDesktop.setAgentConversationArchived(id,value);if(result.ok){updateWorkspace(result.workspace);if(!value)setArchivedView(false);}else setError(result.message??t('statusError'));}catch(reason){setError(String(reason));}
  };
  const deleteChat=async(item:AgentConversation)=>{
    if(navigationBusy||['running','waiting-permission'].includes(item.status))return;
    if(!await confirmAction(t('deleteChatConfirm',item.title),t('deleteChat'),undefined,undefined,{confirm:t('deleteChat'),cancel:t('cancel')}))return;
    await mutateChat(window.naiDesktop.deleteAgentConversation(item.id));
  };
  const rowAction = (item: AgentConversation, action: string) => {if(action==='rename'){setChatName(item.title);setChatAction(item);}else if(action==='delete')void deleteChat(item);else void changeArchived(item.id,action==='archive');};

  return <div className={`pi-agent${sidebarOpen?' has-left-pane':''}${resourcesOpen?' has-right-pane':''}`}>
    <div id="pi-conversations-pane" className="pi-pane-slot pi-pane-left" {...disclosureAttributes(sidebarOpen)} onKeyDown={event=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();setSidebarOpen(false);leftToggle.current?.focus();}}}>
    {sidebarPresent&&<aside id="pi-conversations" className="pi-sidebar is-open" aria-label={t('chats')}>
      <button disabled={navigationBusy} title={navigationBusy?t('busySwitch'):undefined} onClick={()=>{setArchivedView(false);void mutateChat(window.naiDesktop.createAgentConversation(t('newChat')))}}><LuPlus/>{t('newChat')}</button>
      <label className="pi-search"><LuSearch aria-hidden/><input aria-label={t('searchChats')} placeholder={t('searchChats')} value={search} onChange={(event)=>setSearch(event.target.value)}/></label>
      <div className="pi-chat-scope" aria-label={t('chats')}><button aria-pressed={!archivedView} onClick={()=>setArchivedView(false)}><LuMessageSquare/>{t('activeChats')}</button><button aria-pressed={archivedView} onClick={()=>setArchivedView(true)}><LuArchive/>{t('archivedChats')}</button></div>
      <nav ref={chatListMotion}>{chats.map(item=><div className={`pi-chat-row${item.id===chat?.id?' is-active':''}`} key={item.id}><button className="pi-chat-select" aria-current={item.id===chat?.id?'page':undefined} disabled={navigationBusy} title={navigationBusy?t('busySwitch'):item.title} onClick={()=>void mutateChat(window.naiDesktop.selectAgentConversation(item.id))}>{item.archivedAt?<LuArchive/>:<LuMessageSquare/>}<span>{item.title}</span></button><SelectMenu value="" minMenuWidth={148} ariaLabel={`${t('chatActions')}: ${item.title}`} label={<LuEllipsis/>} className="pi-chat-more" popoverClassName="pi-chat-menu" disabled={navigationBusy} options={[{value:'rename',label:t('rename'),icon:<LuPencil/>},item.archivedAt?{value:'restore',label:t('restoreChat'),icon:<LuArchiveRestore/>}:{value:'archive',label:t('archiveChat'),icon:<LuArchive/>},{value:'delete',label:t('deleteChat'),icon:<LuTrash2/>,disabled:['running','waiting-permission'].includes(item.status)}]} onChange={action=>rowAction(item,action)}/></div>)}{!chats.length&&<p>{t(archivedView?'noArchivedChats':'noChats')}</p>}</nav>
      <div className="pi-sidebar-footer"><span className={`pi-model-dot ${configured?'is-ready':''}`}/><span role="status">{pending?t('statusPending'):running?t('statusRunning'):t(configured?'ready':'missingModel')}</span><button className="pi-icon" disabled={controlsBusy} aria-label={t('modelSettings')} title={t('modelSettings')} onClick={openSettings}><LuSettings/></button></div>
    </aside>}
    </div>
    {sidebarOpen && <button className="pi-sidebar-scrim" aria-label={t('close')} onClick={()=>{setSidebarOpen(false);leftToggle.current?.focus()}}/>}
    <button ref={leftToggle} className="pi-side-toggle pi-left-toggle" aria-label={t(sidebarOpen?'collapseChats':'expandChats')} title={t(sidebarOpen?'collapseChats':'expandChats')} aria-expanded={sidebarOpen} aria-controls="pi-conversations-pane" onClick={()=>{if(window.innerWidth<=1100)setResourcesOpen(false);setSidebarOpen(!sidebarOpen)}}>{sidebarOpen?<LuPanelLeftClose/>:<LuPanelLeftOpen/>}</button>
    <section className="pi-main">
      {!configured && !loading && !archived && <div className="pi-setup"><div><strong>{t('missingModel')}</strong><p>{t('setupBody')}</p></div><button className="pi-primary" onClick={openSettings}>{t('setup')}</button></div>}
      {archived&&<div className="pi-archive-banner"><LuArchive/><span>{t('archivedReadOnly')}</span><button disabled={controlsBusy} onClick={()=>chat&&void changeArchived(chat.id,false)}><LuArchiveRestore/>{t('restoreChat')}</button></div>}
      <div className="pi-transcript-wrap"><main className="pi-transcript" tabIndex={0} ref={transcript} aria-label={t('chats')} onWheel={event=>{if(event.deltaY<0)scrollFollower.current?.intentUp();}} onTouchStart={event=>{touchY.current=event.touches[0]?.clientY;}} onTouchMove={event=>{const y=event.touches[0]?.clientY;if(y!==undefined&&touchY.current!==undefined&&y>touchY.current)scrollFollower.current?.intentUp();touchY.current=y;}} onPointerDown={event=>{if(event.target===event.currentTarget)scrollFollower.current?.intentUp();}} onKeyDown={event=>{if(event.target===event.currentTarget&&['ArrowUp','PageUp','Home'].includes(event.key))scrollFollower.current?.intentUp();}} onScroll={()=>{const el=transcript.current;if(el&&!el.querySelector(".pi-empty")){scrollFollower.current?.scrolled();if(chat)readingPositions.current[chat.id]={top:el.scrollTop,following:following.current};}}}>
        <div className="pi-transcript-content">{loading ? <p role="status">{t('statusRunning')}</p> : !chat?.messages.length && <div className="pi-empty"><LuSparkles className="pi-empty-icon"/><h3>{t('heroTitle')}</h3><p>{t('heroBody')}</p><div className="pi-starters"><button onClick={()=>prefill(t('quickSettingsDraft'))}><LuSettings/>{t('quickSettings')}</button><button onClick={()=>prefill(t('quickPromptDraft'))}><LuPencil/>{t('quickPrompt')}</button><button onClick={()=>{prefill(t('quickReferenceDraft'));void importAttachments()}}><LuImage/>{t('quickReference')}</button></div></div>}
        {chat?.messages.filter(item=>item.role!=='system').map(renderMessage)}

        {pendingQuestion&&<AgentQuestionCards key={pendingQuestion.id} request={pendingQuestion} language={settings?.language} onRespond={async response=>{
          const result=await window.naiDesktop.respondAgentQuestion?.(response)??{ok:false};
          if(!result.ok)setQuestions(await window.naiDesktop.getAgentPendingQuestions?.()??[]);
          return result;
        }}/>}
        {running&&!pending&&!pendingQuestion && <div className="pi-working" role="status"><span className="pi-pulse"/><span>{t('workingBody')}</span></div>}
      </div></main>{away&&!!chat?.messages.length&&<button className="pi-latest" onClick={()=>{scrollFollower.current?.latest()}}><LuArrowDown/>{t('latest')}</button>}</div>
      {pending && <div className="pi-decision-tray" aria-label={t("decisionArea")}>{pending.type==='langbai_generate_image'?plan(pending.metadata??{},true):<section className="pi-plan"><header><strong>{t('confirmTool',pending.title)}</strong></header><div className="pi-plan-body"><p>{t('confirmationHint')}</p>{pending.metadata?.positivePrompt!=null&&<p>{String(pending.metadata.positivePrompt)}</p>}{Boolean(pending.metadata?.paid)&&<p className="pi-cost">{typeof pending.metadata?.estimatedAnlas==='number'?t('estimatedCost',String(pending.metadata.estimatedAnlas)):t('unknownCost')} {t('paidWarning')}</p>}<details><summary>{t('details')}</summary><pre>{JSON.stringify(pending.metadata,null,2)}</pre></details></div><footer><button disabled={answering} onClick={()=>void respond('reject')}>{t('cancel')}</button><button className="pi-primary" disabled={answering} onClick={()=>void respond('once')}>{t('confirm')}</button></footer></section>}</div>}
      {error && <div role="alert" className="pi-notice pi-notice-error pi-global-error"><span>{error}</span><button className="pi-icon" aria-label={t('close')} onClick={()=>{if(chat)setChatError(chat.id,'');else setError('');}}><LuX/></button></div>}
      <div className={`pi-compose-area${dragging?' is-file-dragging':''}`} onDragOver={e=>{if(Array.from(e.dataTransfer.types).includes('Files')){e.preventDefault();const accepts=!archived&&!!chat&&!uploadLock.current;e.dataTransfer.dropEffect=accepts?'copy':'none';setDragging(accepts);}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setDragging(false);}} onDrop={e=>{setDragging(false);if(Array.from(e.dataTransfer.types).includes('Files')){e.preventDefault();void importFileData(Array.from(e.dataTransfer.files));}}}>
        {uploading&&<p role="status">{t('uploadingAttachments')}</p>}{running&&!!chat?.draftAttachments.length&&<small>{t('nextMessageAttachments')}</small>}
        {!!chat?.draftAttachments.length&&<p className="pi-draft-attachment-count" role="status" aria-live="polite">{pageUi(settings?.language).attachments} · {chat.draftAttachments.length}</p>}
        {!!chat?.draftAttachments.some(item=>item.kind==='image') && <div className="pi-attachments" aria-label={pageUi(settings?.language).attachments}>{chat.draftAttachments.filter(item=>item.kind==='image').map(item=><div key={item.id}>{item.kind==='image'&&item.fileUrl?<button className="pi-thumb" onClick={()=>setImage(item)} aria-label={t('preview')}><img src={item.fileUrl} alt={item.name}/></button>:<AgentAttachmentIcon kind={item.kind}/>}<span title={item.name}>{item.name}</span><button type="button" className="pi-icon" disabled={archived||uploading} aria-label={t('removeAttachment')+": "+item.name} onClick={()=>void mutateChat(window.naiDesktop.deleteAgentAttachment(chat.id,item.id))}><LuX/></button></div>)}</div>}
        <AgentFileAttachments attachments={chat?.draftAttachments??[]} language={settings?.language} mode="draft" disabled={archived||uploading} onRemove={id=>{if(chat)void mutateChat(window.naiDesktop.deleteAgentAttachment(chat.id,id));}}/>
        {draftIssue&&<p className="pi-notice" role="status" data-agent-draft-issue>{t(draftIssue.key)}</p>}
        {chat&&currentRecoveries.map(recovery=><section className="pi-send-recovery" key={recovery.id} aria-label={t('unsentDraftTitle')}><strong>{t('unsentDraftTitle')}</strong><p>{t('unsentDraftHint')}</p>{recovery.text&&<pre>{recovery.text}</pre>}{!!recovery.actions.length&&<div className="pi-selected-actions">{recovery.actions.map((action,index)=><span key={index}>{studioComposerActionLabel(action,settings?.language,settings?.promptTemplates)}</span>)}</div>}<div><button type="button" onClick={()=>appendRecovery(chat.id,recovery.id)}>{t('appendUnsentDraft')}</button><button type="button" disabled={!recovery.text} onClick={()=>void copy(recovery.text,`recovery-${chat.id}-${recovery.id}`)}>{t(copied===`recovery-${chat.id}-${recovery.id}`?'copied':'copyUnsentDraft')}</button><button type="button" onClick={()=>dismissRecovery(chat.id,recovery.id)}>{t('dismissUnsentDraft')}</button></div></section>)}
        {!!selectedActions.length&&<div className="pi-selected-actions" aria-label={t('selectedActions')}>{selectedActions.map((action,index)=><span key={index}><LuWrench aria-hidden/><span>{studioComposerActionLabel(action,settings?.language,settings?.promptTemplates)}</span><button className="pi-icon" disabled={archived||controlsBusy} aria-label={`${t('removeAction')}: ${studioComposerActionLabel(action,settings?.language,settings?.promptTemplates)}`} onClick={()=>setChatActions(selectedActions.filter((_,i)=>i!==index))}><LuX/></button></span>)}</div>}
        <div className="pi-composer-shell" style={{height:effectiveComposerHeight}}>
        <div className="pi-composer-grip" role="separator" tabIndex={0} aria-orientation="horizontal" aria-label={t('resizeComposer')} title={t('resizeComposer')} aria-valuemin={108} aria-valuemax={Math.round(resizeMax())} aria-valuenow={effectiveComposerHeight} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);resizePress.current={y:e.clientY,height:effectiveComposerHeight};}} onPointerMove={e=>{const start=resizePress.current;if(start)resizeComposer(start.height+start.y-e.clientY);}} onPointerUp={()=>{resizePress.current=null;}} onPointerCancel={()=>{resizePress.current=null;}} onLostPointerCapture={()=>{resizePress.current=null;}} onKeyDown={e=>{if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();resizeComposer(e.key==='Home'?108:e.key==='End'?resizeMax():effectiveComposerHeight+(e.key==='ArrowUp'?16:-16));}}}><span/></div>
        <div className="pi-composer"><button className="pi-icon" disabled={archived||!chat||uploading} aria-label={t('addAttachment')} onClick={()=>void importAttachments()}><LuPlus/></button><button type="button" className="pi-icon" title={t('pasteImage')} aria-label={t('pasteImage')} disabled={archived||!chat||uploading} onClick={()=>void importClipboardFiles(true)}><LuClipboardPaste/></button><textarea data-agent-composer-paste readOnly={archived} onPaste={event=>{const paste=agentComposerClipboard(event.clipboardData);if(paste.kind==='text')return;if(paste.kind==='files'){event.preventDefault();void importFileData(paste.files);}else if(!archived&&chat){void importClipboardFiles();}}} ref={inputRef} aria-label={t('compose')} title={t('sendHint')} value={text} rows={1} onChange={event=>setText(event.target.value)} placeholder={t(archived?'archivedReadOnly':'hint')} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing&&event.nativeEvent.keyCode!==229){event.preventDefault();void run()}}}/>{running?<button className="pi-icon pi-stop" aria-label={t('stop')} onClick={()=>chat&&void window.naiDesktop.abortAgentMessage(chat.id)}><LuSquare/></button>:<button className="pi-primary pi-icon" aria-label={t('send')} disabled={archived||uploading||controlsBusy||!!draftIssue||!configured||(!text.trim()&&!selectedActions.length&&!chat?.draftAttachments.length)} onClick={()=>void run()}><LuArrowUp/></button>}</div><div className="pi-compose-meta">
          <div className="pi-execution-modes" role="group" aria-label={t('approvalMode')}><button disabled={archived||controlsBusy||!chat} aria-pressed={sessionOptions.approvalMode==='confirm'} title={t('confirmModeHint')} onClick={()=>void saveOptions({studioApprovalMode:'confirm'})}><LuShieldCheck/>{t('confirmMode')}</button><button className={sessionOptions.approvalMode==='auto'?'pi-full-auto':''} disabled={archived||controlsBusy||!chat} aria-pressed={sessionOptions.approvalMode==='auto'} title={t('autoModeHint')} onClick={()=>void saveOptions({studioApprovalMode:'auto'})}><LuZap/>{t('autoMode')}</button></div>
          <button className="pi-option-toggle" disabled={archived||controlsBusy||!chat} aria-pressed={sessionOptions.webSearchEnabled} title={t('webToggleHint')} onClick={()=>void saveOptions({studioWebSearchEnabled:!sessionOptions.webSearchEnabled})}><LuSearch/>{t('webQuery')}</button>
          <button className="pi-option-toggle" disabled={archived||controlsBusy||!chat} aria-pressed={sessionOptions.templateEnabled} title={t('presetSwitchHint')} onClick={()=>void saveOptions({studioTemplateEnabled:!sessionOptions.templateEnabled})}><LuFileText/>{t('presetToggle')}</button>
          {supportsNAIMediumEffort(imageModel) && <><button ref={effortAnchor} className="pi-option-toggle" disabled={archived||controlsBusy} aria-expanded={effortOpen} aria-label={effortText(settings?.language).title} onClick={()=>setEffortOpen(value=>!value)}>Effort · {imageEffort==='medium'?'Medium':'High'}<LuChevronDown aria-hidden/></button>{effortOpen&&<AnchoredPopover anchor={effortAnchor} onClose={closeEffort} label={effortText(settings?.language).title}><fieldset disabled={archived||controlsBusy} className="pi-image-effort"><EffortControl model={imageModel} value={imageEffort??'high'} language={settings?.language} onChange={effort=>setImageParam('effort',effort)}/></fieldset></AnchoredPopover>}</>}
          {sessionOptions.approvalMode==='auto'&&<small className="pi-auto-note" role="status">{t('autoCostNote')}</small>}
          <button className="pi-model-chip" disabled={controlsBusy} onClick={()=>setModelPickerOpen(true)} title={t('modelSettings')}><span className={`pi-model-dot ${configured?'is-ready':''}`}/><span>{settings?.agentApiModel||t('missingModel')}</span><LuChevronDown aria-hidden/></button><button ref={contextRef} className="pi-context-trigger" aria-expanded={contextOpen} aria-label={t('context')} onClick={()=>setContextOpen(value=>!value)} title={`${t('context')} · ${meter.used.toLocaleString()} / ${meter.limit.toLocaleString()} ${t(meter.estimated?'tokensEstimated':'tokensReported')}`}><LuGauge aria-hidden/><span>{Math.round(meter.percent)}%</span></button>{contextOpen&&<AnchoredPopover anchor={contextRef} onClose={closeContext} label={t('context')}><div className="pi-context-panel-content"><p>{t('context')} · {meter.used.toLocaleString()} / {meter.limit.toLocaleString()} {t(meter.estimated?'tokensEstimated':'tokensReported')}</p><progress className={chat?.context.danger?'is-danger':undefined} aria-label={t('context')} max={100} value={meter.percent}/><div className="pi-context-controls"><button disabled={archived||controlsBusy||!configured||!chat?.messages.length} onClick={()=>void compact()}>{t(compacting?'statusRunning':'compactNow')}</button><label><input type="checkbox" disabled={controlsBusy} checked={settings?.agentAutoCompact===true} onChange={async event=>{try{await window.naiDesktop.setSetting('agentAutoCompact',event.target.checked);await refreshSettings()}catch(reason){setError(String(reason))}}}/>{t('autoCompact')}</label><label>{t('compactThreshold')}<SelectMenuCompat aria-label={t('compactThreshold')} disabled={controlsBusy} value={clampCompactThreshold(settings?.agentAutoCompactThreshold)} onChange={async event=>{try{await window.naiDesktop.setSetting('agentAutoCompactThreshold',Number(event.target.value));await refreshSettings()}catch(reason){setError(String(reason))}}}>{Array.from(new Set([0.5,0.7,0.8,0.88,0.9,0.95,clampCompactThreshold(settings?.agentAutoCompactThreshold)])).sort((a,b)=>a-b).map(value=><option key={value} value={value}>{Math.round(value*100)}%</option>)}</SelectMenuCompat></label><small>{t('compactHint')}</small></div>{chat?.lastSummary&&<pre>{chat.lastSummary}</pre>}</div></AnchoredPopover>}</div>
        </div>
      </div>
    </section>
    <button ref={rightToggle} className="pi-side-toggle pi-right-toggle" aria-label={t(resourcesOpen?'collapseResources':'expandResources')} title={t(resourcesOpen?'collapseResources':'expandResources')} aria-expanded={resourcesOpen} aria-controls="pi-creative-resources-pane" onClick={()=>{if(window.innerWidth<=1100)setSidebarOpen(false);setResourcesOpen(!resourcesOpen)}}>{resourcesOpen?<LuPanelRightClose/>:<LuPanelRightOpen/>}</button>
    {resourcesOpen&&<button className="pi-resource-scrim" aria-label={t('close')} onClick={()=>{setResourcesOpen(false);rightToggle.current?.focus()}}/>}
    <div id="pi-creative-resources-pane" className="pi-pane-slot pi-pane-right" {...disclosureAttributes(resourcesOpen)} onKeyDown={event=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();setResourcesOpen(false);rightToggle.current?.focus();}}}>
    {resourcesPresent&&<AgentResourcePanel tab={resourceTab} onTab={setResourceTab} workspace={workspace} chat={chat} language={settings?.language} disabled={archived||controlsBusy||!chat} onChange={patch=>void saveOptions(patch)} onImport={kind=>void importResources(kind)} onSkillToggle={(skill,enabled)=>{void mutateChat(window.naiDesktop.upsertAgentSkill({...skill,enabled}));}}/> }
    </div>
    {modelPickerOpen&&<AgentDialog title={t('modelSettings')} close={()=>{if(!saving)setModelPickerOpen(false)}}><div className="pi-model-list">{selectedModels.map(model=><button disabled={saving||controlsBusy} key={model.id} aria-pressed={model.id===settings?.agentApiModel} onClick={()=>void chooseModel(model.id)}><LuBot aria-hidden/><span>{model.displayName}</span>{model.id===settings?.agentApiModel&&<LuCheck aria-hidden/>}<small>{model.contextWindow.toLocaleString()} · {t('reasoning_'+model.reasoningEffort)}</small></button>)}</div><footer><button disabled={saving||controlsBusy} onClick={()=>{setModelPickerOpen(false);openSettings()}}><LuSettings/>{t('advancedSettings')}</button></footer></AgentDialog>}
    {settingsOpen&&<AgentDialog title={t('modelSettings')} close={()=>{if(!saving)setSettingsOpen(false)}}><p>{t('configureHint')}</p><p className="pi-notice">{t('imageApi')}</p><label>{t('providerPreset')}<SelectMenu ariaLabel={t('providerPreset')} popoverClassName="pi-provider-menu" disabled={saving} value={providerPreset} options={[{value:'',label:t('selectProvider'),icon:<LuNetwork/>},...AGENT_PROVIDER_PRESETS.map(preset=>({value:preset.id,label:preset.label,icon:providerIcon(preset.id)}))]} onChange={id=>{const preset=AGENT_PROVIDER_PRESETS.find(item=>item.id===id);setProviderPreset(id);if(preset)setModelDraft({...modelDraft,agentApiProtocol:preset.protocol,agentApiBaseUrl:preset.baseUrl,agentApiModel:preset.model,agentProviderName:preset.providerName,agentContextWindow:preset.contextWindow,agentMaxOutputTokens:preset.maxOutputTokens,agentVisionEnabled:preset.vision,agentApiKey:''})}}/></label><label>{t('apiAddress')}<input autoFocus placeholder="https://your-provider.example/v1" value={modelDraft.agentApiBaseUrl??''} onChange={e=>setModelDraft({...modelDraft,agentApiBaseUrl:e.target.value})}/></label><label>{t('modelId')}<input value={modelDraft.agentApiModel??''} onChange={e=>setModelDraft({...modelDraft,agentApiModel:e.target.value})}/></label><label>{t('apiKey')}<input type="password" autoComplete="off" value={modelDraft.agentApiKey??''} onChange={e=>setModelDraft({...modelDraft,agentApiKey:e.target.value})}/></label><AgentModelCollection draft={modelDraft} disabled={saving} onChange={patch=>setModelDraft(current=>({...current,...patch}))}/><details><summary>{t('details')}</summary><label>{t('protocol')}<SelectMenu ariaLabel={t('protocol')} popoverClassName="pi-provider-menu" disabled={saving} value={modelDraft.agentApiProtocol??'openai-compatible'} options={[{value:'openai-compatible',label:'OpenAI Chat Completions',icon:providerIcon('openai')},{value:'openai-responses',label:'OpenAI Responses',icon:providerIcon('openai')},{value:'anthropic-messages',label:'Anthropic Messages',icon:providerIcon('anthropic')},{value:'google-gemini',label:'Google Gemini',icon:providerIcon('gemini')}]} onChange={protocol=>setModelDraft({...modelDraft,agentApiProtocol:protocol as AppSettings['agentApiProtocol']})}/></label><label className="pi-check"><input type="checkbox" checked={modelDraft.agentVisionEnabled!==false} onChange={e=>setModelDraft({...modelDraft,agentVisionEnabled:e.target.checked})}/>{t('imageAnalysis')}</label></details>{configError&&<p role="alert" className="pi-error">{configError}</p>}<footer><button disabled={saving} onClick={()=>setSettingsOpen(false)}>{t('cancel')}</button><button className="pi-primary" disabled={saving} onClick={()=>void saveModel()}>{t(saving?'saveBusy':'save')}</button></footer></AgentDialog>}
    {chatAction&&<AgentDialog title={t('rename')} close={()=>setChatAction(undefined)}><label>{t('chatName')}<input autoFocus value={chatName} maxLength={100} onChange={e=>setChatName(e.target.value)}/></label><footer><button onClick={()=>setChatAction(undefined)}>{t('cancel')}</button><button className="pi-primary" disabled={!chatName.trim()||navigationBusy} onClick={()=>{void mutateChat(window.naiDesktop.renameAgentConversation(chatAction.id,chatName.trim()));setChatAction(undefined)}}>{t('save')}</button></footer></AgentDialog>}
    {image?.fileUrl&&<AppPortal><div className="tavern-image-lightbox" role="dialog" aria-modal="true" aria-label={t('preview')}><button className="tavern-image-lightbox-close" aria-label={t('close')} onClick={()=>setImage(undefined)}><LuX/></button><PreviewImageViewer images={[{src:image.fileUrl,alt:image.name}]} index={0} onIndex={()=>{}} showNavigation={false} onBackgroundClick={()=>setImage(undefined)}/></div></AppPortal>}
  </div>;
}
