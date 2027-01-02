import { naiEnhancePreset, NAI_ENHANCE_PRESETS } from "./nai-enhance";
import { balanceUiText, safeRelayRechargeUrl } from "./balance-error";
import {selectPromptSkillTemplate} from './prompt-skill';
import type {ModePromptTemplates} from './types';
import {CONVERT_SYSTEM_PROMPTS,SCOPED_REVERSE_SYSTEM_PROMPTS} from './data/prompt-templates';
import {V45_CONVERT_SYSTEM_PROMPTS,V45_SCOPED_REVERSE_SYSTEM_PROMPTS} from './data/prompt-templates-v45';
import type {PromptSkillVersion,ReversePromptTemplateVersion} from './types';
import {v5Text} from './comic/v5-copy';
import {promptMetrics} from '../shared/v5-prompt-options';
import { pageUi } from "./desktop-page-ui";
import {settingsSearchText,matchSettingsSection} from "./settings-search";
import TagPackSettings from "./TagPackSettings";
import { windowTrayText } from "./window-tray-text";
import {FilePicker} from './components/FilePicker';
import {TemplateLibraryPanel, templateLibraryCopy} from './features/settings/TemplateLibraryPanel';
import {ComicPromptComposer} from './comic/ComicPromptComposer';
import {ConvertedHistoryRestoreButton} from './components/ConvertedHistoryRestoreButton';
import {RelayRetryRow, StationPriceCard} from "./components/StationPanels";
import { anlasBillingDisplay, visibleAnlasQuote, type ScopedAnlasQuote } from "./anlas-billing";
import { McpServerSettings } from "./components/McpServerSettings";
import { estimateOpusImages, estimateOpusUsagePercent } from "./anlas";
import { EffortControl, effortText } from "./components/EffortControl";
import {TypographySettings} from './components/TypographySettings';
import {useGlobalTypography} from './global-typography';
import { useDesktopLayout, setDesktopLayout, desktopLayoutLabels } from "./shell/desktop-layout";
import { DesktopLayoutUpdatePrompt } from "./shell/DesktopLayoutUpdatePrompt";
import { ReleaseNotesModal } from "./components/ReleaseNotesModal";
import {
  getCurrentReleaseNotes,
  loadLastSeenReleaseVersion,
  releaseNotesLabels,
  saveLastSeenReleaseVersion,
  shouldShowReleaseNotes,
} from "./release-notes";
import { HistoryRailControls as ClassicHistoryRailControls, HistoryRailPane as ClassicHistoryRailPane } from "./components/ClassicHistoryRail";
import { AppMenuBar, AppTitleBar } from "./app/AppChrome";
import AppTabBar from "./app/AppTabBar";
import { HistoryRailControls, HistoryRailPane } from './components/HistoryRailControls';
import { HISTORY_MIN_WIDTH } from './workspace-history';
import {QuickCards,quickCopy} from './QuickCards';
import {TranslationPreview} from './components/TranslationPreview';
import {TRANSLATION_LANGUAGES,translationEditorText,normalizeTranslationPreference,translationText} from './translation';
import {favoritesText} from './favorites-text';
import {McpToolSettings} from './components/McpTools';
import {CapsuleTagBrowser} from './components/CapsuleTagBrowser';
import {CompatibleImageSettingsCard,CompatibleGenerationPanel} from './components/CompatibleImages';
import {InpaintEngineSwitch,OpenAIImageEditSettingsCard,OpenAIInpaintControls,OpenAIInpaintRunButton} from './components/OpenAIImageEdit';
import { NaiAccountManager } from './components/NaiAccountManager';
import {FilePathDialog} from './components/FilePathDialog';
import {HistoryItemMenu} from './components/HistoryItemMenu';
import {PROMPT_OPTIMIZE_TEMPLATE, PROMPT_CUSTOM_TEMPLATE, PROMPT_OPTIMIZE_TEMPLATE_V2, PROMPT_CUSTOM_TEMPLATE_V2} from "./data/prompt-edit-templates";
import {workflowText} from './workflow-text';
import {inpaintSizePlan} from './inpaint-size';
import {resolvePromptSizeSlot} from './prompt-size-slot';
import {InpaintSizeControls} from './components/InpaintSizeControls';
import './interaction-refinement.css';
import './typography.css';
import {ImageFavoriteButton} from './components/ImageFavoriteButton';
import {useStudioRegionMotion} from './use-studio-motion';
import {InpaintPromptSource} from './components/InpaintPromptSource';
import {PromptWeightPanel} from './components/PromptWeightPanel';
import {takeRequestedSettingsSection} from './prompt-ui-settings';
import {PromptToolbarArrangement,promptAction,promptToolExtraLabel,type PromptToolbarAction} from './components/PromptToolbarArrangement';
import {FindInPrompt,PromptFindButton} from './components/FindInPrompt';
import {SlidingPromptToolbar,PromptResizeHandle} from './components/PromptEditorChrome';
import {PromptAssistant} from './components/PromptAssistant';
import {PromptSkillControls} from './components/PromptSkillControls';
import {skillVersionForModel} from './prompt-skill-settings';
import {resolvePromptAssistantMode} from './prompt-assistant';
import {usePromptHistory} from './use-prompt-history';
import {promptEditorText} from './prompt-editor-text';
import type {PromptEditRequest} from './prompt-assistant';
import './prompt-editor.css';
import './workbench-controls.css';
import {CompactIconButton,FurryModeSwitch,ResolutionPicker,CapsuleEditor} from "./components/CompactPromptControls";
import {useFeatureText} from "./feature-i18n";
import {localizeStoreMessage} from './store-i18n';
import {CompletionSoundSettings} from "./components/CompletionSoundSettings";
import {appendStylePrompt} from "./tavern/style-draw";
import styleLabels from "../shared/style-library-ui.json";
import StyleLibrary, { confirmStyleGroupDeletion } from "./StyleLibrary";
import {sortStyles, styleCoverIndex} from "./style-library";
import {StylePromptComposer} from "./components/StylePromptComposer";
import {StylePromptHorizontalInput} from "./components/StylePromptHorizontalInput";
import {
  PreciseStrengthPresets,
  loadPreciseStrengthPresets,
  normalizePreciseStrengthPresets,
  savePreciseStrengthPresets,
} from "./components/PreciseStrengthPresets";
import {
  parseStylePromptSegments,
  removePresetFromStylePrompt,
  styleComposerCopy,
} from "./style-prompt-segments";
import {countStyleUse} from "./style-library-client";
import { planUpscale } from "./upscale-plan";
import { maxNAIEnhanceSize } from "./nai-dimensions";
import {parseVibeFile, exportVibeFile, vibeFileLabels, validateVibeModel} from "./vibe-file";
import {resolveCanvasImage} from "./canvas-preview";
import {imageStageNavigation, imageStageContainsPoint} from "./image-stage-navigation";
import {useDisclosurePresence, disclosureAttributes} from "./components/disclosure-motion";
import {AutomaticComparisonControl} from './components/AutomaticComparisonControl';
import {normalizeAutomaticComparison} from './automatic-comparison';
import {normalizeCharacterCaptions} from "./character-presets";
import {AnimatedCollapse, CharacterPositionBackdrop, CharacterPositionMarker, CharacterEnabledToggle, characterEnabledLabels, characterEditLabels, characterLayoutLabels, loadCharacterCardColumns, saveCharacterCardColumns, useCharacterReorder} from './components/CharacterEditing';
import {PreviewImageViewer, type PreviewImage} from './components/PreviewImageViewer';
import {ImagePreviewDialog} from './components/ImagePreviewDialog';
import {HistoryImagePicker, historyPickerText} from './components/HistoryImagePicker';
import { characterPresetText } from './character-presets';
import { credentialIssueMessage } from "./credential-status";
import { StorageDirectoryInput } from "./components/StorageDirectoryInput";
import { normalizeAppLanguage } from "./i18n";
import { MetadataApplyPanel } from "./MetadataApplyPanel";
import { ImageSaveFeedback } from "./components/ImageSaveFeedback";
import { imagePasteProps } from "./image-paste";
import { lazy, memo, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import clsx from "clsx";
import { format } from "date-fns";
// Keep Tools in deferred chunks. The hub itself is warmed with the other
// top-level screens; its larger children are evaluated progressively during
// idle time instead of all competing with first paint.
const loadToolsHub = () => import("./ToolsHub");
const ToolsHub = lazy(loadToolsHub);
const loadOnlineGalleryPage = () => import("./features/online-gallery/OnlineGalleryPage");
// The Agent surface is platform-neutral; the old Harness/Tavern data is retained
// for migration but no longer owns this tab.
const loadAgentPage = () => import("./PiAgentPage");
const loadInpaintCanvas = () => import("./InpaintCanvas").then((m) => ({ default: m.InpaintCanvas }));
const loadMetadataInspector = () => import("./MetadataInspector");
const OnlineGalleryPage = lazy(loadOnlineGalleryPage);
const AgentPage = lazy(loadAgentPage);
const InpaintCanvas = lazy(loadInpaintCanvas);
const MetadataInspector = lazy(loadMetadataInspector);
import { selectI2IInput, useAppStore } from "./store";
import { fmtCount, wordAtCursor } from "./text-utils";
import {TAG_BROWSE_PAGE_SIZE,TAG_PACK_NAMES,type TagPackLanguage} from "../shared/multilingual-tag-pack-contract";
import {useTagPackRevision} from "./tag-pack-lookup";
import { inspectImageMetadata, parseImageMetaAsync } from "./png-meta";
import { INPAINT_BRUSH_SLIDER_MAX, INPAINT_BRUSH_SLIDER_MIN } from "./inpaint-brush";
import { droppedImagePath, droppedImagePaths, hasDraggedFiles } from "./drag-drop";
import { compactRemoteErrorText } from "./error-message";
import { hydrateArtistFavoriteLibrary } from "./artist-favorite-library";
import { BackupRestoreSettings, checkAutomaticBackup, DataPortabilitySettings } from "./features/settings/DataBackupSettings";
import ResourceDatabaseSettings from "./features/settings/ResourceDatabaseSettings";
import {capsuleTagUnits,capsuleWeightText,capsuleWheelDirection,changeCapsuleWeight} from "./compact-prompt";
import {
  normalizePrompt,
  DEFAULT_NORMALIZE_OPTIONS,
  NORMALIZE_LABELS,
  type NormalizeOptions,
} from "./prompt-normalize";
import { Button, IconText, AppPortal, Toggle, NumberInput, CommittedNumberInput, SliderInput, SecretInput, SelectMenu, SelectMenuCompat } from "./components/ui";
import { RangeInput } from "./components/RangeInput";
import {
  ENHANCE_CFG_STEP,
  MAX_ENHANCE_CFG,
  MIN_ENHANCE_CFG,
  enhanceCfgLabels,
  normalizeEnhanceCfg,
} from "./enhance-cfg";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { confirmAction } from "./components/confirm";
import {RoleBulkEditor} from "./components/RoleBulkEditor";
import {CharacterPresetControls} from './components/CharacterPresetControls';
import {CharacterNameControl} from './components/CharacterNameControl';
import { Icon, type IconName } from "./components/icons";
import { CommandPalette, GenerationProgressLine, LayoutNotice, StudioNavRail, StudioTopBar, useRailCollapsed } from "./shell/StudioShell";
import { DockOrPortal, useDeferredPanelPresence, WorkbenchDockPane, WorkbenchDockProvider } from "./shell/WorkbenchDock";
import { dockText, ensureBaselineWorkspace, useDockStore } from "./shell/dock-state";
import { shellText } from "./shell/shell-text";
import { PanelSectionNav } from "./shell/PanelSectionNav";
import { applyImageParameters } from "./apply-image-parameters";
import {WorksLibrary} from "./components/WorksLibrary";
import {GalleryFavoritesLibrary} from "./components/GalleryFavorites";
import { isActiveTab } from "./app/navigation";
import { QualityPresetControl } from "./components/QualityPresetControl";
import {NegativePromptLibraryControl} from "./NegativePromptLibrary";
import {useResultComparison} from "./use-result-comparison";
import { PositivePromptPresetControl } from "./PositivePromptPresets";
import { PromptChunkControl } from "./PromptChunks";
import ReferencePresetManager, {
  ReferencePresetQuickSaveDialog,
  referencePresetTextFor,
  type QuickPresetSource,
} from "./ReferencePresetManager";
import { isScrollInsideFloatingMenu } from "./floating-menu";
import { decodeSystemPromptFile, importImageSystemPrompt, MAX_SYSTEM_PROMPT_IMPORT_BYTES, SystemPromptImportError } from "./tavern/system-prompt-import";
import { systemPromptImportErrorText, systemPromptImportText } from "./tavern/system-prompt-import-text";
import {
  createDefaultImageTaskPromptPreset,
  imageTaskPromptPresetFromSampler,
  selectedImageTaskPromptPreset,
  type ImageTaskPromptPreset,
} from "./tavern/image-task-preset";
import { desktopUiFormat, desktopUiText, getGeneratePanelText, getLocalizedTabItems, getSettingsSectionText, getSettingsShellText, getTokenGuideText, localizedDesktopOptionLabel, SUPPORTED_APP_LANGUAGES } from "./i18n";
import {
  CAT_COLOR,
  localizedCategoryLabel,
  tagDescription,
} from "./prompt-data";
import {
  APP_NAME,
  APP_VERSION,
  DEFAULT_PARAMS,
  DIRECTOR_TOOLS,
  EMOTION_OPTIONS,
  MAX_NAI_DIRECTOR_INPUT_PIXELS,
  MAX_NAI_SEED,
  MAX_NAI_UPSCALE_OUTPUT_DIMENSION,
  NAI_INPAINT_MODELS,
  NAI_MODELS,
  NAI_SAMPLERS,
  NAI_UC_PRESETS,
  DEFAULT_MODEL_FOR_MODE,
  supportsNAIModelMode,
  isNAIV4PlusModel,
  isNAIV5Model,
  isNAIMediumEffort,
  effectiveNAIEffortParams,
  maxNAICharacterPrompts,
  supportsNAICharacterPrompts,
  supportsNAINoiseScheduleControl,
  supportsNAIPreciseReference,
  supportsNAIVibeTransfer,
  v45VibeModel,
  supportsNAIVariety,
  type AnlasQuoteFeature,
  type ModelMode,
  type AiCallLogEntry,
  type AppSettings,
  type HistoryItem,
  type GenerateParams,
  type PromptTemplate,
  type StylePromptPreset,
  type StylePromptPreviewImage,
  type PreciseReferenceType,
  type PromptVariants,
  type ReversePromptMode,
  type ReversePromptScope,
  type TagSuggestion,
  type TextToolHistoryItem,
  type TextToolJob,
  type TokenStatus,
} from "./types";
import {
  adaptiveNAIImageSize,
  maxNAIDimensionFor,
  NAI_MIN_DIMENSION,
  NAI_DIMENSION_STEP,
  NAI_MAX_PIXEL_AREA,
  resolveNAIEnhanceOutputSize,
  snapNAIDimensionWithinArea,
} from "./nai-dimensions";

const novelAiImageUrl = "https://novelai.net/image";
const DEFAULT_HTTP_PROXY = "http://127.0.0.1:7890";
const DEFAULT_SOCKS_PROXY = "socks5://127.0.0.1:10808";
const appIconUrl = "./icon.png";
const onboardingHeroUrl = "./onboarding-hero.png";
const projectGithubUrl = "https://github.com/2786886095/novelai-image-desktop";
const projectCnbUrl = "https://cnb.cool/langbai-studio/novelai-image-desktop/-/releases/latest";
const rewardWechatUrl = "./about/wechat-reward.jpg";
const rewardAlipayUrl = "./about/alipay-reward.jpg";

function makeStylePresetId() {
  const cryptoId = globalThis.crypto?.randomUUID?.();
  return cryptoId ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function fitSizeWithinPixels(width: number, height: number, maxPixels: number) {
  const pixels = width * height;
  if (!width || !height || pixels <= maxPixels) return { width, height, resized: false };
  const ratio = Math.sqrt(maxPixels / pixels);
  return {
    width: Math.max(1, Math.floor(width * ratio)),
    height: Math.max(1, Math.floor(height * ratio)),
    resized: true,
  };
}

function PromptWeightControls({value,language,onChange}:{value:string;language:unknown;onChange:(next:string)=>void}) {
  const [increase,decrease,hint]=capsuleWeightText(language);
  const data=capsuleTagUnits(value);
  const list=useRef<HTMLDivElement>(null);
  const pending=useRef(value),rendered=useRef(value),write=useRef(onChange);
  if(rendered.current!==value){rendered.current=value;pending.current=value;}
  write.current=onChange;
  const nudge=useCallback((index:number,direction:1|-1)=>{
    const base=pending.current,next=changeCapsuleWeight(base,index,direction);
    if(next!==base){pending.current=next;write.current(next);}
  },[]);
  useEffect(()=>{
    const host=list.current;
    let burst:{index:number;direction:1|-1;last:number;carry:number}|undefined;
    const wheel=(event:WheelEvent)=>{
      const direction=capsuleWheelDirection(event);
      if(!direction||!(event.target instanceof Element))return;
      const label=event.target.closest<HTMLElement>("[data-weight-wheel]");
      const index=label?Number(label.dataset.weightWheel):NaN;
      if(!Number.isInteger(index)||!capsuleTagUnits(pending.current)[index]?.adjustable)return;
      event.preventDefault();
      const now=performance.now(),amount=Math.abs(event.deltaY);
      if(event.deltaMode===0&&amount<24&&burst?.index===index&&burst.direction===direction&&now-burst.last<140){
        burst.carry+=amount;
        if(burst.carry<24)return;
      }
      burst={index,direction,last:now,carry:0};
      nudge(index,direction);
    };
    host?.addEventListener("wheel",wheel,{passive:false});
    return ()=>host?.removeEventListener("wheel",wheel);
  },[nudge]);
  return <div className="weight-editor">
    <div className="weight-editor-hint">{hint}</div>
    <div ref={list} className="weight-tag-list">{data.map((tag,index)=>
      <div key={`${tag.core}:${index}`} className={clsx("weight-tag",tag.weight>1&&"up",tag.weight<1&&"down")}>
        <button type="button" className="weight-btn" disabled={!tag.adjustable} aria-label={decrease} title={decrease} onClick={()=>nudge(index,-1)}><Icon name="minus"/></button>
        <span className="weight-tag-core" data-weight-wheel={index} title={tag.core}>{tag.core}{tag.weight!==1&&<em>×{tag.weight}</em>}</span>
        <button type="button" className="weight-btn" disabled={!tag.adjustable} aria-label={increase} title={increase} onClick={()=>nudge(index,1)}><Icon name="plus"/></button>
      </div>)}</div>
  </div>;
}

// Pixel position of the caret inside a textarea (relative to the textarea's own
// top-left), via a hidden mirror element — used to anchor the autocomplete
// dropdown right under the character being typed instead of at the box bottom.
function caretCoordinates(el: HTMLTextAreaElement, position: number): { top: number; left: number; height: number } {
  const computed = window.getComputedStyle(el);
  const div = document.createElement("div");
  const copyProps = [
    "boxSizing", "width", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
    "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
    "fontStyle", "fontVariant", "fontWeight", "fontStretch", "fontSize", "fontSizeAdjust",
    "lineHeight", "fontFamily", "textAlign", "textTransform", "textIndent", "letterSpacing", "wordSpacing", "tabSize",
  ] as const;
  div.style.position = "absolute";
  div.style.visibility = "hidden";
  div.style.whiteSpace = "pre-wrap";
  div.style.wordWrap = "break-word";
  div.style.overflow = "hidden";
  for (const prop of copyProps) {
    (div.style as unknown as Record<string, string>)[prop] = computed.getPropertyValue(
      prop.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()),
    );
  }
  div.textContent = el.value.slice(0, position);
  const span = document.createElement("span");
  span.textContent = el.value.slice(position) || ".";
  div.appendChild(span);
  document.body.appendChild(div);
  const lineHeight = parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) * 1.3;
  const result = {
    top: span.offsetTop + parseFloat(computed.borderTopWidth || "0"),
    left: span.offsetLeft + parseFloat(computed.borderLeftWidth || "0"),
    height: lineHeight,
  };
  document.body.removeChild(div);
  return result;
}

// ── PromptTextarea: textarea with Danbooru tag autocomplete ───────────────────
const tagLookupCopy = {
  "zh-CN":["离线词库","{count} 条匹配","上一页","下一页","未启用词库：到设置 → 数据与存储下载并启用。","没有匹配的标签","词库读取失败，请重新输入后重试。","正在读取标签…"],
  "zh-TW":["離線詞庫","{count} 筆符合","上一頁","下一頁","尚未啟用詞庫：到設定 → 資料與儲存下載並啟用。","沒有符合的標籤","詞庫讀取失敗，請重新輸入。","正在讀取標籤…"],
  "en-US":["Offline dictionary","{count} matches","Previous","Next","No active dictionary. Download and activate one in Settings → Data & storage.","No matching tags","Could not read the dictionary. Type again to retry.","Loading tags…"],
  "ja-JP":["オフライン辞書","{count} 件","前へ","次へ","設定 → データとストレージで辞書をダウンロードして有効にしてください。","一致するタグがありません","辞書を読み込めません。再入力してください。","タグを読み込み中…"],
  "ko-KR":["오프라인 사전","일치 {count}개","이전","다음","설정 → 데이터 및 저장소에서 사전을 다운로드하고 활성화하세요.","일치하는 태그가 없습니다","사전을 읽을 수 없습니다. 다시 입력하세요.","태그 불러오는 중…"],
} as const;
const tagPageCopy = {
  "zh-CN":["按关联度排序","页码","跳转"],
  "zh-TW":["按關聯度排序","頁碼","跳轉"],
  "en-US":["Sorted by relevance","Page number","Go"],
  "ja-JP":["関連度順","ページ番号","移動"],
  "ko-KR":["관련도순","페이지 번호","이동"],
} as const;
type PromptLookup = {rows:TagSuggestion[];total:number;page:number;language:TagPackLanguage|null;error?:boolean};

function PromptTextarea({
  value,
  onChange,
  model,
  enabled,
  placeholder,
  className,
  readOnly = false,
  hideFindButton = false,
  findToggleRef,
  onFindingChange,
}: {
  value: string;
  readOnly?: boolean;
  onChange: (v: string) => void;
  model: string;
  enabled: boolean;
  placeholder?: string;
  className?: string;
  hideFindButton?: boolean;
  findToggleRef?: React.MutableRefObject<(() => void) | null>;
  onFindingChange?: (finding: boolean) => void;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const activeTab = useAppStore((state) => state.activeTab);
  const [findSeed,setFindSeed]=useState<string|null>(null);
  const tagCopy=tagLookupCopy[normalizeAppLanguage(language)];
  const [relevanceLabel,pageLabel,jumpLabel]=tagPageCopy[normalizeAppLanguage(language)];
  const revision=useTagPackRevision();
  const [result,setResult]=useState<PromptLookup|null>(null);
  const [paging,setPaging]=useState(false);
  const [pageDraft,setPageDraft]=useState<string|null>(null);
  const displayedPage=result ? result.page+1 : 1;
  const pageText=pageDraft??String(displayedPage);
  const suggestions=result?.rows??[];
  const pageCount=Math.max(1,Math.ceil((result?.total??0)/TAG_BROWSE_PAGE_SIZE));
  const requestedPage=/^[0-9]+$/.test(pageText)?Number(pageText):0;
  const validPage=Number.isSafeInteger(requestedPage)&&requestedPage>=1&&requestedPage<=pageCount;
  const [activeIdx, setActiveIdx] = useState(0);
  const listId = useId();
  const composingRef = useRef(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const optionsRef=useRef<HTMLDivElement>(null);
  const pageInputRef=useRef<HTMLInputElement>(null);
  const queryRef=useRef<{text:string;cursor:number;word:string}|null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  const cancelLookup = useCallback(() => {
    requestId.current++;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearSuggestions = useCallback(() => {
    cancelLookup();
    queryRef.current=null;
    setPageDraft(null);
    setResult(null);
    setPaging(false);
  }, [cancelLookup]);

  useEffect(() => cancelLookup, [cancelLookup]);
  useEffect(() => { clearSuggestions(); }, [enabled, model, readOnly, activeTab, revision, clearSuggestions]);

  useLayoutEffect(() => {
    const ta = taRef.current, list = listRef.current;
    if (!ta || !list) return;
    const scrollHost = ta.closest<HTMLElement>(".panel-scroll,.char-body");
    const position = () => {
      const editor = ta.getBoundingClientRect(), bounds = scrollHost?.getBoundingClientRect();
      const clipTop = Math.max(0, (bounds?.top ?? 0) + (scrollHost?.clientTop ?? 0));
      const clipBottom = Math.min(innerHeight, bounds && scrollHost ? bounds.top + scrollHost.clientTop + scrollHost.clientHeight : innerHeight);
      const clipLeft = Math.max(0, (bounds?.left ?? 0) + (scrollHost?.clientLeft ?? 0));
      const clipRight = Math.min(innerWidth, bounds && scrollHost ? bounds.left + scrollHost.clientLeft + scrollHost.clientWidth : innerWidth);
      const left = Math.max(editor.left, clipLeft), width = Math.min(editor.right, clipRight) - left;
      const caret = caretCoordinates(ta, ta.selectionStart);
      const caretTop = editor.top + caret.top - ta.scrollTop, caretBottom = caretTop + caret.height;
      const visibleTop = Math.max(clipTop, editor.top), visibleBottom = Math.min(clipBottom, editor.bottom);
      if (width <= 0 || caretBottom <= visibleTop || caretTop >= visibleBottom ||
          ta.closest("[inert], [aria-hidden=true]")) {
        clearSuggestions();
        return;
      }
      const gap = 6, lineTop = Math.max(visibleTop, caretTop), lineBottom = Math.min(visibleBottom, caretBottom);
      const above = lineTop - clipTop - gap, below = clipBottom - lineBottom - gap;
      list.style.width = `${width}px`;
      const preferredHeight = Math.min(300, (optionsRef.current?.scrollHeight ?? 0) +
        (list.querySelector("nav")?.getBoundingClientRect().height ?? 0) +
        (list.querySelector(".ac-dictionary-label")?.getBoundingClientRect().height ?? 0) + 4);
      const useAbove = below < preferredHeight && above > below;
      const available = useAbove ? above : below;
      if (available < 40) { clearSuggestions(); return; }
      list.style.left = `${left}px`;
      list.style.top = useAbove ? "auto" : `${lineBottom + gap}px`;
      list.style.bottom = useAbove ? `${innerHeight - lineTop + gap}px` : "auto";
      list.style.maxHeight = `${Math.min(300, available)}px`;
      list.style.visibility = "visible";
    };
    const onScroll = (event: Event) => { if (!isScrollInsideFloatingMenu(list, event.target)) position(); };
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !ta.contains(target) && !list.contains(target)) clearSuggestions();
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(ta);
    if (scrollHost) observer.observe(scrollHost);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [result, clearSuggestions]);

  function moveActive(next: number) {
    const index = Math.max(0, Math.min(next, suggestions.length - 1));
    setActiveIdx(index);
    const list = optionsRef.current;
    const item = list?.children[index] as HTMLElement | undefined;
    if (!list || !item) return;
    const top = item.offsetTop, bottom = top + item.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }

  function hasCurrentQuery():boolean {
    const ta=taRef.current,snapshot=queryRef.current;
    return !!(ta&&snapshot&&ta.value===snapshot.text&&ta.selectionStart===snapshot.cursor&&
      (document.activeElement===ta||listRef.current?.contains(document.activeElement)));
  }

  async function fetchPage(page:number) {
    const snapshot=queryRef.current;
    if(!snapshot||!hasCurrentQuery())return;
    const request=++requestId.current;
    if(page!==0||result)setPaging(true);
    try{
      const [data,info]=await Promise.all([
        window.naiDesktop.browseMultilingualTags("all",snapshot.word,page,"relevance"),
        window.naiDesktop.multilingualTagStatus(),
      ]);
      if(request!==requestId.current||!hasCurrentQuery())return;
      setActiveIdx(0);
      setPageDraft(null);
      if(optionsRef.current)optionsRef.current.scrollTop=0;
      setResult({...data,language:info.active});
    }catch{
      if(request===requestId.current&&hasCurrentQuery())setResult({rows:[],page:0,total:0,language:null,error:true});
    }finally{
      if(request===requestId.current)setPaging(false);
    }
  }

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const text=e.target.value,cursor=e.target.selectionStart??text.length;
    onChange(text);clearSuggestions();setActiveIdx(0);
    if(!enabled||readOnly||composingRef.current||findSeed!==null)return;
    const {word}=wordAtCursor(text,cursor);
    if(!word)return;
    queryRef.current={text,cursor,word};
    timerRef.current=setTimeout(()=>{timerRef.current=null;void fetchPage(0);},160);
  }

  function goToPage(delta:number) {
    if(!result||paging)return;
    const page=result.page+delta;
    if(page>=0&&page<pageCount)void fetchPage(page);
  }

  function jumpToPage() {
    if(!result||paging||!validPage)return;
    const ta=taRef.current;
    if(!ta||!hasCurrentQuery()){clearSuggestions();return;}
    if(requestedPage!==displayedPage)void fetchPage(requestedPage-1);
    else setPageDraft(null);
    ta.focus({preventScroll:true});
  }

  function applyTag(tag: string) {
    if(!hasCurrentQuery()){clearSuggestions();return;}
    const ta = taRef.current;
    if (!ta) return;
    const cursor = ta.selectionStart ?? value.length;
    const { start } = wordAtCursor(value, cursor);
    // Extend forward to cover the rest of any partial word
    let end = cursor;
    while (end < value.length && /[\p{L}\p{M}\p{N}_-]/u.test(value[end])) end++;
    const after = value.slice(end).replace(/^\s*,\s*/, "").trimStart();
    const before = value.slice(0, start);
    const newVal = before + tag + ", " + after;
    onChange(newVal);
    clearSuggestions();
    const pos = start + tag.length + 2;
    requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(pos, pos); });
  }

  function closeFinder(){
    setFindSeed(null);taRef.current?.focus({preventScroll:true});
  }
  function openFinder(){
    if(findSeed!==null){taRef.current?.parentElement?.querySelector<HTMLInputElement>('.prompt-find-field input')?.focus();return;}
    const ta=taRef.current;
    clearSuggestions();setFindSeed(ta?ta.value.slice(ta.selectionStart,ta.selectionEnd):'');
  }
  const toggleFinderRef = useRef<() => void>(() => {});
  toggleFinderRef.current = () => {
    if (findSeed !== null) { closeFinder(); return; }
    openFinder();
  };
  useEffect(() => {
    if (!findToggleRef) return;
    const handler = () => toggleFinderRef.current();
    findToggleRef.current = handler;
    return () => {
      if (findToggleRef.current === handler) findToggleRef.current = null;
    };
  }, [findToggleRef]);
  useEffect(() => {
    onFindingChange?.(findSeed !== null);
  }, [findSeed, onFindingChange]);
  useEffect(() => () => {
    onFindingChange?.(false);
  }, [onFindingChange]);
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing || composingRef.current) return;
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==="f"){e.preventDefault();e.stopPropagation();openFinder();return;}
    if(findSeed!==null&&e.key==="Escape"){e.preventDefault();e.stopPropagation();closeFinder();return;}
    if(result&&e.key==="Escape"){e.preventDefault();e.stopPropagation();clearSuggestions();return;}
    if(!suggestions.length)return;
    if(e.altKey&&e.code==="KeyG"&&pageInputRef.current){
      e.preventDefault();e.stopPropagation();
      pageInputRef.current.focus();pageInputRef.current.select();return;
    }
    if(e.key==="PageDown"||e.key==="PageUp"){e.preventDefault();goToPage(e.key==="PageDown"?1:-1);return;}
    if (e.key === "ArrowDown") { e.preventDefault(); moveActive(activeIdx + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveActive(activeIdx - 1); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); applyTag(suggestions[activeIdx].tag); }
  }

  return (
    <div className="prompt-ac-wrap" data-finding={findSeed!==null}>
      {findSeed===null?(!hideFindButton&&<PromptFindButton language={normalizeAppLanguage(language)} onClick={openFinder}/>):<FindInPrompt value={value} seed={findSeed} language={normalizeAppLanguage(language)} editor={taRef} onClose={closeFinder}/>}
      <textarea readOnly={readOnly}
        ref={taRef}
        className={clsx("prompt-box", className)}
        value={value}
        placeholder={placeholder}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        aria-autocomplete={enabled && !readOnly ? "list" : undefined}
        aria-controls={suggestions.length ? listId : undefined}
        aria-keyshortcuts={pageCount>1?"PageUp PageDown Alt+G":undefined}
        aria-activedescendant={suggestions.length ? `${listId}-${activeIdx}` : undefined}
        onCompositionStart={() => {
          composingRef.current = true;
          clearSuggestions();
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          handleChange(event as unknown as React.ChangeEvent<HTMLTextAreaElement>);
        }}
        onBlur={(event) => {
          // Native scrollbar grabs may blur with no related target. Outside
          // pointer presses and actual focus changes still dismiss the list.
          if (event.relatedTarget && !listRef.current?.contains(event.relatedTarget)) clearSuggestions();
          else if (!listRef.current) cancelLookup();
        }}
      />
      {result && (
        <AppPortal><div ref={listRef} className="ac-dropdown ac-full-dictionary" data-ac-total={result.total}
          onBlur={e=>{if(e.relatedTarget&&e.relatedTarget!==taRef.current&&!e.currentTarget.contains(e.relatedTarget))clearSuggestions();}}
          data-in-dialog={Boolean(taRef.current?.closest(".modal-backdrop")) || undefined}>
          <div className="ac-dictionary-label" role="status">
            {result.error?tagCopy[6]:!result.language?tagCopy[4]:`${tagCopy[0]} · ${TAG_PACK_NAMES[result.language]} · ${tagCopy[1].replace("{count}",result.total.toLocaleString(language))}${result.total>1?` · ${relevanceLabel}`:""}`}
          </div>
          {result.language&&!result.rows.length&&<div className="ac-dictionary-label">{tagCopy[5]}</div>}
          {suggestions.length>0&&<div ref={optionsRef} id={listId} className="ac-options" role="listbox" aria-busy={paging}>
          {suggestions.map((s, i) => (
            <button
              key={s.tag}
              id={`${listId}-${i}`}
              type="button"
              role="option"
              aria-selected={i === activeIdx}
              tabIndex={-1}
              className={clsx("ac-item", i === activeIdx && "ac-active")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyTag(s.tag)}
              onMouseMove={() => setActiveIdx(i)}
            >
              <span className="ac-dot" style={{ background: CAT_COLOR[s.category] ?? "#94a3b8" }} />
              <span className="ac-main">
                <span className="ac-tag">{s.tag}</span>
                <span className="ac-desc">{tagDescription(s, language)}</span>
              </span>
              <span className="ac-meta">
                <span>{localizedCategoryLabel(s.category, language)}</span>
                <span>{fmtCount(s.count)}</span>
              </span>
            </button>
          ))}
          </div>}
          {pageCount>1&&<nav className="ac-pagination" aria-label={tagCopy[0]}>
            <button type="button" className="btn secondary" disabled={paging||result.page===0} onMouseDown={e=>e.preventDefault()} onClick={()=>goToPage(-1)}>{tagCopy[2]}</button>
            <span role="status">{paging?tagCopy[7]:`${result.page+1} / ${pageCount}`}</span>
            <div className="ac-jump">
              <input ref={pageInputRef} className="lb-input" type="text" inputMode="numeric" autoComplete="off"
                aria-label={`${pageLabel} (1–${pageCount})`} title={`${pageLabel} (1–${pageCount}) · Alt+G`}
                aria-invalid={pageDraft!==null&&!validPage} readOnly={paging}
                value={pageText}
                onFocus={e=>e.currentTarget.select()}
                onChange={e=>setPageDraft(e.target.value.normalize("NFKC").trim())}
                onKeyDown={e=>{
                  if(e.nativeEvent.isComposing)return;
                  if(e.key==="Enter"){e.preventDefault();e.stopPropagation();jumpToPage();}
                  else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();setPageDraft(null);taRef.current?.focus({preventScroll:true});}
                }} />
              <button type="button" className="btn secondary" disabled={paging||!validPage}
                onMouseDown={e=>e.preventDefault()} onClick={jumpToPage}>{jumpLabel}</button>
            </div>
            <button type="button" className="btn secondary" disabled={paging||result.page+1>=pageCount} onMouseDown={e=>e.preventDefault()} onClick={()=>goToPage(1)}>{tagCopy[3]}</button>
          </nav>}
        </div></AppPortal>
      )}
    </div>
  );
}

// ── Shared UI primitives ──────────────────────────────────────────────────────
// ── Splash ────────────────────────────────────────────────────────────────────
function SplashPage() {
  // Show a custom entrance image when public/splash.png exists; otherwise fall
  // back to the built-in animated orbs. The <img> hides itself on load error.
  const [hasCustom, setHasCustom] = useState(true);
  const language = useAppStore((state) => state.settings?.language);
  const bootError = useAppStore((state) => state.bootError);
  const load = useAppStore((state) => state.load);
  return (
    <div className="splash-page splash-animate">
      {hasCustom && (
        <img
          className="splash-custom"
          src="./splash.png"
          alt=""
          onError={() => setHasCustom(false)}
        />
      )}
      {!hasCustom && (
        <div className="splash-art">
          <div className="splash-orb splash-orb-a" />
          <div className="splash-orb splash-orb-b" />
          <div className="splash-logo-mark">
            <div className="logo-gem" />
            <div className="logo-ring" />
          </div>
        </div>
      )}
      <div className="splash-title">
        <div className="splash-brand">
          <img className="brand-icon-img" src={appIconUrl} alt="" />
          <h1>{APP_NAME}</h1>
        </div>
        <div className="splash-divider" />
        <p className="splash-sub">{desktopUiText(language, "splash.subtitle")}</p>
        <p className="splash-ver">v{APP_VERSION}</p>
        {bootError && (
          <>
            <p className="splash-sub" style={{ color: "var(--danger)" }}>
              {bootError}
            </p>
            <Button variant="primary" onClick={() => void load()}>
              {desktopUiText(language, "splash.retry")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Title bar ─────────────────────────────────────────────────────────────────
function OpusUsageDialog({ onClose }: { onClose: () => void }) {
  const account = useAppStore((state) => state.account);
  const refreshAccount = useAppStore((state) => state.refreshAccount);
  const language = useAppStore((state) => state.settings?.language);
  const [refreshing, setRefreshing] = useState(false);
  const captureMode = new URLSearchParams(window.location.search).get("uiCapture") === "opusUsage";
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const usage = account.opusUsage;
  const remainingPercent = usage ? Math.min(100, Math.max(0, usage.isNegative ? 0 : usage.percent)) : 0;
  const params = useAppStore(state => state.params);
  const remainingImages = estimateOpusImages(params, remainingPercent);
  const refillPercent = usage && usage.timeUntilNextPercent > 0
    ? Math.round((86_400 / usage.timeUntilNextPercent) * 10) / 10
    : 0;
  const refillImages = estimateOpusImages(params, refillPercent);

  const refresh = async () => {
    setRefreshing(true);
    try { await refreshAccount(); } finally { setRefreshing(false); }
  };

  useEffect(() => {
    if (!captureMode) void refresh();
  }, [captureMode]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return <AppPortal>
    <div className="modal-backdrop opus-usage-backdrop" onMouseDown={onClose}>
      <section className="modal opus-usage-dialog" role="dialog" aria-modal="true" aria-labelledby="opus-usage-title" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div>
            <small>NovelAI Diffusion V5</small>
            <h2 id="opus-usage-title">{t("opusUsage.title")}</h2>
          </div>
          <button type="button" aria-label={t("opusUsage.close")} onClick={onClose}><Icon name="close" /></button>
        </header>
        <p>{t("opusUsage.explanation")}</p>
        {usage ? <>
          <div className="opus-usage-metrics" aria-label={f("opusUsage.remaining", { percent: Math.round(remainingPercent * 10) / 10, images: remainingImages })}>
            <div className="opus-usage-metric">
              <span>{t("opusUsage.remainingLabel")}</span>
              <strong>{Math.round(remainingPercent * 10) / 10}%</strong>
            </div>
            <div className="opus-usage-metric">
              <span>{t("opusUsage.estimatedLabel")}</span>
              <strong>{f("opusUsage.compactImages", { images: remainingImages })}</strong>
            </div>
          </div>
          <div className="opus-usage-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={remainingPercent}>
            <div className="opus-usage-fill" style={{ width: `${remainingPercent}%` }} />
            <span className="opus-usage-tick" style={{ left: "25%" }} aria-hidden="true" />
            <span className="opus-usage-tick" style={{ left: "50%" }} aria-hidden="true" />
            <span className="opus-usage-tick" style={{ left: "75%" }} aria-hidden="true" />
          </div>
          {refillPercent > 0 && <p className="opus-usage-refill">{f("opusUsage.refill", { percent: refillPercent, images: refillImages })}</p>}
          {usage.isNegative && <p className="opus-usage-warning">{t("opusUsage.empty")}</p>}
        </> : <p className="opus-usage-warning">{t("opusUsage.unavailable")}</p>}
        <footer>
          <span className={account.stale || !usage ? "stale" : ""}>
            <span className="pulse-dot" />
            {account.stale
              ? t("opusUsage.stale")
              : usage && account.opusUsageUpdatedAt
                ? t("opusUsage.updated")
                : t("opusUsage.unavailable")}
          </span>
          <Button disabled={refreshing} onClick={() => void refresh()}>{refreshing ? "…" : t("opusUsage.refresh")}</Button>
        </footer>
      </section>
    </div>
  </AppPortal>;
}

function QualityAndTransparencyControls({ compact = false }: { compact?: boolean }) {
  const params = useAppStore((state) => state.params);
  const setParam = useAppStore((state) => state.setParam);
  const language = useAppStore((state) => state.settings?.language);
  return (
    <QualityPresetControl
      language={language}
      model={params.model}
      value={params.qualityPreset}
      transparentBackground={params.transparentBackground}
      compact={compact}
      onChange={(value) => setParam("qualityPreset", value)}
      onTransparentChange={(value) => setParam("transparentBackground", value)}
      autoAppendQuotedText={params.autoAppendQuotedText !== false}
      onQuotedTextChange={(value) => setParam("autoAppendQuotedText", value)}
    />
  );
}

// ── Advanced params modal ─────────────────────────────────────────────────────
/** One-line summary of the layered advanced parameters, shown on its button so
 *  the common values are visible without opening the panel. */
function stripSummaryParens(label: string) {
  return label.replace(/\s*[（(][^）)]*[）)]/g, "").trim();
}

function advancedParamsSummary(stored: GenerateParams, language: unknown) {
  const params = effectiveNAIEffortParams(stored);
  const sampler = NAI_SAMPLERS.find((item) => item.value === params.sampler);
  const stepsLabel = stripSummaryParens(desktopUiText(language, "advanced.steps")) || "Steps";
  const samplerLabel = stripSummaryParens(localizedDesktopOptionLabel(language, params.sampler, sampler?.label ?? String(params.sampler)));
  const parts = [
    isNAIMediumEffort(stored) ? "" : `${stepsLabel} ${params.steps}`,
    `CFG ${params.cfgScale}`,
    isNAIMediumEffort(stored) ? "" : samplerLabel,
  ].filter(Boolean);
  return parts.join(" · ");
}

function AdvancedParamsModal({ onClose, closing = false }: { onClose: () => void; closing?: boolean }) {
  const storedParams = useAppStore(state => state.params);
  const inpaintModel = useAppStore(state => state.inpaintModel);
  const isInpaintPanel = useAppStore(state => state.activeTab) === "inpaint";
  const mediumEffort = isNAIMediumEffort({ ...storedParams, model: isInpaintPanel ? inpaintModel : storedParams.model });
  const params = effectiveNAIEffortParams({ ...storedParams, model: isInpaintPanel ? inpaintModel : storedParams.model });
  const setParam = useAppStore((state) => state.setParam);
  const applyParams = useAppStore((state) => state.applyParams);
  const settings = useAppStore((state) => state.settings);
  const t = useCallback((key: string) => desktopUiText(settings?.language, key), [settings?.language]);

  return (
    <DockOrPortal closing={closing}>
      <div className="modal-backdrop">
      <div className="modal advanced-modal">
        <header>
          <h2>{t("advanced.title")}</h2>
          <button aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="advanced-grid">
          {!mediumEffort && <NumberInput label={t("advanced.steps")} value={params.steps} disabled={mediumEffort} min={1} max={50} onChange={(v) => setParam("steps", v)} />}
          <NumberInput label={t("advanced.cfgScale")} value={params.cfgScale} min={1} max={10} step={0.1} onChange={(v) => setParam("cfgScale", Math.min(10, Math.max(1, v)))} />
          {!mediumEffort && <NumberInput label={t("advanced.cfgRescale")} value={params.cfgRescale} disabled={mediumEffort} min={0} max={1} step={0.01} onChange={(v) => setParam("cfgRescale", v)} />}
          {!mediumEffort && <label className="field">
            <span>{t("advanced.sampler")}</span>
            <SelectMenuCompat disabled={mediumEffort} value={params.sampler} onChange={(e) => setParam("sampler", e.target.value as GenerateParams["sampler"])}>
              {NAI_SAMPLERS.map((s) => (
                <option value={s.value} key={s.value}>{localizedDesktopOptionLabel(settings?.language, s.value, s.label)}</option>
              ))}
            </SelectMenuCompat>
          </label>}
          {supportsNAINoiseScheduleControl(params.model) && (
            <label className="field">
              <span>{t("advanced.noiseSchedule")}</span>
              <SelectMenuCompat value={params.noiseSchedule} onChange={(e) => setParam("noiseSchedule", e.target.value)}>
                <option value="native">{localizedDesktopOptionLabel(settings?.language, "native", "Native")}</option>
                <option value="karras">{localizedDesktopOptionLabel(settings?.language, "karras", "Karras")}</option>
                <option value="exponential">{localizedDesktopOptionLabel(settings?.language, "exponential", "Exponential")}</option>
              </SelectMenuCompat>
            </label>
          )}
          {!mediumEffort && <label className="field">
            <span>{t("advanced.ucPreset")}</span>
            <SelectMenuCompat disabled={mediumEffort} value={params.ucPreset} onChange={(e) => setParam("ucPreset", Number(e.target.value) as GenerateParams["ucPreset"])}>
              {NAI_UC_PRESETS.map((p) => (
                <option value={p.value} key={p.value}>{localizedDesktopOptionLabel(settings?.language, p.value, p.label)}</option>
              ))}
            </SelectMenuCompat>
          </label>}
        </div>
        <div className="toggle-list compact">
          <QualityAndTransparencyControls compact />
          {/* SMEA / SMEA Dyn only exist on V3-era models; V4/V4.5/V5 ignore them, so
              we hide the toggles there instead of showing a control with no effect. */}
          {!isNAIV4PlusModel(params.model) && (
            <>
              <Toggle checked={params.smea} onChange={(v) => setParam("smea", v)} label={t("advanced.smea")} description={t("advanced.smeaDesc")} />
              <Toggle checked={params.smeaDyn} onChange={(v) => setParam("smeaDyn", v)} label={t("advanced.smeaDyn")} description={t("advanced.smeaDynDesc")} />
            </>
          )}
        </div>
        <footer>
          <Button
            onClick={() => {
              applyParams({
                steps: DEFAULT_PARAMS.steps,
                cfgScale: DEFAULT_PARAMS.cfgScale,
                cfgRescale: DEFAULT_PARAMS.cfgRescale,
                sampler: DEFAULT_PARAMS.sampler,
                noiseSchedule: DEFAULT_PARAMS.noiseSchedule,
                ucPreset: DEFAULT_PARAMS.ucPreset,
                qualityPreset: DEFAULT_PARAMS.qualityPreset,
                qualityToggle: DEFAULT_PARAMS.qualityToggle,
                transparentBackground: DEFAULT_PARAMS.transparentBackground,
                autoAppendQuotedText: DEFAULT_PARAMS.autoAppendQuotedText,
                smea: DEFAULT_PARAMS.smea,
                smeaDyn: DEFAULT_PARAMS.smeaDyn,
              });
            }}
          >
            <IconText icon="↺">{t("advanced.reset")}</IconText>
          </Button>
          <Button variant="primary" onClick={onClose}>
            <IconText icon="✓">{t("advanced.confirm")}</IconText>
          </Button>
        </footer>
      </div>
      </div>
    </DockOrPortal>
  );
}

// ── Vibe Transfer modal ───────────────────────────────────────────────────────
// The three official precise-reference sizes. Given a source image, recommend the
// one whose aspect ratio is closest (which the main process will scale+pad to),
// and estimate how much black bar that leaves — so the user can pre-resize to
// the recommended size to avoid padding entirely.
const PRECISE_REF_SIZES = [
  { width: 1024, height: 1536 },
  { width: 1472, height: 1472 },
  { width: 1536, height: 1024 },
];
function recommendPreciseSize(w?: number, h?: number) {
  if (!w || !h) return null;
  const aspect = w / h;
  const target = PRECISE_REF_SIZES.reduce(
    (best, c) =>
      Math.abs(c.width / c.height - aspect) < Math.abs(best.width / best.height - aspect) ? c : best,
    PRECISE_REF_SIZES[0],
  );
  const exact = w === target.width && h === target.height;
  const scale = Math.min(target.width / w, target.height / h);
  const padPercent = Math.round((1 - (Math.round(w * scale) * Math.round(h * scale)) / (target.width * target.height)) * 100);
  return { target, exact, padPercent };
}

export function VibeTransferModal({ onClose, focusSection, closing = false }: { onClose: () => void; focusSection?: "vibe" | "precise"; closing?: boolean }) {
  const language = useAppStore((state) => state.settings?.language);
  const storedPreciseStrengthPresets = useAppStore((state) => state.settings?.preciseStrengthPresets);
  const vibeImages = useAppStore((state) => state.vibeImages);
  const addVibeImage = useAppStore((state) => state.addVibeImage);
  const removeVibeImage = useAppStore((state) => state.removeVibeImage);
  const updateVibeImage = useAppStore((state) => state.updateVibeImage);
  const clearVibeImages = useAppStore((state) => state.clearVibeImages);
  const preciseReferences = useAppStore((state) => state.preciseReferences);
  const addPreciseReference = useAppStore((state) => state.addPreciseReference);
  const removePreciseReference = useAppStore((state) => state.removePreciseReference);
  const updatePreciseReference = useAppStore((state) => state.updatePreciseReference);
  const clearPreciseReferences = useAppStore((state) => state.clearPreciseReferences);
  const setToast = useAppStore((state) => state.setToast);
  const model = useAppStore((state) => state.activeTab === "inpaint" ? state.inpaintModel : state.params.model);
  const vf = vibeFileLabels(language);
  const v5 = isNAIV5Model(model);
  const effort = useAppStore(state => state.params.effort);
  const preciseSupported = supportsNAIPreciseReference(model, effort);
  const vibeSupported = supportsNAIVibeTransfer(model);
  const presetText = referencePresetTextFor(language);
  const [showPresetLibrary, setShowPresetLibrary] = useState(false);
  const [quickSaveSource, setQuickSaveSource] = useState<QuickPresetSource | null>(null);
  const [strengthPresets, setStrengthPresets] = useState<number[]>(
    () => loadPreciseStrengthPresets(storedPreciseStrengthPresets),
  );
  useEffect(() => {
    if (Array.isArray(storedPreciseStrengthPresets)) {
      setStrengthPresets(normalizePreciseStrengthPresets(storedPreciseStrengthPresets));
    }
  }, [storedPreciseStrengthPresets]);
  const handleStrengthPresetsChange = useCallback((next: number[]) => {
    const normalized = savePreciseStrengthPresets(next);
    setStrengthPresets(normalized);
    useAppStore.setState((state) => ({
      settings: state.settings ? { ...state.settings, preciseStrengthPresets: normalized } : state.settings,
    }));
    void window.naiDesktop?.setSetting?.("preciseStrengthPresets", normalized)?.catch?.(() => undefined);
  }, []);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("uiPresetPicker") === "1") {
      setShowPresetLibrary(true);
    }
  }, []);

  function switchVibeModel() {
    const state = useAppStore.getState();
    if (state.activeTab === "inpaint") {
      state.setInpaintModel(`${v45VibeModel(state.inpaintModel)}-inpainting`);
    } else {
      state.setParam("model", v45VibeModel(state.params.model));
    }
  }

  function handleVibeFile(file: File, infoExtracted: number, strength: number) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      const base64 = dataUrl.split(",")[1] ?? "";
      addVibeImage({ id: crypto.randomUUID(), previewUrl: dataUrl, base64, infoExtracted, strength });
    };
    reader.readAsDataURL(file);
  }

  async function importVibeFile(file: File) {
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error("Vibe file exceeds 50 MB.");
      const refs = parseVibeFile(await file.text());
      const state = useAppStore.getState();
      if (state.vibeImages.length + refs.length > 16) throw new Error("Vibe: maximum 16 references.");
      useAppStore.setState({vibeImages:[...state.vibeImages,...refs.map(ref=>({...ref,id:crypto.randomUUID()}))]});
      setToast(`${vf.loaded} · ${refs.length}`);
    } catch(error) { setToast(String(error instanceof Error ? error.message : error)); }
  }
  function exportVibes() {
    const url=URL.createObjectURL(new Blob([exportVibeFile(vibeImages)],{type:"application/json"}));
    const link=document.createElement("a");link.href=url;link.download="vibes.naiv4vibebundle";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function handlePreciseFile(file: File) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      // Any decodable image is accepted — the main process preprocesses it to the
      // nearest official size (scale-to-fit + black pad), matching NovelAI.
      const probe = new Image();
      probe.onload = () => {
        const base64 = dataUrl.split(",")[1] ?? "";
        addPreciseReference({
          id: crypto.randomUUID(),
          previewUrl: dataUrl,
          base64,
          // Default to character-only: "character&style" copies the reference's
          // rendering style (a prime cause of unwanted texture/halftone bleed when
          // the art style is meant to come from the prompt's artist tags instead).
          type: "character",
          strength: 1,
          fidelity: 1,
          informationExtracted: 1,
          srcWidth: probe.naturalWidth,
          srcHeight: probe.naturalHeight,
        });
      };
      probe.onerror = () => setToast(t("reference.preciseReadFailed"));
      probe.src = dataUrl;
    };
    reader.onerror = () => setToast(t("reference.preciseLoadFailed"));
    reader.readAsDataURL(file);
  }

  const modalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusSection) return;
    const id = requestAnimationFrame(() => {
      const target = modalRef.current?.querySelector<HTMLElement>(`[data-vibe-section="${focusSection}"]`);
      const dock = modalRef.current?.closest<HTMLElement>(".workbench-dock");
      if (target && dock) {
        const offset = target.getBoundingClientRect().top - dock.getBoundingClientRect().top + dock.scrollTop - 8;
        dock.scrollTo({ top: focusSection === "vibe" ? 0 : Math.max(0, offset), behavior: "smooth" });
      } else {
        target?.scrollIntoView({ block: "start", behavior: "smooth" });
      }
    });
    return () => cancelAnimationFrame(id);
  }, [focusSection]);

  return (
    <DockOrPortal closing={closing}>
      <div className="modal-backdrop">
      <div ref={modalRef} className="modal vibe-modal">
        <header>
          <h2>{t("reference.title")}</h2>
          <div className="vibe-header-actions">
            <Button className="vibe-open-presets" onClick={() => setShowPresetLibrary(true)}>{presetText.open}</Button>
            <button aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
          </div>
        </header>
        <div className="vibe-body">
          <h3 className="vibe-section-title" data-vibe-section="vibe">
            {t("reference.vibeTitle")}
            {!vibeSupported && <span className="vibe-hint">{t("reference.vibeUnsupportedV5")}</span>}
          </h3>
          {!vibeSupported && <Button variant="secondary" onClick={switchVibeModel}>
            {t("reference.switchVibeModel")}
          </Button>}
          {vibeImages.length === 0 && <p className="vibe-empty">{t("reference.emptyVibe")}</p>}
          {vibeImages.map((img) => (
            <div className="vibe-row" key={img.id}>
              {img.previewUrl ? <img src={img.previewUrl} className="vibe-thumb" alt={t("reference.thumbAlt")} /> : <span className="vibe-thumb">{vf.encoded}</span>}
              <div className="vibe-row-sliders">
                {img.name && <strong>{img.name}</strong>}
                {img.encodings?.length ? <p>{[...new Set(img.encodings.map(e=>e.model))].join(", ")}</p> : null}
                {(() => {try {validateVibeModel(img,model);return null;} catch {return <p role="alert">{vf.mismatch}{img.encodings?.map(e=>`${e.model} (${e.infoExtracted})`).join(", ")}</p>;}})()}
                <fieldset disabled={!img.base64} style={{border:0,padding:0,margin:0}} className="reference-control">
                  <SliderInput
                    label={t("reference.infoExtracted")}
                    value={img.infoExtracted}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(v) => updateVibeImage(img.id, { infoExtracted: v })}
                  />
                  <p>{t("reference.infoExtractedHelp")}</p>
                </fieldset>
                <div className="reference-control">
                  <SliderInput
                    editable
                    label={t("reference.strength")}
                    value={img.strength}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(v) => updateVibeImage(img.id, { strength: v })}
                  />
                  <p>{t("reference.vibeStrengthHelp")}</p>
                </div>
              </div>
              {img.base64 && !img.encodings?.length && <button className="vibe-save-preset" title={presetText.quickSave} onClick={() => setQuickSaveSource({ kind: "vibe", previewUrl: img.previewUrl, base64: img.base64, infoExtracted: img.infoExtracted, strength: img.strength })}>
                <Icon name="star" />
              </button>}
              <button className="vibe-remove" title={t("reference.remove")} onClick={() => removeVibeImage(img.id)}>
                <Icon name="close" />
              </button>
            </div>
          ))}

          <h3 className="vibe-section-title" data-vibe-section="precise">
            {t("reference.preciseTitle")}
            {!preciseSupported && <span className="vibe-hint">{t(isNAIMediumEffort({model, effort}) && !model.endsWith("-inpainting") ? "reference.preciseMedium" : "reference.preciseUnsupported")}</span>}
          </h3>
          <p className="vibe-hint">{t("reference.preciseHint")}</p>
          {preciseReferences.length === 0 && <p className="vibe-empty">{t("reference.emptyPrecise")}</p>}
          {preciseReferences.map((ref) => (
            <div className="vibe-row precise-reference-row" key={ref.id}>
              <img src={ref.previewUrl} className="vibe-thumb" alt={t("reference.preciseAlt")} />
              <div className="vibe-row-sliders">
                <label className="field">
                  <span>{t("reference.type")}</span>
                  <SelectMenuCompat
                    value={ref.type === "character_mainoutfit" ? "character" : ref.type === "character&style_anyoutfit" ? "character&style" : ref.type}
                    onChange={(e) => updatePreciseReference(ref.id, { type: e.target.value as PreciseReferenceType })}
                  >
                    {(["character", "style", "character&style", ...(v5 || ref.type === "costume" ? ["costume"] : [])] as PreciseReferenceType[]).map((type) => (
                      <option key={type} value={type}>{t(`reference.type.${type}`)}</option>
                    ))}
                  </SelectMenuCompat>
                  <small className="reference-control-help">{t("reference.typeHelp")}</small>
                </label>
                {v5 && ref.type.startsWith("character") && <label className="reference-outfit-toggle">
                  <input type="checkbox" checked={ref.type === "character_mainoutfit" || ref.type === "character&style"}
                    onChange={e => updatePreciseReference(ref.id, { type: ref.type.startsWith("character&style")
                      ? (e.target.checked ? "character&style" : "character&style_anyoutfit")
                      : (e.target.checked ? "character_mainoutfit" : "character") })} />
                  {t("reference.type.preferSameOutfit")}
                </label>}
                <div className="reference-control">
                  <PreciseStrengthPresets
                    label={t("reference.preciseStrength")}
                    value={ref.strength}
                    min={0}
                    max={v5 ? 5 : 1}
                    step={0.01}
                    helpText={t("reference.preciseStrengthHelp")}
                    language={language}
                    presets={strengthPresets}
                    onChange={(v) => updatePreciseReference(ref.id, { strength: v })}
                    onPresetsChange={handleStrengthPresetsChange}
                  />
                </div>
                {!v5 && <div className="reference-control">
                  <SliderInput
                    label={t("reference.fidelity")}
                    value={ref.fidelity}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(v) => updatePreciseReference(ref.id, { fidelity: v })}
                  />
                  <p>{t("reference.fidelityHelp")}</p>
                </div>}
                {(() => {
                  if (v5) return null;
                  const rec = recommendPreciseSize(ref.srcWidth, ref.srcHeight);
                  if (!rec) return null;
                  return (
                    <p className={clsx("precise-size-hint", rec.exact && "ok")}>
                      {f("reference.recommendedSize", {
                        source: `${ref.srcWidth}×${ref.srcHeight}`,
                        target: `${rec.target.width}×${rec.target.height}`,
                      })}
                      {rec.exact
                        ? t("reference.sizeExact")
                        : f("reference.sizePadded", { pad: rec.padPercent })}
                    </p>
                  );
                })()}
              </div>
              <button className="vibe-save-preset" title={presetText.quickSave} onClick={() => setQuickSaveSource({ kind: "precise", previewUrl: ref.previewUrl, base64: ref.base64, preciseType: ref.type, strength: ref.strength, fidelity: ref.fidelity, informationExtracted: ref.informationExtracted ?? 1, width: ref.srcWidth, height: ref.srcHeight })}>
                <Icon name="star" />
              </button>
              <button className="vibe-remove" title={t("reference.remove")} onClick={() => removePreciseReference(ref.id)}>
                <Icon name="close" />
              </button>
            </div>
          ))}

          <div className="vibe-add-row">
            <FilePicker compact className="vibe-add-btn" buttonLabel={vf.load} accept=".json,.naiv4vibe,.naiv4vibebundle" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void importVibeFile(file);}} />
            <Button disabled={!vibeImages.length} onClick={exportVibes}>{vf.save}</Button>
            <FilePicker compact className="vibe-add-btn" buttonLabel={<IconText icon="+">{t("reference.addVibe")}</IconText>}
              accept="image/png,image/jpeg,image/webp"
              disabled={!vibeSupported}
              onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) { handleVibeFile(f, 1, 1); e.target.value = ""; }
                }}
            />
            <FilePicker compact className="vibe-add-btn" directoryMemoryKey="preciseReference" dialogTitle={t("reference.addPrecise")} buttonLabel={<IconText icon="+">{t("reference.addPrecise")}</IconText>}
              accept="image/png,image/jpeg,image/webp"
              onPickError={() => setToast(t("reference.preciseLoadFailed"))}
              disabled={!preciseSupported}
              onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) { handlePreciseFile(f); e.target.value = ""; }
                }}
            />
          </div>
        </div>
        <footer>
          <Button onClick={() => { clearVibeImages(); clearPreciseReferences(); }}>
            <IconText icon="⌧">{t("reference.clearAll")}</IconText>
          </Button>
          <Button variant="primary" onClick={onClose}>
            <IconText icon="✓">{t("reference.done")}</IconText>
          </Button>
        </footer>
      </div>
      </div>
      {showPresetLibrary && (
        <ReferencePresetManager
          modal
          onBack={() => setShowPresetLibrary(false)}
          onApplied={() => setShowPresetLibrary(false)}
        />
      )}
      {quickSaveSource && (
        <ReferencePresetQuickSaveDialog
          source={quickSaveSource}
          onClose={() => setQuickSaveSource(null)}
        />
      )}
    </DockOrPortal>
  );
}

/** Each mounted editor owns one character field, including history and async previews. */
function CharacterPromptEditor({id, field, model, placeholder, label, onAutoComplete, extras}: {
  id: string; field: "prompt" | "negativePrompt"; model: string; placeholder: string; label: string;
  onAutoComplete: () => Promise<void>;
  extras: (value: string, apply: (value: string) => void) => PromptToolbarAction[];
}) {
  const settings = useAppStore(state => state.settings);
  const value = useAppStore(state => state.charCaptions.find(c => c.id === id)?.[field] ?? "");
  const language = settings?.language;
  const text = getGeneratePanelText(language).prompt;
  const editorText = promptEditorText(language);
  const t = (key: string) => desktopUiText(language, key);
  const [more, setMore] = useState(false);
  const [finding, setFinding] = useState(false);
  const findToggleRef = useRef<(() => void) | null>(null);
  const [tool, setTool] = useState<"translation" | "optimize" | "custom" | "weights" | "capsule" | "normalize" | null>(null);
  const [backup, setBackup] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const context = JSON.stringify([id, field, model]);
  const history = usePromptHistory(value, next => useAppStore.getState().updateCharCaption(id, {[field]: next}), context);
  const weights = useMemo(() => capsuleTagUnits(value), [value]);
  const assistantMode = resolvePromptAssistantMode(settings);
  const assistantVersion = settings?.promptAssistantTemplateVersion ?? settings?.convertPromptTemplateVersion ?? "v5";
  const assistantEdition = skillVersionForModel(settings?.promptAssistantSkillVersion, assistantVersion);
  const close = () => setTool(null);
  function applyIfCurrent(next: string, expected: string) {
    const current = useAppStore.getState().charCaptions.find(caption => caption.id === id);
    if (!current || (current[field] ?? "") !== expected) {
      useAppStore.getState().setToast(editorText.stale);
      return false;
    }
    history.commit(next);
    return true;
  }
  function addTag(tag: string) {
    const prefix = value.trim().replace(/,\s*$/, "");
    history.commit(prefix ? prefix + ", " + tag + ", " : tag + ", ");
  }
  return <><div className="prompt-editor character-prompt-editor" data-external-find="true" data-character-field={field} role="group" aria-label={label}
    onKeyDownCapture={event => {
      if (!event.currentTarget.contains(event.target as Node) || event.nativeEvent.isComposing ||
          !(event.target instanceof HTMLTextAreaElement) || !(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      event.preventDefault(); event.stopPropagation();
      if (key === "y" || event.shiftKey) history.redo(); else history.undo();
    }}>
    <PromptTextarea value={value} model={model} enabled={settings?.autoComplete ?? true} placeholder={placeholder}
      hideFindButton findToggleRef={findToggleRef} onFindingChange={setFinding}
      className="char-prompt" onChange={next => history.commit(next, true)} />
    <SlidingPromptToolbar language={language} onCollapse={() => setMore(false)}>
      <PromptToolbarArrangement scope={field==='prompt'?'character-positive':'character-negative'} language={language} label={editorText.more} toolbarLabel={label + " · " + editorText.more} open={more} onOpenChange={setMore} inDialog
        fixed={<>
          <CompactIconButton label={editorText.undo} icon="undo" disabled={!history.canUndo} onClick={() => history.undo()} />
          <CompactIconButton label={editorText.redo} icon="redo" disabled={!history.canRedo} onClick={() => history.redo()} />
        </>}
        bar={[
          promptAction('translation',translationText(language).title,<CompactIconButton label={translationText(language).title} icon="globe" aria-haspopup="dialog" disabled={!value.trim()} onClick={() => setTool("translation")} />),
          ...(field === "prompt" ? [
            promptAction('optimize',editorText.optimize,<CompactIconButton label={editorText.optimize} icon="wand" aria-haspopup="dialog" disabled={!value.trim()} onClick={() => setTool("optimize")} />),
            promptAction('custom',editorText.custom,<CompactIconButton label={editorText.custom} icon="sparkles" aria-haspopup="dialog" onClick={() => setTool("custom")} />),
          ] : []),
          promptAction('weights',text.weightAdjust,<CompactIconButton label={text.weightAdjust + " (" + weights.length + ")"} icon="sliders" aria-haspopup="dialog" disabled={!weights.length} onClick={() => setTool("weights")} />),
          promptAction('capsule',text.capsuleTitle,<CompactIconButton label={text.capsuleTitle} icon="dice" aria-haspopup="dialog" onClick={() => setTool("capsule")} />),
        ]}
        overflow={[
          ...extras(value,next=>history.commit(next)),
          promptAction('normalize',text.normalize,<CompactIconButton label={text.normalize} icon="sparkles" disabled={!value.trim()} onClick={() => {setMore(false);setTool("normalize");}} />),
          promptAction('autocomplete',(settings?.autoComplete ?? true) ? text.autocompleteOn : text.autocompleteOff,<CompactIconButton label={(settings?.autoComplete ?? true) ? text.autocompleteOn : text.autocompleteOff} icon="bulb" role="switch" aria-checked={settings?.autoComplete ?? true} onClick={() => void onAutoComplete()} />),
          promptAction('restore',text.restore,backup !== null && <CompactIconButton label={text.restore} icon="undo" onClick={() => {history.commit(backup);setBackup(null);}} />),
        ]} />
    </SlidingPromptToolbar>
    <PromptResizeHandle language={language} initialHeight={144} />
    {tool === "translation" && <TranslationPreview currentValue={value} context={context} language={language} onClose={close}
      onApply={(next, expected, expectedContext) => {
        if (expectedContext !== context || !applyIfCurrent(next, expected)) return false;
        setBackup(expected); return true;
      }} />}
    {(tool === "optimize" || tool === "custom") && <PromptAssistant kind={tool} currentValue={value}
      context={JSON.stringify([context, assistantMode, assistantVersion, assistantEdition, settings?.convertPromptTemplatesV2,
        settings?.promptOptimizeTemplateV2, settings?.promptAssistantTemplateV2, settings?.convertPromptTemplates,
        settings?.convertPromptTemplatesV45, settings?.convertSystemPrompt, settings?.promptOptimizeTemplate, settings?.promptAssistantTemplate])}
      mode={assistantMode} version={assistantVersion} edition={assistantEdition} language={language} onClose={close} onApply={applyIfCurrent} />}
    {tool === "weights" && <PromptWeightPanel title={text.weightAdjust} closeLabel={editorText.cancel} onClose={close}>
      <PromptWeightControls value={value} language={language} onChange={next=>history.commit(next)}/>
    </PromptWeightPanel>}
    {tool === "capsule" && <CapsuleEditor title={text.capsuleTitle} value={value} onChange={next => history.commit(next)} onAdd={addTag} onClose={close} language={language}>
      <CapsuleTagBrowser selectedPrompt={value} query={query} onQueryChange={setQuery} onPick={addTag}
        searchPlaceholder={text.capsuleSearchPlaceholder} language={language} />
    </CapsuleEditor>}
    {tool === "normalize" && <PromptNormalizeModal value={value} onClose={close} onApply={next => {
      history.commit(next); close(); useAppStore.getState().setToast(t("prompt.normalizedToast"));
    }} />}
  </div>
  <div className="token-counter character-prompt-footer">
    <div className="token-counter-actions">
      <PromptFindButton
        language={normalizeAppLanguage(language)}
        className={clsx("prompt-footer-btn", "prompt-find-footer-btn", finding && "active")}
        active={finding}
        onClick={() => findToggleRef.current?.()}
      />
      <button
        type="button"
        className="prompt-footer-btn prompt-clear-btn"
        title={text.clearPromptTitle}
        aria-label={text.clearPromptTitle}
        disabled={!value}
        onClick={() => {
          if (!value) return;
          history.commit("");
          useAppStore.getState().setToast(text.clearPromptToast);
        }}
      >
        <Icon name="eraser" />
        <span>{text.clearPrompt}</span>
      </button>
    </div>
  </div></>;
}

// ── Character Captions modal ──────────────────────────────────────────────────
export function CharCaptionsModal({ onClose, closing = false, backdrop }: { onClose: () => void; closing?: boolean; backdrop?: {src: string; width: number; height: number} }) {
  const language = useAppStore((state) => state.settings?.language);
  const settings = useAppStore((state) => state.settings);
  const charCaptions = useAppStore((state) => state.charCaptions);
  const params = useAppStore((state) => state.params);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const setToast = useAppStore((state) => state.setToast);
  const addCharCaption = useAppStore((state) => state.addCharCaption);
  const removeCharCaption = useAppStore((state) => state.removeCharCaption);
  const updateCharCaption = useAppStore((state) => state.updateCharCaption);
  const clearCharCaptions = useAppStore((state) => state.clearCharCaptions);
  const characterModel = useAppStore((state) => state.activeTab === "inpaint" ? state.inpaintModel : state.params.model);
  const supportsCharacters = supportsNAICharacterPrompts(characterModel);
  const maxCharacters = maxNAICharacterPrompts(characterModel);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const setCharCaptions = useAppStore(state=>state.setCharCaptions);
  const reorder = useCharacterReorder(charCaptions, setCharCaptions);
  const inpaintModel = useAppStore(state => state.inpaintModel);
  const activeTab = useAppStore(state => state.activeTab);
  const characterMediumEffort = isNAIMediumEffort({...params,model:activeTab==="inpaint"?inpaintModel:params.model});
  const editText = characterEditLabels(language);
  const enabledText = characterEnabledLabels(language);
  const layoutText = characterLayoutLabels(language);
  const stageRatio = Math.max(1, backdrop?.width ?? params.width) / Math.max(1, backdrop?.height ?? params.height);
  const customPositions = charCaptions.some((caption) => caption.useCoords);
  const [collapsedCharacters, setCollapsedCharacters] = useState<Set<string>>(
    () => new Set(useAppStore.getState().charCaptions.map((caption) => caption.id)),
  );
  const [cardColumns, setCardColumns] = useState<1 | 2>(
    () => loadCharacterCardColumns(settings?.characterCardColumns),
  );
  const prevClosingRef = useRef(closing);
  useLayoutEffect(() => {
    if (prevClosingRef.current && !closing) {
      setCollapsedCharacters(new Set(useAppStore.getState().charCaptions.map((caption) => caption.id)));
    }
    prevClosingRef.current = closing;
  }, [closing]);
  useEffect(() => {
    if (settings?.characterCardColumns === 1 || settings?.characterCardColumns === 2) {
      setCardColumns(settings.characterCardColumns);
    }
  }, [settings?.characterCardColumns]);
  const changeCardColumns = useCallback((next: 1 | 2) => {
    const normalized = saveCharacterCardColumns(next);
    setCardColumns(normalized);
    useAppStore.setState((state) => ({
      settings: state.settings ? { ...state.settings, characterCardColumns: normalized } : state.settings,
    }));
    void window.naiDesktop?.setSetting?.("characterCardColumns", normalized)?.catch?.(() => undefined);
  }, []);
  const effectiveTwoColumn = cardColumns === 2 && !reorder.dragId;
  const toggleCharacterAutoComplete = useCallback(async () => {
    const next = !(settings?.autoComplete ?? true);
    await window.naiDesktop.setSetting("autoComplete", next);
    await refreshSettings();
    setToast(next ? t("prompt.autocompleteOnToast") : t("prompt.autocompleteOffToast"));
  }, [refreshSettings, setToast, settings?.autoComplete, t]);

  const toggleCharacterCollapsed = useCallback((id: string) => {
    setCollapsedCharacters((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const setPositionMode = useCallback((custom: boolean) => {
    setCharCaptions(charCaptions.map(caption=>({...caption,useCoords:custom})));
  }, [charCaptions, setCharCaptions]);

  return (
    <DockOrPortal closing={closing}>
      <div className="modal-backdrop">
      <div className="modal char-modal">
        <header>
          <h2>{t("character.title")}</h2>
          <button aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="char-body">
          <div className="char-top-toolbar">
            <CharacterPresetControls />
            <div className="char-layout-switch" role="group" aria-label={layoutText.group}>
              <button
                type="button"
                className={clsx(cardColumns === 1 && "active")}
                aria-pressed={cardColumns === 1}
                onClick={() => changeCardColumns(1)}
              >
                <svg className="ui-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                <span>{layoutText.single}</span>
              </button>
              <button
                type="button"
                className={clsx(cardColumns === 2 && "active")}
                aria-pressed={cardColumns === 2}
                onClick={() => changeCardColumns(2)}
              >
                <svg className="ui-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect x="2" y="2.5" width="5" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
                  <rect x="9" y="2.5" width="5" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                <span>{layoutText.double}</span>
              </button>
            </div>
          </div>
          {!supportsCharacters && (
            <div className="status-box bad">
              {t("character.unsupported")}
            </div>
          )}
          {supportsCharacters && charCaptions.length > 0 && (
            <section className="char-position-section" aria-label={t("character.positionMode")}>
              <div className="char-position-toolbar">
                <div>
                  <strong>{t("character.positionMode")}</strong>
                  <small>{t("character.positionHint")}</small>
                </div>
                <div className="char-position-mode" role="group" aria-label={t("character.positionMode")}>
                  <button
                    type="button"
                    className={clsx(!customPositions && "active")}
                    aria-pressed={!customPositions}
                    onClick={() => setPositionMode(false)}
                  >
                    {t("character.aiChoice")}
                  </button>
                  <button
                    type="button"
                    className={clsx(customPositions && "active")}
                    aria-pressed={customPositions}
                    onClick={() => setPositionMode(true)}
                  >
                    {t("character.customPosition")}
                  </button>
                </div>
              </div>
              <AnimatedCollapse open={customPositions}>
                <div className="char-position-stage-wrap">
                  <div
                    className="char-position-stage"
                    style={{
                      aspectRatio: stageRatio,
                      width: `min(100%, ${Math.min(560, 390 * stageRatio)}px)`,
                    }}
                    aria-label={t("character.positionCanvas")}
                  >
                    <CharacterPositionBackdrop src={customPositions ? backdrop?.src : undefined}/>
                    <div className="char-position-grid" aria-hidden="true" />
                    {charCaptions.map((caption,index)=>caption.enabled !== false && <CharacterPositionMarker key={caption.id} caption={caption} index={index} label={caption.name?.trim() || f("character.markerLabel",{index:index+1})} onCommit={updateCharCaption}/>)}
                  </div>
                </div>
              </AnimatedCollapse>
            </section>
          )}
          {reorder.slots && <div className="char-reorder-choice" role="status"><span>{editText.changed}</span><Button onClick={reorder.sync}>{editText.sync}</Button><Button onClick={reorder.keep}>{editText.keep}</Button></div>}
          <div data-character-list data-columns={effectiveTwoColumn ? "2" : "1"} className={clsx("char-sort-list", effectiveTwoColumn && "is-two-column", reorder.dragId && "is-dragging")}>
          {charCaptions.map((cc, idx) => {
            const collapsed = Boolean(reorder.dragId) || collapsedCharacters.has(cc.id);
            const contentId = `character-content-${cc.id}`;
            return (
            <div data-character-id={cc.id} className={clsx("char-row", cc.enabled === false && "is-paused", collapsed && "collapsed", effectiveTwoColumn && !collapsed && "is-full-row", reorder.dragId === cc.id && "char-drag-placeholder", reorder.overId === cc.id && "drag-over")} key={cc.id}>
              <div className="char-row-head"><button type="button" className="char-drag-handle" aria-label={`${editText.drag}: ${idx+1}`} disabled={charCaptions.length<2} {...reorder.handle(cc.id)}><span aria-hidden="true">☰</span></button>
                <div className="char-row-title">
                  <CharacterNameControl name={cc.name} fallback={f("character.label",{index:idx+1})} language={language} onSave={name=>updateCharCaption(cc.id,{name})} />
                  <span className="char-row-position-summary">
                    {cc.enabled === false ? enabledText.off : cc.useCoords
                      ? `${t("character.customPosition")} · X ${cc.x.toFixed(2)} · Y ${cc.y.toFixed(2)}`
                      : t("character.aiChoice")}
                  </span>
                </div>
                <div className="char-row-actions">
                  <CharacterEnabledToggle enabled={cc.enabled !== false} label={`${enabledText.label} · ${idx+1}`} onLabel={enabledText.on} offLabel={enabledText.off} onChange={enabled => updateCharCaption(cc.id, {enabled})} />
                  <button
                    type="button"
                    className="char-row-toggle"
                    title={t(collapsed ? "character.expand" : "character.collapse")}
                    aria-expanded={!collapsed}
                    aria-controls={contentId}
                    onClick={() => toggleCharacterCollapsed(cc.id)}
                  >
                    <Icon name="chevronDown" />
                    <span>{t(collapsed ? "character.expand" : "character.collapse")}</span>
                  </button>
                  <Button variant="ghost" title={t("character.delete")} onClick={() => removeCharCaption(cc.id)}>
                    <IconText icon="✕">{t("character.delete")}</IconText>
                  </Button>
                </div>
              </div>
              <AnimatedCollapse open={!collapsed} id={contentId}>
              <div className="char-row-content">
                <span>{t("character.positive")}</span>
                <CharacterPromptEditor id={cc.id} field="prompt" model={characterModel}
                  label={t("character.positive")} placeholder={t("character.placeholder")}
                  onAutoComplete={toggleCharacterAutoComplete}
                  extras={(value, apply) => [
                    promptAction('presets',promptToolExtraLabel(settings?.language,'presets'),<PositivePromptPresetControl compact character={cc} value={value} onApply={apply}
                      onApplyCharacters={captions=>{if(captions.length===1)updateCharCaption(cc.id,captions[0]);else setCharCaptions(normalizeCharacterCaptions(captions));}} />),
                    promptAction('chunks',promptToolExtraLabel(settings?.language,'chunks'),<PromptChunkControl compact value={value} onApply={apply} placement="top-right" />),
                  ]} />
                {!characterMediumEffort && <>
                  <span>{t("character.negative")}</span>
                  <CharacterPromptEditor id={cc.id} field="negativePrompt" model={characterModel}
                    label={t("character.negative")} placeholder={t("character.negativePlaceholder")}
                    onAutoComplete={toggleCharacterAutoComplete}
                    extras={(value, apply) => [promptAction('negative-library',promptToolExtraLabel(settings?.language,'negative-library'),<NegativePromptLibraryControl value={value} onApply={apply} />)]} />
                </>}
                {cc.useCoords && (
                  <div className="char-coords" aria-label={t("character.exactPosition")}>
                    <NumberInput
                      label={t("character.x")}
                      value={cc.x}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(v) => updateCharCaption(cc.id, { x: v })}
                    />
                    <NumberInput
                      label={t("character.y")}
                      value={cc.y}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(v) => updateCharCaption(cc.id, { y: v })}
                    />
                  </div>
                )}
              </div>
              </AnimatedCollapse>
            </div>
            );
          })}
          </div>
          <Button className="full" onClick={addCharCaption} disabled={!supportsCharacters || charCaptions.length >= maxCharacters}>
            <IconText icon="+">{t("character.add")}</IconText>
          </Button>
        </div>
        <footer>
          {supportsCharacters && <RoleBulkEditor current={charCaptions} limit={maxCharacters} apply={setCharCaptions} />}
          <Button onClick={clearCharCaptions}>
            <IconText icon="⌧">{t("character.clear")}</IconText>
          </Button>
          <Button variant="primary" onClick={onClose}>
            <IconText icon="✓">{t("character.done")}</IconText>
          </Button>
        </footer>
      </div>
      </div>
    </DockOrPortal>
  );
}

export function StylePresetImagesModal({
  preset,
  text,
  onImport,
  onDropImages,
  onReplace,
  onDelete,
  onClose,
}: {
  preset: StylePromptPreset;
  text: ReturnType<typeof getGeneratePanelText>["prompt"];
  onImport: () => void;
  onDropImages: (sourcePaths: string[]) => void;
  onReplace: (image: StylePromptPreviewImage, sourcePath?: string) => void;
  onDelete: (image: StylePromptPreviewImage) => void;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<StylePromptPreviewImage | null>(null);
  const [dragging, setDragging] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const images = preset.previewImages ?? [];
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (preview) setPreview(null);
      else onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, preview]);
  return (
    <AppPortal>
      <div className="modal-backdrop" onMouseDown={onClose}>
        <div className="modal style-image-modal" onMouseDown={(event) => event.stopPropagation()}>
          <header>
            <div>
              <h2>{text.stylePresetImageManager}</h2>
              <small>{preset.name} · {images.length}/9</small>
            </div>
            <button type="button" aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
          </header>
          <div
            className={clsx("style-image-modal-body", dragging && "dragging")}
            onDragEnter={(event) => {
              if (!hasDraggedFiles(event.dataTransfer)) return;
              event.preventDefault();
              setDragging(true);
            }}
            onDragOver={(event) => {
              if (!hasDraggedFiles(event.dataTransfer)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
              setDragging(true);
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              setDragging(false);
            }}
            data-image-paste="drop" data-image-paste-multiple="true" tabIndex={0} onDrop={(event) => {
              if (!hasDraggedFiles(event.dataTransfer)) return;
              event.preventDefault();
              setDragging(false);
              const paths = droppedImagePaths(event.dataTransfer, 9 - images.length);
              if (paths.length > 0) onDropImages(paths);
            }}
          >
            {historyOpen ? <HistoryImagePicker onChoose={onDropImages} onClose={()=>setHistoryOpen(false)}/> : images.length === 0 ? (
              <div
                className="style-image-empty"
                role="button"
                tabIndex={0}
                onClick={onImport}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onImport();
                  }
                }}
              >
                <Icon name="palette" />
                <strong>{text.stylePresetNoImages}</strong>
                <span>{text.stylePresetDropImages}</span>
                <span>{text.stylePresetImageHint}</span>
              </div>
            ) : (
              <div className="style-image-grid">
                {images.map((image) => (
                  <article key={image.id}>
                    <button
                      type="button"
                      className="style-image-preview-button"
                      onClick={() => setPreview(image)}
                      title={text.stylePresetImageHint}
                    >
                      <img src={image.fileUrl} alt={`${preset.name} · ${image.name}`} />
                    </button>
                    <small title={image.name}>{image.name}</small>
                    <div>
                      <Button {...imagePasteProps(paths=>onReplace(image,paths[0]))} type="button" variant="secondary" onClick={() => onReplace(image)}>
                        <Icon name="folderOpen" /> {text.stylePresetReplaceImage}
                      </Button>
                      <Button type="button" variant="ghost" onClick={() => onDelete(image)}>
                        <Icon name="trash" /> {text.stylePresetDeleteImage}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            <p>{text.stylePresetImageHint}</p>
          </div>
          <footer>
            <Button disabled={images.length>=9} onClick={()=>setHistoryOpen(v=>!v)}>{historyPickerText(language)[0]}</Button>
            <Button type="button" onClick={onClose}>{t("common.close")}</Button>
            <Button type="button" variant="primary" disabled={images.length >= 9} onClick={onImport}>
              <Icon name="folderOpen" /> {text.stylePresetAddImages}
            </Button>
          </footer>
        </div>
      </div>
      {preview && (
        <div className="style-image-lightbox" role="dialog" aria-modal="true" onClick={event => { if (event.target === event.currentTarget) setPreview(null); }}>
          <button type="button" aria-label={t("common.close")} onClick={() => setPreview(null)}><Icon name="close" /></button>
          <PreviewImageViewer onBackgroundClick={()=>setPreview(null)} images={images.map(item=>({src:item.fileUrl,alt:`${preset.name} · ${item.name}`}))} index={Math.max(0,images.findIndex(item=>item.id===preview.id))} onIndex={index=>setPreview(images[index])}/>
        </div>
      )}
    </AppPortal>
  );
}

interface StylePresetMenuProps {
  menuRef: React.RefObject<HTMLDivElement | null>;
  open: boolean;
  redesign: boolean;
  position: { left: number; top?: number; bottom?: number; width: number; maxHeight?: number };
  stylePromptPresetGroups: readonly string[];
  sortedPresets: readonly StylePromptPreset[];
  language: AppSettings["language"] | undefined;
  selectedGroup: string;
  selectedPresetId: string;
  includedPresetIds: ReadonlySet<string>;
  initialActionId?: string;
  styleComposerUi: ReturnType<typeof styleComposerCopy>;
  placeholderText: string;
  deleteText: string;
  t: (key: string) => string;
  f: (key: string, values: Record<string, unknown>) => string;
  onSelectGroup: (group: string) => void;
  onApplyPreset: (id: string) => void;
  onTogglePreset: (id: string) => void;
  onEditPreset: (preset: StylePromptPreset) => void;
  onMovePreset: (id: string, group: string) => Promise<void>;
  onDeletePreset: (id: string) => Promise<void>;
  onDeleteGroup: (group: string) => void;
  onCreateGroup: () => void;
}

const StylePresetMenu = memo(function StylePresetMenu({
  menuRef,
  open,
  redesign,
  position,
  stylePromptPresetGroups,
  sortedPresets,
  language,
  selectedGroup,
  selectedPresetId,
  includedPresetIds,
  initialActionId = "",
  styleComposerUi,
  placeholderText,
  deleteText,
  t,
  f,
  onSelectGroup,
  onApplyPreset,
  onTogglePreset,
  onEditPreset,
  onMovePreset,
  onDeletePreset,
  onDeleteGroup,
  onCreateGroup,
}: StylePresetMenuProps) {
  const [search, setSearch] = useState("");
  const [actionId, setActionId] = useState(initialActionId);
  const [hoveredId, setHoveredId] = useState("");
  const hoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialActionId) setActionId(initialActionId);
  }, [initialActionId]);

  useEffect(() => {
    if (!open) {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      setHoveredId("");
      setActionId("");
      setSearch("");
    }
  }, [open]);

  useEffect(() => () => {
    if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
  }, []);

  const scheduleHoverPreview = useCallback((id: string) => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (!id) {
      setHoveredId("");
      return;
    }
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      setHoveredId(id);
    }, 120);
  }, []);

  const queryLower = search.trim().toLocaleLowerCase();

  const groupedPresets = useMemo(() => {
    const map = new Map<string, StylePromptPreset[]>();
    for (const group of stylePromptPresetGroups) map.set(group, []);
    for (const preset of sortedPresets) {
      const group = preset.group || "Default";
      const bucket = map.get(group);
      if (!bucket) continue;
      if (queryLower && !`${preset.name}\n${preset.prompt}`.toLocaleLowerCase().includes(queryLower)) {
        continue;
      }
      bucket.push(preset);
    }
    return map;
  }, [stylePromptPresetGroups, sortedPresets, queryLower]);

  const hoveredPreset = useMemo(
    () => (hoveredId ? sortedPresets.find((item) => item.id === hoveredId) : undefined),
    [hoveredId, sortedPresets],
  );

  const appendStyleLabel = styleLabels[normalizeAppLanguage(language)].appendStyle;
  const editNameRatingLabel = ({
    "zh-CN": "编辑名称与评分",
    "zh-TW": "編輯名稱與評分",
    "en-US": "Edit name and rating",
    "ja-JP": "名前・評価を編集",
    "ko-KR": "이름 및 평점 편집",
  })[language ?? "zh-CN"];

  return (
    <AppPortal>
      <div
        ref={menuRef}
        className={clsx("style-preset-menu disclosure-popover", redesign && "qf-dropdown-panel")}
        {...disclosureAttributes(open)}
        role="listbox"
        onMouseLeave={() => scheduleHoverPreview("")}
        style={{
          left: position.left,
          ...(position.bottom != null ? { bottom: position.bottom } : { top: position.top }),
          width: position.width,
          ...(position.maxHeight != null ? { maxHeight: position.maxHeight } : {}),
        }}
      >
        <div className="style-preset-menu-list">
          <div className="style-preset-search-bar">
            <Icon name="search" />
            <input
              type="search"
              className="style-preset-search-input"
              value={search}
              placeholder={styleComposerUi.searchPlaceholder}
              aria-label={styleComposerUi.searchPlaceholder}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                className="style-preset-search-clear"
                aria-label={styleComposerUi.clearAll}
                onClick={() => setSearch("")}
              >
                <Icon name="close" />
              </button>
            )}
          </div>
          <p className="style-preset-multi-hint">{styleComposerUi.multiSelectHint}</p>
          {stylePromptPresetGroups.map((group) => {
            const groupPresets = groupedPresets.get(group) ?? [];
            if (queryLower && groupPresets.length === 0) return null;
            const expanded = queryLower ? true : selectedGroup === group;
            return (
              <section className={clsx("style-folder", expanded && "expanded")} key={group}>
                <header>
                  <button type="button" onClick={() => onSelectGroup(expanded ? "all" : group)} aria-expanded={expanded}>
                    <Icon name={expanded ? "folderOpen" : "folder"} />
                    <span>{group === "Default" ? t("prompt.styleGroupDefault") : group}</span>
                    <small>{groupPresets.length}</small>
                    <Icon name="chevronRight" />
                  </button>
                  {group !== "Default" && (
                    <button
                      type="button"
                      className="style-folder-delete"
                      title={t("prompt.styleGroupDelete")}
                      aria-label={t("prompt.styleGroupDelete")}
                      onClick={() => onDeleteGroup(group)}
                    >
                      <Icon name="trash" />
                    </button>
                  )}
                </header>
                <AnimatedCollapse open={expanded} lazy>
                  <div className="style-folder-children">
                    {groupPresets.length === 0 && (
                      <p>{queryLower ? styleComposerUi.noSearchMatch : placeholderText}</p>
                    )}
                    {groupPresets.map((preset) => {
                      const isIncluded = includedPresetIds.has(preset.id);
                      const images = preset.previewImages ?? [];
                      const coverImage = images[styleCoverIndex(preset)] ?? images[0];
                      return (
                        <div
                          className={clsx(
                            "style-preset-menu-item",
                            preset.id === selectedPresetId && "active",
                            isIncluded && "is-included",
                          )}
                          key={preset.id}
                        >
                          <button
                            type="button"
                            role="option"
                            aria-selected={preset.id === selectedPresetId || isIncluded}
                            onMouseEnter={() => scheduleHoverPreview(images.length > 0 ? preset.id : "")}
                            onFocus={() => scheduleHoverPreview(images.length > 0 ? preset.id : "")}
                            onClick={() => onApplyPreset(preset.id)}
                          >
                            <span className="style-preset-item-thumb" aria-hidden="true">
                              {coverImage ? (
                                <img src={coverImage.fileUrl} alt="" loading="lazy" decoding="async" />
                              ) : (
                                <Icon name="palette" />
                              )}
                            </span>
                            <span className="style-preset-item-copy">
                              <span className="style-preset-item-title-row">
                                <strong>{preset.name}</strong>
                                {isIncluded && <em className="style-preset-added-badge">{styleComposerUi.addedBadge}</em>}
                              </span>
                              <span className="style-preset-item-prompt">{preset.prompt}</span>
                            </span>
                            <small>
                              <Icon name="eye" /> {images.length}/9
                            </small>
                          </button>
                          <button
                            type="button"
                            className={clsx("style-preset-more", isIncluded && "is-remove")}
                            title={isIncluded ? styleComposerUi.removeFromPrompt : appendStyleLabel}
                            aria-label={(isIncluded ? styleComposerUi.removeFromPrompt : appendStyleLabel) + ": " + preset.name}
                            onClick={() => onTogglePreset(preset.id)}
                          >
                            <Icon name={isIncluded ? "close" : "plus"} />
                          </button>
                          <button
                            type="button"
                            className="style-preset-more"
                            title={t("prompt.styleMove")}
                            aria-label={f("prompt.styleMoveTo", { name: preset.name })}
                            onClick={() => setActionId((current) => (current === preset.id ? "" : preset.id))}
                          >
                            <Icon name="moreHorizontal" />
                          </button>
                          {actionId === preset.id && (
                            <div className="style-preset-item-popover">
                              <button
                                type="button"
                                onClick={() => {
                                  setActionId("");
                                  onEditPreset(preset);
                                }}
                              >
                                {editNameRatingLabel}
                              </button>
                              <strong>{t("prompt.styleMove")}</strong>
                              {stylePromptPresetGroups.map((targetGroup) => (
                                <button
                                  type="button"
                                  key={targetGroup}
                                  disabled={(preset.group || "Default") === targetGroup}
                                  onClick={() => {
                                    setActionId("");
                                    void onMovePreset(preset.id, targetGroup);
                                  }}
                                >
                                  {(preset.group || "Default") === targetGroup && <Icon name="check" />}
                                  <span>{targetGroup === "Default" ? t("prompt.styleGroupDefault") : targetGroup}</span>
                                </button>
                              ))}
                              <button
                                type="button"
                                className="danger"
                                onClick={() => {
                                  setActionId("");
                                  void onDeletePreset(preset.id);
                                }}
                              >
                                <Icon name="trash" />
                                <span>{deleteText}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </AnimatedCollapse>
              </section>
            );
          })}
          <button type="button" className="style-folder-create" onClick={onCreateGroup}><Icon name="plus" /><span>{t("prompt.styleGroupCreate")}</span></button>
        </div>
        {hoveredPreset && (hoveredPreset.previewImages ?? []).length > 0 && (
          <aside className="style-preset-hover-preview">
            <strong>{hoveredPreset.name}</strong>
            <div>
              {(hoveredPreset.previewImages ?? []).map((image) => (
                <img
                  key={image.id}
                  src={image.fileUrl}
                  alt={`${hoveredPreset.name} · ${image.name}`}
                  decoding="async"
                />
              ))}
            </div>
          </aside>
        )}
      </div>
    </AppPortal>
  );
});

// ── Prompt + Params ───────────────────────────────────────────────────────────
export function PromptAndParams({
  includeModel = true,
  includeSize = true,
  sizeControls,
  imageToImage = false,
  promptOverride,
}: {
  includeModel?: boolean;
  includeSize?: boolean;
  sizeControls?: ReactNode;
  imageToImage?: boolean;
  // When set, the positive-prompt textarea (and every action that edits it —
  // templates, capsule insert, weight adjust, translate, normalize) reads and
  // writes here instead of the shared params.positivePrompt. Used by the
  // inpaint panel so it doesn't inherit the main generate/i2i prompt.
  promptOverride?: { value: string; onChange: (value: string) => void };
}) {
  const params = useAppStore((state) => state.params);
  const setParam = useAppStore((state) => state.setParam);
  const workbenchImage = useAppStore((state) => imageToImage ? selectI2IInput(state) : state.workbenchImage);
  const stylePromptInputId = useId();
  const i2iSizeMode = useAppStore((state) => state.i2iSizeMode);
  const setI2ISizeMode = useAppStore((state) => state.setI2ISizeMode);
  const promptTab = useAppStore((state) => state.promptTab);
  const setPromptTab = useAppStore((state) => state.setPromptTab);
  const inpaintModel = useAppStore(state => state.inpaintModel);
  const mediumEffort = isNAIMediumEffort({ ...params, model: includeModel ? params.model : inpaintModel });
  useEffect(() => { if (mediumEffort && promptTab === "negative") setPromptTab("positive"); }, [mediumEffort, promptTab, setPromptTab]);
  const vibeImages = useAppStore((state) => state.vibeImages);
  const preciseRefCount = useAppStore((state) => state.preciseReferences.length);
  const charCaptions = useAppStore((state) => state.charCaptions);
  const settings = useAppStore((state) => state.settings);
  const setToast = useAppStore((state) => state.setToast);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showVibeModal, setShowVibeModal] = useState(false);
  const redesign = useDesktopLayout() === "redesign";
  const [vibeSection, setVibeSection] = useState<"vibe" | "precise">("vibe");
  const [showCharModal, setShowCharModal] = useState(false);
  const renderAdvanced = useDeferredPanelPresence(showAdvanced);
  const renderVibeModal = useDeferredPanelPresence(showVibeModal);
  const renderCharModal = useDeferredPanelPresence(showCharModal);

  const toggleCharModal = () => {
    setShowCharModal((open) => {
      const next = !open;
      if (next) {
        setShowVibeModal(false);
        setShowAdvanced(false);
      }
      return next;
    });
  };
  const toggleVibeModal = (target: "vibe" | "precise") => {
    if (showVibeModal && vibeSection === target) {
      setShowVibeModal(false);
      return;
    }
    setShowCharModal(false);
    setShowAdvanced(false);
    setVibeSection(target);
    setShowVibeModal(true);
  };
  const toggleAdvancedModal = () => {
    setShowAdvanced((open) => {
      const next = !open;
      if (next) {
        setShowCharModal(false);
        setShowVibeModal(false);
      }
      return next;
    });
  };
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const templateMenuRef = useRef<HTMLDivElement>(null);
  const templateMenuPresent = useDisclosurePresence(showTemplateMenu, templateMenuRef);
  const [chipQuery, setChipQuery] = useState("");
  const [chipOpen, setChipOpen] = useState(false);
  const [showWeights, setShowWeights] = useState(false);
  const [showNormalize, setShowNormalize] = useState(false);
  const [showTranslation,setShowTranslation] = useState(false);
  const [selectedStylePresetId, setSelectedStylePresetId] = useState("");
  const [selectedStylePresetGroup, setSelectedStylePresetGroup] = useState("all");
  const [styleGroupPromptOpen, setStyleGroupPromptOpen] = useState(false);
  const [stylePresetMenuOpen, setStylePresetMenuOpen] = useState(false);
  const [initialStyleActionId, setInitialStyleActionId] = useState("");
  const [styleImageManagerPresetId, setStyleImageManagerPresetId] = useState("");
  const stylePresetPickerRef = useRef<HTMLDivElement>(null);
  const stylePresetMenuRef = useRef<HTMLDivElement>(null);
  const styleMenuPresent = useDisclosurePresence(stylePresetMenuOpen, stylePresetMenuRef);
  const [stylePresetMenuPosition, setStylePresetMenuPosition] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight?: number }>({ left: 0, top: 0, width: 240 });
  const [styleNamePrompt, setStyleNamePrompt] = useState<{ stylePrompt: string; fallbackName: string; presetId?: string } | null>(null);
  const adaptiveI2ISize = workbenchImage
    ? adaptiveNAIImageSize(workbenchImage.width, workbenchImage.height, params)
    : { width: params.width, height: params.height };
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("uiCapture") !== "referenceModal") return;
    const store = useAppStore.getState();
    const base64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const previewUrl = `data:image/png;base64,${base64}`;
    if (store.vibeImages.length === 0) {
      store.addVibeImage({ id: "ui-capture-vibe", previewUrl, base64, infoExtracted: 1, strength: 1 });
    }
    if (store.preciseReferences.length === 0) {
      store.addPreciseReference({ id: "ui-capture-precise", previewUrl, base64, type: "character", strength: 1, fidelity: 1, informationExtracted: 1, srcWidth: 1024, srcHeight: 1536 });
    }
    setShowVibeModal(true);
  }, []);
  // Original prompt text kept per tab so a translation can be reverted (还原).
  const [translateBackup, setTranslateBackup] = useState<Record<string, string>>({});
  // The override (inpaint) fully replaces params.positivePrompt as the source
  // of truth for every positive-prompt read/write in this component.
  const effectivePositivePrompt = promptOverride ? promptOverride.value : params.positivePrompt;
  function setPositivePromptValue(value: string) {
    if (promptOverride) promptOverride.onChange(value);
    else setParam("positivePrompt", value);
  }
  const promptValue = promptTab === "positive" ? effectivePositivePrompt : params.negativePrompt;
  const promptKey = promptTab === "positive" ? "positivePrompt" : "negativePrompt";
  // Unified setter for every "edit whichever tab is active" action (capsule
  // insert, weight adjust, translate, normalize) — negative prompt is always
  // shared, positive prompt goes through the override when present.
  function setPromptValue(value: string) {
    if (promptKey === "positivePrompt") positiveHistory.commit(value);
    else negativeHistory.commit(value);
  }
  const positiveHistory=usePromptHistory(effectivePositivePrompt,setPositivePromptValue,promptOverride?'inpaint-positive':'generate-positive');
  const negativeHistory=usePromptHistory(params.negativePrompt,value=>setParam('negativePrompt',value),'negative');
  const promptHistory=promptTab==='positive'?positiveHistory:negativeHistory;
  const editorText=promptEditorText(settings?.language);
  const [assistantKind,setAssistantKind]=useState<PromptEditRequest['kind']|null>(null);
  const [showPromptMore,setShowPromptMore]=useState(false);
  const [promptFinding,setPromptFinding]=useState(false);
  const promptFindToggleRef=useRef<(() => void) | null>(null);
  const latestPromptValues=useRef({positivePrompt:effectivePositivePrompt,negativePrompt:params.negativePrompt});
  latestPromptValues.current={positivePrompt:effectivePositivePrompt,negativePrompt:params.negativePrompt};
  const assistantMode=resolvePromptAssistantMode(settings);
  const assistantVersion=settings?.promptAssistantTemplateVersion??settings?.convertPromptTemplateVersion??'v5';
  const assistantEdition=skillVersionForModel(settings?.promptAssistantSkillVersion,assistantVersion);
  const hasPromptOverride = !!promptOverride;
  const assistantContext=useMemo(()=>JSON.stringify([hasPromptOverride,params.model,assistantMode,assistantVersion,assistantEdition,settings?.convertPromptTemplatesV2,settings?.promptOptimizeTemplateV2,settings?.promptAssistantTemplateV2,settings?.convertPromptTemplates,settings?.convertPromptTemplatesV45,settings?.convertSystemPrompt,settings?.promptOptimizeTemplate,settings?.promptAssistantTemplate]),[hasPromptOverride,params.model,assistantMode,assistantVersion,assistantEdition,settings?.convertPromptTemplatesV2,settings?.promptOptimizeTemplateV2,settings?.promptAssistantTemplateV2,settings?.convertPromptTemplates,settings?.convertPromptTemplatesV45,settings?.convertSystemPrompt,settings?.promptOptimizeTemplate,settings?.promptAssistantTemplate]);
  const templates: PromptTemplate[] = settings?.promptTemplates ?? [];
  const stylePromptPresets: StylePromptPreset[] = settings?.stylePromptPresets ?? [];
  const stylePreviewRecoverySignature = useMemo(
    () =>
      stylePromptPresets
        .map((preset) => `${preset.id}:${(preset.previewImages ?? []).map((image) => image.id).join(",")}`)
        .join("|"),
    [stylePromptPresets],
  );
  const attemptedStylePreviewRecoveryRef = useRef("");
  const stylePromptPresetGroups = useMemo(() => {
    const groups = new Set<string>(["Default", ...(settings?.stylePromptPresetGroups ?? [])]);
    stylePromptPresets.forEach((preset) => groups.add(preset.group || "Default"));
    return [...groups];
  }, [settings?.stylePromptPresetGroups, stylePromptPresets]);
  const sortedStylePromptPresets = useMemo(
    () => sortStyles(stylePromptPresets, settings?.stylePromptPresetSort),
    [stylePromptPresets, settings?.stylePromptPresetSort],
  );
  const selectedStylePreset = useMemo(
    () => stylePromptPresets.find((item) => item.id === selectedStylePresetId),
    [stylePromptPresets, selectedStylePresetId],
  );
  const styleImageManagerPreset = useMemo(
    () => stylePromptPresets.find((item) => item.id === styleImageManagerPresetId),
    [stylePromptPresets, styleImageManagerPresetId],
  );
  const styleComposerUi = useMemo(() => styleComposerCopy(settings?.language), [settings?.language]);
  const styleSegments = useMemo(
    () => parseStylePromptSegments(params.stylePrompt, stylePromptPresets),
    [params.stylePrompt, stylePromptPresets],
  );
  const includedStylePresetIds = useMemo(
    () => new Set(styleSegments.map((segment) => segment.preset?.id).filter((id): id is string => Boolean(id))),
    [styleSegments],
  );
  const styleTriggerSummary = useMemo(() => {
    if (selectedStylePreset) return selectedStylePreset.name;
    if (styleSegments.length > 0) {
      const names = styleSegments.slice(0, 2).map((segment) => segment.label);
      return styleSegments.length > 2
        ? `${names.join(" + ")} (+${styleSegments.length - 2})`
        : names.join(" + ");
    }
    return "";
  }, [selectedStylePreset, styleSegments]);
  const generateText = useMemo(() => getGeneratePanelText(settings?.language), [settings?.language]);
  const t = useCallback((key: string) => desktopUiText(settings?.language, key), [settings?.language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(settings?.language, key, values), [settings?.language]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("uiStylePresetOpen") !== "1") return;
    let cancelled = false;
    const prepare = async () => {
      if (stylePromptPresets.length === 0) {
        await window.naiDesktop.setSetting("stylePromptPresetGroups", ["Default", "光影", "厚涂"]);
        await window.naiDesktop.setSetting("stylePromptPresets", [
          { id: "ui-style-1", name: "柔和逆光", prompt: "soft backlighting, rim light", group: "光影", createdAt: "2026-08-22T00:00:00.000Z", previewImages: [] },
          { id: "ui-style-2", name: "油画厚涂", prompt: "impasto, painterly, textured brushwork", group: "厚涂", createdAt: "2026-08-22T00:00:00.000Z", previewImages: [] },
          { id: "ui-style-3", name: "清透动画", prompt: "clean anime lineart, soft gradient", group: "Default", createdAt: "2026-08-22T00:00:00.000Z", previewImages: [] },
        ]);
        await refreshSettings();
        return;
      }
      if (new URLSearchParams(window.location.search).get("uiStylePresetImages") === "1") {
        setStyleImageManagerPresetId(stylePromptPresets[0]?.id ?? "");
        return;
      }
      window.requestAnimationFrame(() => {
        if (cancelled) return;
        const rect = stylePresetPickerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const width = Math.min(window.innerWidth - 24, Math.max(260, rect.width));
        const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
        setSelectedStylePresetGroup(selectedStylePreset?.group || "Default");
        setStylePresetMenuPosition({ left, top: rect.bottom + 6, width });
        setStylePresetMenuOpen(true);
        if (new URLSearchParams(window.location.search).get("uiStylePresetActions") === "1") {
          setInitialStyleActionId("ui-style-3");
        }
      });
    };
    void prepare();
    return () => { cancelled = true; };
  }, [stylePromptPresets.length]);

  function applyTemplate(tpl: PromptTemplate) {
    setShowTemplateMenu(false);
    const current = effectivePositivePrompt.trim();
    const parts = [tpl.prefix.trim(), current, tpl.suffix.trim()].filter(Boolean);
    setPositivePromptValue(parts.join(", "));
    if (tpl.negativePrompt.trim()) {
      setParam("negativePrompt", tpl.negativePrompt.trim());
    }
    setToast(f("prompt.templateApplied", { name: tpl.name }));
  }

  useEffect(() => {
    const stylePrompt = params.stylePrompt.trim();
    const matched = stylePromptPresets.find((preset) => preset.prompt.trim() === stylePrompt);
    setSelectedStylePresetId(matched?.id ?? "");
  }, [params.stylePrompt, stylePromptPresets]);

  // Recover every style preset as soon as the generate panel loads.  Recovery
  // must not depend on opening the image manager: otherwise the picker keeps
  // showing 0/3 after an older build lost only the previewImages metadata even
  // though the copied image files are still present on disk.
  useEffect(() => {
    if (stylePromptPresets.length === 0) return;
    if (attemptedStylePreviewRecoveryRef.current === stylePreviewRecoverySignature) return;
    attemptedStylePreviewRecoveryRef.current = stylePreviewRecoverySignature;
    let cancelled = false;
    void Promise.all(
      stylePromptPresets.map((preset) =>
        window.naiDesktop.reconcileStylePromptPresetImages(
          preset.id,
          preset.previewImages ?? [],
        ),
      ),
    ).then(async (restoredByPreset) => {
      if (cancelled) return;
      let changed = false;
      const restoredPresets = stylePromptPresets.map((preset, index) => {
        const current = preset.previewImages ?? [];
        const restored = restoredByPreset[index] ?? [];
        const currentIds = current.map((image) => image.id).join("|");
        const restoredIds = restored.map((image) => image.id).join("|");
        if (currentIds === restoredIds) return preset;
        changed = true;
        return { ...preset, previewImages: restored };
      });
      if (!changed) return;
      await window.naiDesktop.setSetting("stylePromptPresets", restoredPresets);
      if (!cancelled) await refreshSettings();
    });
    return () => { cancelled = true; };
  }, [stylePreviewRecoverySignature]);

  useEffect(() => {
    if (!stylePresetMenuOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !stylePresetPickerRef.current?.contains(target) &&
        !stylePresetMenuRef.current?.contains(target)
      ) {
        setStylePresetMenuOpen(false);
      }
    };
    const closeFloatingMenu = (event: Event) => {
      if (isScrollInsideFloatingMenu(stylePresetMenuRef.current, event.target)) {
        return;
      }
      setStylePresetMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("scroll", closeFloatingMenu, true);
    window.addEventListener("resize", closeFloatingMenu);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("scroll", closeFloatingMenu, true);
      window.removeEventListener("resize", closeFloatingMenu);
    };
  }, [stylePresetMenuOpen]);

  function toggleStylePresetMenu() {
    if (stylePresetMenuOpen) {
      setStylePresetMenuOpen(false);
      return;
    }
    const rect = stylePresetPickerRef.current?.getBoundingClientRect();
    if (rect) {
      const width = Math.min(window.innerWidth - 24, Math.max(260, rect.width));
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const spaceBelow = window.innerHeight - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      if (spaceBelow < 260 && spaceAbove > spaceBelow) {
        setStylePresetMenuPosition({
          left,
          bottom: Math.max(12, window.innerHeight - rect.top + 6),
          width,
          maxHeight: Math.min(360, Math.max(180, spaceAbove)),
        });
      } else {
        setStylePresetMenuPosition({
          left,
          top: rect.bottom + 6,
          width,
          maxHeight: Math.min(360, Math.max(180, spaceBelow)),
        });
      }
    }
    setSelectedStylePresetGroup(selectedStylePreset?.group || "Default");
    setStylePresetMenuOpen(true);
  }

  async function applyStylePromptPreset(id: string, append = false) {
    const preset = stylePromptPresets.find((item) => item.id === id);
    if (!preset) return;
    if (!append) {
      setSelectedStylePresetId(id);
      setStylePresetMenuOpen(false);
    }
    setPromptField("stylePrompt", append ? appendStylePrompt(useAppStore.getState().params.stylePrompt, preset.prompt) : preset.prompt);
    setToast(f("prompt.stylePresetApplied", { name: preset.name }));
    void countStyleUse(preset.id).catch(() => undefined);
  }

  async function toggleStylePromptPreset(id: string) {
    const preset = stylePromptPresets.find((item) => item.id === id);
    if (!preset) return;
    const currentPrompt = useAppStore.getState().params.stylePrompt;
    if (includedStylePresetIds.has(id)) {
      const next = removePresetFromStylePrompt(currentPrompt, preset, stylePromptPresets);
      if (next !== currentPrompt) {
        setPromptField("stylePrompt", next);
        setToast(styleComposerUi.removedToast.replace("{name}", preset.name));
        return;
      }
    }
    await applyStylePromptPreset(id, true);
  }

  function clearStylePromptAll() {
    setPromptField("stylePrompt", "");
    setSelectedStylePresetId("");
    setToast(styleComposerUi.clearedToast);
  }

  function saveStylePromptPreset() {
    const stylePrompt = params.stylePrompt.trim();
    if (!stylePrompt) {
      setToast(t("prompt.stylePresetNeedPrompt"));
      return;
    }
    const fallbackName = stylePrompt.slice(0, 28) || `Style ${stylePromptPresets.length + 1}`;
    setStyleNamePrompt({ stylePrompt, fallbackName });
  }

  async function confirmSaveStylePromptPreset(rawName: string, rating = 0) {
    const name = rawName.trim();
    if (!name || !styleNamePrompt) return;
    if (styleNamePrompt.presetId) {
      try {
        await window.naiDesktop.setSetting("stylePromptPresets", stylePromptPresets.map(p => p.id === styleNamePrompt.presetId ? {...p, name, rating} : p));
        await refreshSettings();
        setStyleNamePrompt(null);
        setToast(f("prompt.stylePresetSaved", { name }));
      } catch (error) { setToast(String(error)); }
      return;
    }
    const preset: StylePromptPreset = {
      id: makeStylePresetId(),
      name,
      prompt: styleNamePrompt.stylePrompt,
      rating,
      group: selectedStylePresetGroup === "all" ? "Default" : selectedStylePresetGroup,
      createdAt: new Date().toISOString(),
      previewImages: [],
    };
    await window.naiDesktop.setSetting("stylePromptPresets", [...stylePromptPresets, preset]);
    setStyleNamePrompt(null);
    await refreshSettings();
    setSelectedStylePresetId(preset.id);
    setToast(f("prompt.stylePresetSaved", { name }));
  }

  async function createStylePromptGroup(rawName: string) {
    const name = rawName.trim();
    setStyleGroupPromptOpen(false);
    if (!name) return;
    if (stylePromptPresetGroups.some((group) => group.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setToast(t("prompt.styleGroupExists"));
      return;
    }
    await window.naiDesktop.setSetting("stylePromptPresetGroups", [...stylePromptPresetGroups, name]);
    await refreshSettings();
    setSelectedStylePresetGroup(name);
    setToast(f("prompt.styleGroupCreated", { name }));
  }

  async function moveStylePromptPreset(presetId: string, group: string) {
    await window.naiDesktop.setSetting(
      "stylePromptPresets",
      stylePromptPresets.map((preset) => preset.id === presetId ? { ...preset, group } : preset),
    );
    await refreshSettings();
    const preset = stylePromptPresets.find((item) => item.id === presetId);
    if (preset) setToast(f("prompt.styleMoved", { name: preset.name, group: group === "Default" ? t("prompt.styleGroupDefault") : group }));
  }

  async function deleteStylePromptGroup(groupOverride?: string) {
    const group = groupOverride ?? selectedStylePresetGroup;
    if (group === "all" || group === "Default") return;
    if (!(await confirmStyleGroupDeletion(settings?.language, group))) return;
    await window.naiDesktop.setSetting(
      "stylePromptPresets",
      stylePromptPresets.map((preset) => preset.group === group ? { ...preset, group: "Default" } : preset),
    );
    await window.naiDesktop.setSetting(
      "stylePromptPresetGroups",
      stylePromptPresetGroups.filter((item) => item !== group),
    );
    await refreshSettings();
    setSelectedStylePresetGroup("all");
    setToast(f("prompt.styleGroupDeleted", { name: group }));
  }

  async function deleteStylePromptPreset(presetId = selectedStylePresetId) {
    const preset = stylePromptPresets.find((item) => item.id === presetId);
    if (!preset) return;
    if (!(await confirmAction(f("prompt.stylePresetDeleteConfirm", { name: preset.name })))) return;
    await window.naiDesktop.deleteStylePromptPresetImages(preset.id);
    await window.naiDesktop.setSetting(
      "stylePromptPresets",
      stylePromptPresets.filter((item) => item.id !== preset.id),
    );
    await refreshSettings();
    setSelectedStylePresetId("");
    setToast(f("prompt.stylePresetDeleted", { name: preset.name }));
  }

  async function updateStylePresetImages(
    presetId: string,
    images: StylePromptPreviewImage[],
  ) {
    await window.naiDesktop.setSetting(
      "stylePromptPresets",
      stylePromptPresets.map((item) =>
        item.id === presetId ? { ...item, previewImages: images.slice(0, 9) } : item,
      ),
    );
    await refreshSettings();
  }

  useEffect(() => {
    if (!styleImageManagerPresetId) return;
    const preset = stylePromptPresets.find((item) => item.id === styleImageManagerPresetId);
    if (!preset) return;
    let cancelled = false;
    void window.naiDesktop
      .reconcileStylePromptPresetImages(preset.id, preset.previewImages ?? [])
      .then(async (restored) => {
        if (cancelled) return;
        const currentIds = (preset.previewImages ?? []).map((image) => image.id).join("|");
        const restoredIds = restored.map((image) => image.id).join("|");
        if (currentIds !== restoredIds) await updateStylePresetImages(preset.id, restored);
      });
    return () => { cancelled = true; };
  }, [styleImageManagerPresetId]);

  async function importStylePresetImages(preset: StylePromptPreset) {
    const current = await window.naiDesktop.reconcileStylePromptPresetImages(
      preset.id,
      preset.previewImages ?? [],
    );
    const available = 9 - current.length;
    if (available <= 0) {
      setToast(generateText.prompt.stylePresetImageLimit);
      return;
    }
    const imported = await window.naiDesktop.importStylePromptPresetImages(
      preset.id,
      available,
      generateText.prompt.stylePresetImageManager,
    );
    if (imported.length === 0) return;
    await updateStylePresetImages(preset.id, [...current, ...imported]);
  }

  async function importDroppedStylePresetImages(
    preset: StylePromptPreset,
    sourcePaths: string[],
  ) {
    const current = await window.naiDesktop.reconcileStylePromptPresetImages(
      preset.id,
      preset.previewImages ?? [],
    );
    const available = 9 - current.length;
    if (available <= 0) {
      setToast(generateText.prompt.stylePresetImageLimit);
      return;
    }
    const imported = await window.naiDesktop.importStylePromptPresetImagePaths(
      sourcePaths,
      preset.id,
      available,
    );
    if (imported.length === 0) return;
    await updateStylePresetImages(preset.id, [...current, ...imported]);
    setToast(
      generateText.prompt.stylePresetImagesImported.replace(
        "{count}",
        String(imported.length),
      ),
    );
  }

  async function replaceStylePresetImage(
    preset: StylePromptPreset,
    image: StylePromptPreviewImage,
    sourcePath?: string,
  ) {
    const imported = sourcePath ? await window.naiDesktop.importStylePromptPresetImagePaths([sourcePath],preset.id,1) : await window.naiDesktop.importStylePromptPresetImages(
      preset.id,
      1,
      generateText.prompt.stylePresetReplaceImage,
    );
    if (imported.length === 0) return;
    await window.naiDesktop.deleteStylePromptPresetImage(preset.id, image.id);
    const next = (preset.previewImages ?? []).map((item) =>
      item.id === image.id ? imported[0] : item,
    );
    await updateStylePresetImages(preset.id, next);
  }

  async function deleteStylePresetImage(
    preset: StylePromptPreset,
    image: StylePromptPreviewImage,
  ) {
    await window.naiDesktop.deleteStylePromptPresetImage(preset.id, image.id);
    await updateStylePresetImages(
      preset.id,
      (preset.previewImages ?? []).filter((item) => item.id !== image.id),
    );
  }

  function appendChip(tag: string) {
    const current = promptValue.trim();
    const next = current ? `${current.replace(/\s*,?\s*$/, "")}, ${tag}, ` : `${tag}, `;
    setPromptValue(next);
  }

  const weightTags=useMemo(()=>capsuleTagUnits(promptValue),[promptValue]);

  async function toggleAutoComplete() {
    const next = !(settings?.autoComplete ?? true);
    await window.naiDesktop.setSetting("autoComplete", next);
    await refreshSettings();
    setToast(next ? t("prompt.autocompleteOnToast") : t("prompt.autocompleteOffToast"));
  }

  const modelMode: ModelMode = settings?.modelMode ?? "anime";
  async function switchModelMode(mode: ModelMode) {
    if (mode === modelMode) return;
    await window.naiDesktop.setSetting("modelMode", mode);
    await refreshSettings();
    // V4/V4.5/V5 are shared by Anime and Furry modes. Preserve the user's
    // selected modern model; only migrate when that model cannot serve the
    // newly selected mode (Anime V3 / dedicated Furry V3).
    if (!supportsNAIModelMode(params.model, mode)) {
      setParam("model", DEFAULT_MODEL_FOR_MODE[mode]);
    }
    setToast(mode === "furry" ? t("prompt.modeFurryToast") : t("prompt.modeAnimeToast"));
  }

  const handleStyleComposerChange = useCallback(
    (next: string) => setParam("stylePrompt", next),
    [setParam],
  );
  const handleEditStylePreset = useCallback(
    (preset: StylePromptPreset) =>
      setStyleNamePrompt({ stylePrompt: preset.prompt, fallbackName: preset.name, presetId: preset.id }),
    [],
  );
  const handleCreateStyleGroupOpen = useCallback(() => setStyleGroupPromptOpen(true), []);

  // Persisted by the store for every edit; no separate locked snapshot.
  function setPromptField(key: "stylePrompt" | "positivePrompt" | "negativePrompt", value: string) {
    if (key === "positivePrompt") positiveHistory.commit(value);
    else if(key === "negativePrompt") negativeHistory.commit(value);
    else setParam(key, value);
  }

  function translatePrompt() {
    if (!promptValue.trim()) { setToast(t("prompt.emptyTranslate")); return; }
    setShowTranslation(true);
  }

  function restoreTranslate() {
    const backup = translateBackup[promptKey];
    if (backup == null) return;
    setPromptValue(backup);
    setTranslateBackup((b) => {
      const next = { ...b };
      delete next[promptKey];
      return next;
    });
    setToast(t("prompt.translateRestored"));
  }

  const tagCount = useMemo(
    () => promptValue.trim().split(",").filter((s) => s.trim().length > 0).length,
    [promptValue],
  );
  // Rough CLIP token estimate: each tag ≈ 1.5 tokens on average
  const tokenEst = Math.round(tagCount * 1.5);
  const tokenWarn = tokenEst > 225;

  const quickActions = (
    <div className="quick-actions" data-panel-section={redesign ? "refs" : undefined}>
      <Button
        className={redesign ? clsx("qf-ref-trigger", charCaptions.length > 0 && "has-count", showCharModal && "is-panel-open") : undefined}
        aria-expanded={redesign ? showCharModal : undefined}
        onClick={redesign ? toggleCharModal : () => setShowCharModal(true)}
      >
        <IconText icon="♙">{generateText.prompt.characterPrompt}{!redesign && charCaptions.length > 0 ? ` · ${charCaptions.length}` : ""}</IconText>
        {redesign && charCaptions.length > 0 ? <em className="qf-count-badge">{charCaptions.length}</em> : null}
      </Button>
      <Button
        className={redesign ? clsx("qf-ref-trigger", vibeImages.length > 0 && "has-count", showVibeModal && vibeSection === "vibe" && "is-panel-open") : undefined}
        aria-expanded={redesign ? showVibeModal && vibeSection === "vibe" : undefined}
        onClick={() => redesign ? toggleVibeModal("vibe") : setShowVibeModal(true)}
      >
        <IconText icon="◒">{generateText.prompt.vibeTransfer}{!redesign && vibeImages.length > 0 ? ` · ${vibeImages.length}` : ""}</IconText>
        {redesign && vibeImages.length > 0 ? <em className="qf-count-badge">{vibeImages.length}</em> : null}
      </Button>
      <Button
        className={redesign ? clsx("qf-ref-trigger", preciseRefCount > 0 && "has-count", showVibeModal && vibeSection === "precise" && "is-panel-open") : undefined}
        aria-expanded={redesign ? showVibeModal && vibeSection === "precise" : undefined}
        onClick={() => redesign ? toggleVibeModal("precise") : setShowVibeModal(true)}
      >
        <IconText icon="◇">{generateText.prompt.preciseReference}{!redesign && preciseRefCount > 0 ? ` · ${preciseRefCount}` : ""}</IconText>
        {redesign && preciseRefCount > 0 ? <em className="qf-count-badge">{preciseRefCount}</em> : null}
      </Button>
      {templates.length > 0 && (
        <div className="template-dropdown" style={{ position: "relative" }}>
          <Button aria-expanded={showTemplateMenu} onClick={() => setShowTemplateMenu((v) => !v)}>
            <IconText icon="▣">{generateText.prompt.template}<Icon name="chevronDown" className={clsx("prompt-tool-chevron", showTemplateMenu && "open")} /></IconText>
          </Button>
          {templateMenuPresent && (
            <div ref={templateMenuRef} className={clsx("menu-pop template-pop disclosure-popover", redesign && "qf-dropdown-panel")} {...disclosureAttributes(showTemplateMenu)}>
              {templates.map((tpl) => (
                <button key={tpl.id} onClick={() => applyTemplate(tpl)}>
                  <span>{tpl.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {includeModel && (
        <div className="field" data-panel-section="model">
          <div className="compact-model-label"><span>{generateText.prompt.model}</span><FurryModeSwitch checked={modelMode === "furry"} label={generateText.prompt.furryMode} onChange={checked=>switchModelMode(checked?"furry":"anime").catch(error=>setToast(String(error)))}/></div>
          <SelectMenuCompat value={params.model} onChange={(e) => setParam("model", e.target.value as GenerateParams["model"])}>
            {NAI_MODELS.filter((m) => supportsNAIModelMode(m.value, modelMode)).map((m) => (
              <option value={m.value} key={m.value}>{localizedDesktopOptionLabel(settings?.language, m.value, m.label)}</option>
            ))}
          </SelectMenuCompat>
        </div>
      )}
      {includeModel && <EffortControl model={params.model} value={params.effort ?? "high"} language={settings?.language} onChange={value => setParam("effort", value)} />}
      <div className="field" data-panel-section="style">
        <span className="field-label-row">
          <label htmlFor={stylePromptInputId}>{generateText.prompt.stylePrompt}</label>
          {styleSegments.length > 0 && (
            <span className="style-segments-header-meta">
              <small className="style-segments-count">
                {styleSegments.some((s) => s.preset || s.children.length > 1)
                  ? styleComposerUi.segmentCount.replace("{count}", String(styleSegments.length))
                  : styleComposerUi.artistCount.replace("{count}", String(styleSegments.length))}
              </small>
              <button
                type="button"
                className="style-segments-clear-btn"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  clearStylePromptAll();
                }}
              >
                {styleComposerUi.clearAll}
              </button>
            </span>
          )}
        </span>
        <StylePromptHorizontalInput
          id={stylePromptInputId}
          value={params.stylePrompt}
          placeholder={generateText.prompt.stylePlaceholder}
          ariaLabel={generateText.prompt.stylePrompt}
          language={settings?.language}
          onChange={(next) => setPromptField("stylePrompt", next)}
        />
      </div>
      <StylePromptComposer
        value={params.stylePrompt}
        presets={stylePromptPresets}
        segments={styleSegments}
        language={settings?.language}
        ariaLabel={generateText.prompt.stylePrompt}
        onChange={handleStyleComposerChange}
      />
      <div className="style-preset-row">
        <div className="style-preset-picker" ref={stylePresetPickerRef}>
          <button
            type="button"
            className="style-preset-trigger"
            aria-haspopup="listbox"
            aria-expanded={stylePresetMenuOpen}
            onClick={toggleStylePresetMenu}
          >
            <span>{styleTriggerSummary || generateText.prompt.stylePresetPlaceholder}</span>
            <Icon name="chevronDown" className={clsx("select-menu-chevron-inline", stylePresetMenuOpen && "open")} />
          </button>
        </div>
        <div className="style-preset-actions">
          <Button type="button" variant="secondary" onClick={saveStylePromptPreset}>
            <Icon name="pin" /> {generateText.prompt.stylePresetSave}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!selectedStylePreset}
            onClick={() => selectedStylePreset && setStyleImageManagerPresetId(selectedStylePreset.id)}
          >
            <Icon name="eye" /> {generateText.prompt.stylePresetImages} {selectedStylePreset ? `${(selectedStylePreset.previewImages ?? []).length}/9` : ""}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={!selectedStylePresetId}
            onClick={() => void deleteStylePromptPreset()}
          >
            <Icon name="trash" /> {generateText.prompt.stylePresetDelete}
          </Button>
        </div>
      </div>
      {styleMenuPresent && (
        <StylePresetMenu
          menuRef={stylePresetMenuRef}
          open={stylePresetMenuOpen}
          redesign={redesign}
          position={stylePresetMenuPosition}
          stylePromptPresetGroups={stylePromptPresetGroups}
          sortedPresets={sortedStylePromptPresets}
          language={settings?.language}
          selectedGroup={selectedStylePresetGroup}
          selectedPresetId={selectedStylePresetId}
          includedPresetIds={includedStylePresetIds}
          initialActionId={initialStyleActionId}
          styleComposerUi={styleComposerUi}
          placeholderText={generateText.prompt.stylePresetPlaceholder}
          deleteText={generateText.prompt.stylePresetDelete}
          t={t}
          f={f}
          onSelectGroup={setSelectedStylePresetGroup}
          onApplyPreset={(id) => void applyStylePromptPreset(id)}
          onTogglePreset={(id) => void toggleStylePromptPreset(id)}
          onEditPreset={handleEditStylePreset}
          onMovePreset={moveStylePromptPreset}
          onDeletePreset={deleteStylePromptPreset}
          onDeleteGroup={(group) => void deleteStylePromptGroup(group)}
          onCreateGroup={handleCreateStyleGroupOpen}
        />
      )}
      {styleNamePrompt && (
        <InputModal
          title={styleNamePrompt.presetId ? characterPresetText(settings?.language).rename : generateText.prompt.stylePresetSave}
          label={generateText.prompt.stylePresetNamePrompt}
          initial={styleNamePrompt.fallbackName}
          initialRating={stylePromptPresets.find(p => p.id === styleNamePrompt.presetId)?.rating ?? 0}
          onConfirm={(value, rating) => void confirmSaveStylePromptPreset(value, rating).catch(error => setToast(String(error)))}
          onClose={() => setStyleNamePrompt(null)}
        />
      )}
      {styleImageManagerPreset && (
        <StylePresetImagesModal
          preset={styleImageManagerPreset}
          text={generateText.prompt}
          onImport={() => void importStylePresetImages(styleImageManagerPreset)}
          onDropImages={(paths) => void importDroppedStylePresetImages(styleImageManagerPreset, paths)}
          onReplace={(image, sourcePath) => void replaceStylePresetImage(styleImageManagerPreset, image, sourcePath)}
          onDelete={(image) => void deleteStylePresetImage(styleImageManagerPreset, image)}
          onClose={() => setStyleImageManagerPresetId("")}
        />
      )}
      {chipOpen && <CapsuleEditor title={generateText.prompt.capsuleTitle} value={promptValue} onChange={value=>setPromptField(promptKey,value)} onAdd={appendChip} onClose={()=>setChipOpen(false)} language={settings?.language}>
            <CapsuleTagBrowser selectedPrompt={promptValue} query={chipQuery} onQueryChange={setChipQuery} onPick={appendChip}
              searchPlaceholder={generateText.prompt.capsuleSearchPlaceholder} language={settings?.language} />
      </CapsuleEditor>}
      {redesign && quickActions}
      <div className="prompt-tabs" data-panel-section="prompt">
        <button className={clsx(promptTab === "positive" && "active")} onClick={() => setPromptTab("positive")}>
          {generateText.prompt.positivePrompt}
        </button>
        {!mediumEffort && <button className={clsx(promptTab === "negative" && "active")} onClick={() => setPromptTab("negative")}>
          {generateText.prompt.negativePrompt}
        </button>}

      </div>
      <div className="prompt-editor" data-external-find="true" onKeyDownCapture={e=>{
        if(!e.currentTarget.contains(e.target as Node)||e.nativeEvent.isComposing)return;
        if(e.key==='Escape'&&showPromptMore){setShowPromptMore(false);return;}
        if(!(e.target instanceof HTMLTextAreaElement)||!(e.ctrlKey||e.metaKey)||e.altKey)return;
        const key=e.key.toLowerCase();
        if(key==='z'||key==='y'){e.preventDefault();e.stopPropagation();if(key==='y'||e.shiftKey)promptHistory.redo();else promptHistory.undo();}
      }}>
      <PromptTextarea key={promptTab}
        value={promptValue}
        readOnly={promptTab === "negative" && mediumEffort}
        hideFindButton
        findToggleRef={promptFindToggleRef}
        onFindingChange={setPromptFinding}
        onChange={(v) => { if (promptTab !== "negative" || !mediumEffort) promptHistory.commit(v,true); }}
        model={params.model}
        enabled={settings?.autoComplete ?? true}
        placeholder={promptTab === "positive" ? generateText.prompt.positivePlaceholder : generateText.prompt.negativePlaceholder}
      />
      <SlidingPromptToolbar language={settings?.language} onCollapse={()=>setShowPromptMore(false)}>
      <PromptToolbarArrangement scope={promptTab} language={settings?.language} label={editorText.more} open={showPromptMore} onOpenChange={setShowPromptMore}
        fixed={<>
          <CompactIconButton label={editorText.undo} icon="undo" disabled={!promptHistory.canUndo} onClick={()=>promptHistory.undo()}/>
          <CompactIconButton label={editorText.redo} icon="redo" disabled={!promptHistory.canRedo} onClick={()=>promptHistory.redo()}/>
        </>}
        bar={[
          promptAction('translation',translationText(settings?.language).title,<CompactIconButton label={translationText(settings?.language).title} icon="globe" aria-haspopup="dialog" onClick={translatePrompt} disabled={!promptValue.trim()}/>),
          ...(promptTab==='positive' ? [
            promptAction('optimize',editorText.optimize,<CompactIconButton label={editorText.optimize} icon="wand" aria-haspopup="dialog" onClick={()=>setAssistantKind('optimize')} disabled={!effectivePositivePrompt.trim()}/>),
            promptAction('custom',editorText.custom,<CompactIconButton label={editorText.custom} icon="sparkles" aria-haspopup="dialog" onClick={()=>setAssistantKind('custom')}/>),
          ] : []),
          promptAction('weights',generateText.prompt.weightAdjust,<CompactIconButton label={`${generateText.prompt.weightAdjust} (${weightTags.length})`} icon="sliders" aria-expanded={showWeights} aria-haspopup="dialog" onClick={()=>setShowWeights(v=>!v)} disabled={weightTags.length===0}/>),
          promptAction('capsule',generateText.prompt.capsuleTitle,<CompactIconButton label={generateText.prompt.capsuleTitle} icon="dice" aria-haspopup="dialog" aria-expanded={chipOpen} onClick={()=>setChipOpen(true)}/>),
        ]}
        overflow={[
          promptTab==='positive'
            ? promptAction('presets',promptToolExtraLabel(settings?.language,'presets'),<PositivePromptPresetControl compact value={effectivePositivePrompt} onApply={value=>setPromptField("positivePrompt",value)}/>)
            : promptAction('negative-library',promptToolExtraLabel(settings?.language,'negative-library'),<NegativePromptLibraryControl value={params.negativePrompt} onApply={value=>setPromptField("negativePrompt",value)}/>),
          promptAction('normalize',generateText.prompt.normalize,<CompactIconButton label={generateText.prompt.normalize} icon="sparkles" onClick={()=>setShowNormalize(true)} disabled={!promptValue.trim()}/>),
          promptAction('autocomplete',(settings?.autoComplete??true)?generateText.prompt.autocompleteOn:generateText.prompt.autocompleteOff,<CompactIconButton label={(settings?.autoComplete??true)?generateText.prompt.autocompleteOn:generateText.prompt.autocompleteOff} icon="bulb" role="switch" aria-checked={settings?.autoComplete??true} onClick={()=>void toggleAutoComplete()}/>),
          ...(promptTab==="positive"?[promptAction('chunks',promptToolExtraLabel(settings?.language,'chunks'),<PromptChunkControl compact value={effectivePositivePrompt} onApply={value=>setPromptField("positivePrompt",value)} placement="top-right"/>)]:[]),
          promptAction('restore',generateText.prompt.restore,translateBackup[promptKey]!=null&&<CompactIconButton label={generateText.prompt.restore} icon="undo" onClick={restoreTranslate}/>),
        ]} />
    </SlidingPromptToolbar>
      <PromptResizeHandle language={settings?.language}/>
      </div>
      {showTranslation&&<TranslationPreview currentValue={promptValue} context={JSON.stringify([promptKey,!!promptOverride])} language={settings?.language} onClose={()=>setShowTranslation(false)} onApply={(next,expected,expectedContext)=>{
        if(expectedContext!==JSON.stringify([promptKey,!!promptOverride])||latestPromptValues.current[promptKey]!==expected){setToast(editorText.stale);return false;}
        setTranslateBackup(backup=>({...backup,[promptKey]:expected}));setPromptValue(next);return true;
      }}/>}
      {assistantKind&&<PromptAssistant kind={assistantKind} currentValue={effectivePositivePrompt} context={assistantContext} mode={assistantMode} version={assistantVersion} edition={assistantEdition} language={settings?.language} onClose={()=>setAssistantKind(null)} onApply={(next,expected)=>{
        if(latestPromptValues.current.positivePrompt!==expected)return false;
        positiveHistory.commit(next);return true;
      }}/>}
      {showWeights && <PromptWeightPanel title={generateText.prompt.weightAdjust} closeLabel={editorText.cancel} onClose={()=>setShowWeights(false)}>
        <PromptWeightControls value={promptValue} language={settings?.language} onChange={setPromptValue}/>
      </PromptWeightPanel>}
      <div className="token-counter">
        <div className="token-counter-actions">
          <PromptFindButton
            language={normalizeAppLanguage(settings?.language)}
            className={clsx("prompt-footer-btn", "prompt-find-footer-btn", promptFinding && "active")}
            active={promptFinding}
            testId="prompt-find-btn"
            onClick={() => promptFindToggleRef.current?.()}
          />
          <button
            type="button"
            className="prompt-footer-btn prompt-clear-btn"
            data-testid="prompt-clear-btn"
            title={generateText.prompt.clearPromptTitle}
            aria-label={generateText.prompt.clearPromptTitle}
            disabled={!promptValue || (promptTab === "negative" && mediumEffort)}
            onClick={() => {
              if (!promptValue || (promptTab === "negative" && mediumEffort)) return;
              promptHistory.commit("");
              setToast(generateText.prompt.clearPromptToast);
            }}
          >
            <Icon name="eraser" />
            <span>{generateText.prompt.clearPrompt}</span>
          </button>
        </div>
        {tagCount > 0 && (
          <div className="token-counter-stats">
            <span>{tagCount} {generateText.prompt.tagUnit}</span>
            <span className={clsx(tokenWarn && "token-warn")}>
              ≈{tokenEst} tokens{tokenWarn ? <> <Icon name="warning" /> {generateText.prompt.tokenLimitExceeded}</> : ""}
            </span>
          </div>
        )}
      </div>
      {!redesign && quickActions}
      {imageToImage && workbenchImage && (
        <div className="i2i-size-control">
          <div className="i2i-size-mode" role="group" aria-label={t("i2i.sizeMode")}>
            <button
              type="button"
              className={clsx(i2iSizeMode === "adaptive" && "active")}
              onClick={() => setI2ISizeMode("adaptive")}
            >
              {t("i2i.sizeAdaptive")}
            </button>
            <button
              type="button"
              className={clsx(i2iSizeMode === "custom" && "active")}
              onClick={() => setI2ISizeMode("custom")}
            >
              {t("i2i.sizeCustom")}
            </button>
          </div>
          <small>
            {i2iSizeMode === "adaptive"
              ? f("i2i.sizeAdaptivePath", {
                  source: `${workbenchImage.width}×${workbenchImage.height}`,
                  output: `${adaptiveI2ISize.width}×${adaptiveI2ISize.height}`,
                })
              : f("i2i.sizeCustomPath", { output: `${params.width}×${params.height}` })}
          </small>
        </div>
      )}
      {resolvePromptSizeSlot(sizeControls, includeSize && <ResolutionPicker width={params.width} height={params.height} language={settings?.language} onChange={({width,height})=>{if(imageToImage)setI2ISizeMode("custom");setParam("width",width);setParam("height",height);}}>
      <div className="size-row">
        <CommittedNumberInput
          label={generateText.prompt.width}
          value={params.width}
          min={NAI_MIN_DIMENSION}
          max={maxNAIDimensionFor(params.height)}
          step={NAI_DIMENSION_STEP}
          normalize={(value) =>
            snapNAIDimensionWithinArea(value, params.height, params.width)
          }
          onCommit={(value) => {
            if (imageToImage) setI2ISizeMode("custom");
            setParam("width", value);
          }}
        />
        <span>×</span>
        <CommittedNumberInput
          label={generateText.prompt.height}
          value={params.height}
          min={NAI_MIN_DIMENSION}
          max={maxNAIDimensionFor(params.width)}
          step={NAI_DIMENSION_STEP}
          normalize={(value) =>
            snapNAIDimensionWithinArea(value, params.width, params.height)
          }
          onCommit={(value) => {
            if (imageToImage) setI2ISizeMode("custom");
            setParam("height", value);
          }}
        />
      </div>
      <small className="dimension-input-hint">{t("size.commitHint")}</small>
      </ResolutionPicker>)}
      <div className="seed-mode-switch">
        <button
          type="button"
          className={clsx(params.seedMode === "random" && "active")}
          onClick={() => setParam("seedMode", "random")}
        >
          <Icon name="dice" /> {generateText.prompt.randomSeed}
        </button>
        <button
          type="button"
          className={clsx(params.seedMode === "fixed" && "active")}
          onClick={() => {
            setParam("seedMode", "fixed");
          }}
        >
          <Icon name="pin" /> {generateText.prompt.fixedSeed}
        </button>
      </div>
      {params.seedMode === "fixed" && (
        <div className="seed-row">
          <NumberInput label={generateText.prompt.fixedSeedValue} value={params.seed} min={0} max={MAX_NAI_SEED} onChange={(v) => setParam("seed", v)} />
          <Button
            className="seed-randomize-button"
            title={generateText.prompt.randomizeSeedTitle}
            onClick={() => setParam("seed", Math.floor(Math.random() * MAX_NAI_SEED) + 1)}
          >
            <Icon name="swap" />
          </Button>
        </div>
      )}
      {supportsNAIVariety(params.model) && (
        <label className="checkbox-line">
          <input type="checkbox" checked={params.variety} onChange={(e) => setParam("variety", e.target.checked)} />
          <span>{generateText.prompt.variety}</span>
        </label>
      )}
      {styleGroupPromptOpen && (
        <InputModal
          title={t("prompt.styleGroupCreate")}
          label={t("prompt.styleGroupName")}
          initial=""
          onConfirm={(value) => void createStylePromptGroup(value)}
          onClose={() => setStyleGroupPromptOpen(false)}
        />
      )}
      {redesign ? <Button
        className={clsx("full prompt-advanced-button", showAdvanced && "is-panel-open")}
        aria-expanded={showAdvanced}
        onClick={toggleAdvancedModal}
      >
        <IconText icon="settings">{generateText.prompt.advancedParams.replace(/\.{2,}|…$/g, "").trim()}</IconText>
        <span className="advanced-summary">{advancedParamsSummary(params, settings?.language)}</span>
        <Icon name="chevronRight" className={clsx("prompt-advanced-chevron", showAdvanced && "is-open")} />
      </Button> : <Button className="full prompt-advanced-button" onClick={() => setShowAdvanced(true)}>
        <IconText icon="settings">{generateText.prompt.advancedParams}</IconText>
      </Button>}
      {renderAdvanced && <AdvancedParamsModal closing={!showAdvanced} onClose={() => setShowAdvanced(false)} />}
      {renderVibeModal && <VibeTransferModal closing={!showVibeModal} focusSection={redesign ? vibeSection : undefined} onClose={() => setShowVibeModal(false)} />}
      {renderCharModal && <CharCaptionsModal backdrop={imageToImage && workbenchImage ? {
        src: workbenchImage.fileUrl, ...(i2iSizeMode === "adaptive" ? adaptiveI2ISize : {width:params.width,height:params.height})
      } : undefined} closing={!showCharModal} onClose={() => setShowCharModal(false)} />}
      {showNormalize && (
        <PromptNormalizeModal
          value={promptValue}
          onApply={(next) => {
            setPromptValue(next);
            setShowNormalize(false);
            setToast(t("prompt.normalizedToast"));
          }}
          onClose={() => setShowNormalize(false)}
        />
      )}
    </>
  );
}

// ── Prompt standardization modal ──────────────────────────────────────────────
function PromptNormalizeModal({
  value,
  onApply,
  onClose,
}: {
  value: string;
  onApply: (next: string) => void;
  onClose: () => void;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const [opts, setOpts] = useState<NormalizeOptions>(DEFAULT_NORMALIZE_OPTIONS);
  const preview = useMemo(() => normalizePrompt(value, opts), [value, opts]);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <AppPortal>
      <div className="modal-backdrop normalize-backdrop" onMouseDown={onClose}>
        <div className="modal normalize-modal" onMouseDown={(e) => e.stopPropagation()}>
          <header>
            <h2>{t("normalize.title")}</h2>
            <button aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
          </header>
          <div className="normalize-body">
            <div className="normalize-options">
              {NORMALIZE_LABELS.map(({ key, label }) => (
                <label key={key} className="checkbox-line">
                  <input
                    type="checkbox"
                    checked={opts[key]}
                    onChange={(e) => setOpts((o) => ({ ...o, [key]: e.target.checked }))}
                  />
                  <span>{t(`normalize.option.${key}`) || label}</span>
                </label>
              ))}
            </div>
            <div className="normalize-preview">
              <small>{t("normalize.preview")}</small>
              <div className="normalize-preview-box">{preview || t("normalize.empty")}</div>
            </div>
          </div>
          <footer>
            <Button onClick={onClose}>{t("common.cancel")}</Button>
            <Button variant="primary" disabled={!preview.trim()} onClick={() => onApply(preview)}>
              {t("common.apply")}
            </Button>
          </footer>
        </div>
      </div>
    </AppPortal>
  );
}

// ── Workbench image upload ────────────────────────────────────────────────────
function WorkbenchImageUpload({ imageToImage = false }: { imageToImage?: boolean } = {}) {
  const language = useAppStore((state) => state.settings?.language);
  const workbenchImage = useAppStore((state) => imageToImage ? selectI2IInput(state) : state.workbenchImage);
  const loadWorkbenchImage = useAppStore((state) => state.loadWorkbenchImage);
  const loadWorkbenchFromPath = useAppStore((state) => state.loadWorkbenchFromPath);
  const clearWorkbenchImage = useAppStore((state) => state.clearWorkbenchImage);
  const [dragging, setDragging] = useState(false);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);

  function handleDragOver(event: React.DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDragging(true);
  }

  async function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDragging(false);
    const filePath = await droppedImagePath(event.dataTransfer);
    if (filePath) void loadWorkbenchFromPath(filePath, {restoreMetadata: useAppStore.getState().activeTab === "generate"});
  }

  return (
    <div
      className={clsx("wb-upload", dragging && "dragging")}
      onDragOver={handleDragOver}
      onDragLeave={() => setDragging(false)}
      data-image-paste="drop" tabIndex={0} onDrop={handleDrop}
    >
      {workbenchImage ? (
        <>
          <img src={workbenchImage.fileUrl} alt={t("workbench.loadedAlt")} className="wb-thumb" />
          <small>
            {workbenchImage.width || t("common.unknown")} × {workbenchImage.height || t("common.unknown")}
          </small>
          <div className="row-actions tight">
          <Button className="full" onClick={loadWorkbenchImage}>
            <IconText icon="↻">{t("workbench.reload")}</IconText>
          </Button>
            <Button variant="ghost" onClick={() => void clearWorkbenchImage()}>
              <IconText icon="✕">{t("workbench.clear")}</IconText>
            </Button>
          </div>
        </>
      ) : (
        <Button className="full" onClick={loadWorkbenchImage}>
          <IconText icon={<Icon name="folderOpen" />}>{t("workbench.load")}</IconText>
        </Button>
      )}
      
    </div>
  );
}

// ── Account + Run button ──────────────────────────────────────────────────────

function FeatureCostCard({
  label,
  feature,
  sizeOverride,
  i2iOverride,
  cfgScaleOverride,
}: {
  label: string;
  feature: AnlasQuoteFeature;
  sizeOverride?: { width: number; height: number };
  i2iOverride?: { strength: number; noise: number; upscaledEnhance: boolean };
  cfgScaleOverride?: number;
}) {
  const account = useAppStore((state) => state.account);
  const language = useAppStore((state) => state.settings?.language);
  const params = useAppStore((state) => state.params);
  const batchCount = useAppStore((state) => state.batchCount);
  const i2iParams = useAppStore((state) => state.i2iParams);
  const i2iSizeMode = useAppStore((state) => state.i2iSizeMode);
  const inpaintStrength = useAppStore((state) => state.inpaintStrength);
  const inpaintModel = useAppStore((state) => state.inpaintModel);
  const inpaintMask = useAppStore((state) => state.inpaintMask);
  const upscaleScale = useAppStore((state) => state.upscaleScale);
  const directorTool = useAppStore((state) => state.directorTool);
  const workbenchImage = useAppStore((state) => feature === "i2i" && !i2iOverride ? selectI2IInput(state) : state.workbenchImage);
  const vibeCount = useAppStore((state) => state.vibeImages.length);
  const preciseCount = useAppStore((state) => state.preciseReferences.length);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const currentAnlasSpent = useAppStore((state) => state.currentAnlasSpent);
  const lastAnlasSpent = useAppStore((state) => state.lastAnlasSpent);
  const station = useAppStore(s => Boolean(s.settings?.naiPointsAccount && (feature === "generate" || feature === "i2i")));
  const revision = useAppStore(s => s.settings?.naiAccountRevision);
  const quoteCount = station && isGenerating && feature === "generate" ? 1 : batchCount;
  const [priceAttempt, retryPrice] = useState(0);
  const [quoteState, setQuoteState] = useState<ScopedAnlasQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const balance = account.anlasBalance;
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const quoteKey = JSON.stringify({
    sizeOverride, i2iOverride, cfgScaleOverride, station, revision, priceAttempt, quoteCount,
    ...(station ? {cfgScale:cfgScaleOverride ?? params.cfgScale,sampler:params.sampler,noise:i2iOverride?.noise ?? i2iParams.noise} : {}),
    feature,
    model: params.model,
    effort: params.effort,
    accountId: account.accountId,
    opusUsage: account.opusUsage,
    width: params.width,
    height: params.height,
    steps: params.steps,
    smea: params.smea,
    smeaDyn: params.smeaDyn,
    batchCount,
    strength: i2iParams.strength,
    i2iSizeMode,
    inpaintStrength,
    inpaintModel,
    hasMask: Boolean(inpaintMask),
    upscaleScale,
    directorTool,
    workbenchPath: workbenchImage?.filePath ?? "",
    workbenchWidth: workbenchImage?.width ?? 0,
    workbenchHeight: workbenchImage?.height ?? 0,
    vibeCount,
    preciseCount,
    hasToken: account.hasToken,
    tierLevel: account.tierLevel,
    active: account.hasActiveSubscription,
    balance,
  });

  const quote = visibleAnlasQuote(quoteState, quoteKey, account.accountId);
  const setLatestSingleQuote = useAppStore((s) => s.setLatestSingleQuote);

  useEffect(() => {
    if (typeof setLatestSingleQuote !== "function") return;
    if (!quote || !quote.ok || quote.billingContext === "independent-relay") {
      setLatestSingleQuote(null);
      return;
    }
    if (quote.billingContext === "langbai-points" && typeof quote.perRequestPoints === "number") {
      setLatestSingleQuote({ feature, amount: quote.perRequestPoints, isRelay: true });
      return;
    }
    if (typeof quote.amount === "number") {
      setLatestSingleQuote({
        feature,
        amount: Math.ceil(quote.amount / Math.max(1, quoteCount)),
        isRelay: false,
      });
      return;
    }
    setLatestSingleQuote(null);
  }, [quote, feature, quoteCount, setLatestSingleQuote]);

  useEffect(() => () => {
    if (typeof setLatestSingleQuote === "function") setLatestSingleQuote(null);
  }, [setLatestSingleQuote]);

  useEffect(() => {
    let cancelled = false;
    setQuoteState(null);
    if (!account.hasToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    let pending = false;
    let lastStart = 0;
    const readQuote = () => {
      if (cancelled || pending || (station && document.visibilityState === "hidden")) return;
      pending = true;
      lastStart = Date.now();
      const quoteSize = sizeOverride ?? (feature === "i2i" && i2iSizeMode === "adaptive" && workbenchImage
          ? adaptiveNAIImageSize(workbenchImage.width, workbenchImage.height, params)
          : { width: params.width, height: params.height });
      const quoteParams = {
        ...params,
        ...quoteSize,
        ...(cfgScaleOverride !== undefined ? { cfgScale: cfgScaleOverride } : {}),
        stylePrompt: "",
        positivePrompt: "quote",
        negativePrompt: "",
      };
      const extras = {
        vibeImages: Array.from({ length: vibeCount }, () => ({ base64: "", infoExtracted: 1, strength: 1 })),
        charCaptions: [],
        preciseReferences: Array.from({ length: preciseCount }, () => ({
          base64: "",
          type: "character" as const,
          strength: 1,
          fidelity: 1,
        })),
      };
      void window.naiDesktop
        .quoteAnlas({
          feature,
          params: quoteParams,
          extras,
          batchCount:quoteCount,
          i2iParams: { ...i2iParams, ...i2iOverride },
          inpaintStrength,
          inpaintNoise: 0,
          inpaintModel,
          maskBase64: inpaintMask,
          upscaleScale,
          directorTool,
          image: workbenchImage
            ? { width: workbenchImage.width, height: workbenchImage.height }
            : null,
          account,
        })
        .then((result) => {
          if (!cancelled && (account.accountId === undefined || result.accountId === account.accountId)) {
            setQuoteState({ key: quoteKey, quote: result });
          }
        })
        .catch(() => {
          if (!cancelled) setQuoteState({ key: quoteKey, quote: {
            ok: false, source: "unavailable", accountId: account.accountId,
            message: "Generation preview quote unavailable; this preview submits no generation request.",
          } });
        })
        .finally(() => {
          pending = false;
          if (!cancelled) setLoading(false);
        });
    };
    const timer = window.setTimeout(readQuote, 250);
    // Only poll the station's read-only price route; never submit a generation.
    const refreshVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastStart >= 1000) readQuote();
    };
    const interval = station ? window.setInterval(readQuote, 30_000) : undefined;
    if (station) {
      window.addEventListener("focus", refreshVisible);
      window.addEventListener("online", refreshVisible);
      document.addEventListener("visibilitychange", refreshVisible);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (interval !== undefined) window.clearInterval(interval);
      if (station) {
        window.removeEventListener("focus", refreshVisible);
        window.removeEventListener("online", refreshVisible);
        document.removeEventListener("visibilitychange", refreshVisible);
      }
    };
  }, [quoteKey]);

  if (station) {
    const size = sizeOverride ?? (feature==="i2i" && i2iSizeMode==="adaptive" && workbenchImage ? adaptiveNAIImageSize(workbenchImage.width,workbenchImage.height,params) : params);
    const effective = effectiveNAIEffortParams(params);
    return <StationPriceCard quote={quote} count={quoteCount} loading={loading} retry={()=>retryPrice(n=>n+1)} language={language} balance={balance}
      config={{action:feature==="i2i"?"i2i":"t2i",model:effective.model,width:size.width,height:size.height,steps:effective.steps,refs:preciseCount,vibes:vibeCount}} />;
  }
  const display = anlasBillingDisplay({ quote, language, loading });
  const { sourceLabel, primary, secondary, isReferenceOnly } = display;
  const actualText = isGenerating
    ? currentAnlasSpent != null
      ? f("cost.currentSpent", { amount: currentAnlasSpent })
      : t("cost.waitingActual")
    : lastAnlasSpent != null
      ? f("cost.lastSpent", { amount: lastAnlasSpent })
      : t("cost.actualHint");

  return (
    <div
      className={clsx(
        "cost-row cost-card",
        isGenerating && "cost-live",
        !isReferenceOnly && quote?.amount === 0 && "cost-free",
        !isReferenceOnly && quote?.insufficient && "cost-warn",
        !loading && (!quote || !quote.ok) && "cost-card-unavailable",
      )}
    >
      <div>
        <span>{display.title}</span>
        <small>{sourceLabel || t("cost.readingHint")}</small>
      </div>
      <strong className="cost-primary">{primary}</strong>
      {secondary && <small className="cost-balance cost-reference">{secondary}</small>}
      <small className="cost-balance">
        {isReferenceOnly ? t("cost.relayActualHint") : <>{f("cost.balance", { balance: balance ?? t("common.unknown") })}{account.stale ? t("cost.cached") : ""} · {actualText}</>}
        {!isReferenceOnly && quote?.insufficient ? t("cost.insufficient") : ""}
        {!isReferenceOnly && feature === "generate" && quote?.amount === 0 && isNAIV5Model(params.model) && estimateOpusUsagePercent(params, batchCount) != null && <span className="effort-usage-estimate"> · V5 ≈{estimateOpusUsagePercent(params, batchCount)!.toFixed(3)}% · {effortText(language).remaining}: ≈{estimateOpusImages(params, account.opusUsage?.isNegative ? 0 : account.opusUsage?.percent ?? 0)}</span>}
        {!isReferenceOnly && feature === "generate" && quote?.ok && quote.amount != null && quote.amount > 0 && balance != null && <span className="effort-paid-remaining"> · {effortText(language).remaining}: ≈{Math.floor(balance / (quote.amount / batchCount))}</span>}
      </small>
    </div>
  );
}

// Collapsible queue panel shown while a main-generate queue is running. Adapted
// to the app's compact left-footer style rather than a full-screen queue board.
function QueuePanel() {
  const wait = useAppStore(s=>s.relayWait);
  const queue = useAppStore((state) => state.generationQueue);
  const collapsed = useAppStore((state) => state.queueCollapsed);
  const toggleCollapsed = useAppStore((state) => state.toggleQueueCollapsed);
  const removeJob = useAppStore((state) => state.removeQueueJob);
  const clearQueue = useAppStore((state) => state.clearQueue);
  const progress = useAppStore((state) => state.queueProgress);
  const queuePaused = useAppStore((state) => state.queuePaused);
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);

  const done = progress ? progress.done + progress.failed : 0;
  const total = progress?.total ?? 1 + queue.length;
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  // Everything not yet done and not the single running image is "queued" — this
  // includes both manually-enqueued jobs AND the remaining initial-batch images.
  const queued = Math.max(0, total - done - 1);
  // The initial-batch remainder has no per-item snapshot; show it as a summary.
  const batchPending = Math.max(0, queued - queue.length);

  return (
    <div className="queue-panel">
      <div className="queue-panel-head">
        <span className="queue-panel-title">
          {t("queue.title")}{queued > 0 ? f("queue.queued", { count: queued }) : ""}
        </span>
        <div className="queue-panel-actions">
          {queued > 0 && (
            <button type="button" className="queue-mini-btn" onClick={() => clearQueue()}>
              {t("queue.clear")}
            </button>
          )}
          <button
            type="button"
            className="queue-mini-btn queue-collapse-btn"
            onClick={toggleCollapsed}
            aria-label={collapsed ? t("queue.expand") : t("queue.collapse")}
          >
            <Icon name="chevronRight" className={clsx("disclosure-chevron", !collapsed && "open")} />
          </button>
        </div>
      </div>
      <div className="queue-progressbar">
        <div className="queue-progressbar-fill" style={{ width: `${pct}%` }} />
      </div>
      <AnimatedCollapse open={!collapsed}>{<ul className="queue-list">
          {!wait && <li className="queue-item queue-item-running">
            <span className="queue-spinner" />
            <span className="queue-item-label">
              {queuePaused ? t("queue.paused") : t("queue.running")}
            </span>
          </li>}
          {queue.map((job) => (
            <li className="queue-item" key={job.id}>
              {job.quotePending ? <span className="queue-spinner" aria-hidden="true" /> : null}
              <span className="queue-item-label" title={job.label}>
                {job.label}{job.quotePending ? ` · ${t("queue.adding")}` : ""}
              </span>
              <span className="queue-item-time">
                {new Date(job.addedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
              </span>
              <button
                type="button"
                className="queue-item-remove"
                onClick={() => removeJob(job.id)}
                aria-label={t("queue.remove")}
                title={t("queue.remove")}
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
          {batchPending > 0 && (
            <li className="queue-item queue-item-batch">
              <span className="queue-item-label">{f("queue.batchPending", { count: batchPending })}</span>
            </li>
          )}
        </ul>}</AnimatedCollapse>
    </div>
  );
}

// Concurrent job tracker for convert/反推 — unlike QueuePanel above, there's no
// serial drain loop: every submission fires immediately, so more than one
// entry can be "processing" at once. Shared by both tools; each caller passes
// its own job list + collapse state from the store.
function TextToolQueuePanel({
  jobs,
  collapsed,
  onToggleCollapsed,
  onRemoveJob,
}: {
  jobs: TextToolJob[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onRemoveJob: (id: string) => void;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  if (jobs.length === 0) return null;
  const processingCount = jobs.filter((job) => job.status === "processing").length;
  return (
    <div className="queue-panel texttool-panel">
      <div className="queue-panel-head">
        <span className="queue-panel-title">
          {t("textTool.queueTitle")}
          {processingCount > 0 ? ` · ${processingCount}` : ""}
        </span>
        <div className="queue-panel-actions">
          <button
            type="button"
            className="queue-mini-btn queue-collapse-btn"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? t("queue.expand") : t("queue.collapse")}
          >
            <Icon name="chevronRight" className={clsx("disclosure-chevron", !collapsed && "open")} />
          </button>
        </div>
      </div>
      <AnimatedCollapse open={!collapsed}>{<ul className="queue-list">
          {jobs.map((job) => (
            <li className={clsx("queue-item", job.status === "processing" && "queue-item-running")} key={job.id}>
              {job.status === "processing" && <span className="queue-spinner" />}
              <span className="queue-item-label" title={job.message || job.result || job.label}>
                {job.status === "failed" ? <><Icon name="warning" /> {job.label}</> : job.status === "done" ? <><Icon name="check" /> {job.label}</> : job.label}
              </span>
              <span className="queue-item-time">
                {new Date(job.addedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
              </span>
              <button
                type="button"
                className="queue-item-remove"
                onClick={() => onRemoveJob(job.id)}
                aria-label={t("queue.remove")}
                title={t("queue.remove")}
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>}</AnimatedCollapse>
    </div>
  );
}

// Persisted convert/反推 history — reuses the same .queue-panel chrome, with
// its own (locally-collapsed-by-default) section rather than the shared
// queue-collapsed store flag, since browsing old results is secondary to
// watching active jobs.
function TextToolHistoryPanel({
  items,
  onDelete,
  onClear,
  onUse,
}: {
  items: TextToolHistoryItem[];
  onDelete: (id: string) => void;
  onClear: () => void;
  onUse: (result: string, warnings?: string[]) => void;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const [collapsed, setCollapsed] = useState(true);
  if (items.length === 0) return null;
  return (
    <div className="queue-panel texttool-panel">
      <div className="queue-panel-head">
        <span className="queue-panel-title">
          {t("textTool.historyTitle")} · {items.length}
        </span>
        <div className="queue-panel-actions">
          <button
            type="button"
            className="queue-mini-btn"
            onClick={async () => {
              if (await confirmAction(t("textTool.historyClearConfirm"))) onClear();
            }}
          >
            {t("textTool.historyClear")}
          </button>
          <button
            type="button"
            className="queue-mini-btn queue-collapse-btn"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? t("queue.expand") : t("queue.collapse")}
          >
            <Icon name="chevronRight" className={clsx("disclosure-chevron", !collapsed && "open")} />
          </button>
        </div>
      </div>
      <AnimatedCollapse open={!collapsed}>{<ul className="queue-list">
          {items.map((item) => (
            <TextToolHistoryItemRow key={item.id} item={item} onDelete={onDelete} onUse={onUse} />
          ))}
        </ul>}</AnimatedCollapse>
    </div>
  );
}

// Collapsed by default so a long history list stays scannable — the
// namePrompt/featurePrompt pair (or single result) only renders once this
// specific record is expanded, not inline for every item at once.
function TextToolHistoryItemRow({
  item,
  onDelete,
  onUse,
}: {
  item: TextToolHistoryItem;
  onDelete: (id: string) => void;
  onUse: (result: string, warnings?: string[]) => void;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const [expanded, setExpanded] = useState(false);
  const hasVariants = Boolean(item.variants && (item.variants.namePrompt.trim() || item.variants.featurePrompt.trim()));
  return (
    <li className="texttool-history-item">
      <div className="texttool-history-item-head">
        <span className="queue-item-time">
          {new Date(item.createdAt).toLocaleString("zh-CN", {
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
        <button
          type="button"
          className="queue-item-remove"
          onClick={() => onDelete(item.id)}
          aria-label={t("queue.remove")}
          title={t("queue.remove")}
        >
          <Icon name="close" />
        </button>
      </div>
      <button type="button" className="texttool-history-item-toggle" onClick={() => setExpanded((value) => !value)}>
        <span className="texttool-history-item-input">{item.input.trim() || item.result}</span>
        <Icon name="chevronRight" className={clsx("disclosure-chevron", expanded && "open")} />
      </button>
      <AnimatedCollapse open={expanded}>{hasVariants ? (
          <PromptVariantCards variants={item.variants ?? null} onUse={(result) => onUse(result, item.warnings)} />
        ) : (
          <button type="button" className="queue-mini-btn" onClick={() => onUse(item.result, item.warnings)}>
            {t("variant.use")}
          </button>
        )}</AnimatedCollapse>
    </li>
  );
}

// Settings section: configurable error-log path + open/view actions.
function LogSettingsSection({
  logDir,
  loggingEnabled,
  refreshSettings,
}: {
  logDir: string;
  loggingEnabled: boolean;
  refreshSettings: () => Promise<void>;
}) {
  const setToast = useAppStore((state) => state.setToast);
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const [info, setInfo] = useState<{ path: string; exists: boolean; sizeBytes: number } | null>(null);
  const refresh = useCallback(() => {
    void window.naiDesktop
      .getLogInfo()
      .then((i) => setInfo({ path: i.path, exists: i.exists, sizeBytes: i.sizeBytes }));
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh, logDir]);

  const setDir = async (dir: string) => {
    try { await window.naiDesktop.setSetting("logDir", dir); await refreshSettings(); return true; }
    catch (error) { setToast(error instanceof Error ? error.message : String(error)); return false; }
  };
  const choose = async () => {
    try { const dir = await window.naiDesktop.selectLogDir(); if (dir && await setDir(dir)) setToast(t("log.updatedPath")); }
    catch (error) { setToast(error instanceof Error ? error.message : String(error)); }
  };
  const openFile = async () => {
    const r = await window.naiDesktop.openLogFile();
    if (!r.ok) setToast(r.message || t("log.openFileFailed"));
  };
  const openDir = async () => {
    const r = await window.naiDesktop.openLogDir();
    if (!r.ok) setToast(r.message || t("log.openDirFailed"));
  };

  const toggleEnabled = async (v: boolean) => {
    await window.naiDesktop.setSetting("loggingEnabled", v);
    await refreshSettings();
    setToast(v ? t("log.enabled") : t("log.disabled"));
  };

  return (
    <>
      <Toggle
        checked={loggingEnabled}
        onChange={(v) => void toggleEnabled(v)}
        label={t("log.label")}
        description={t("log.desc")}
      />
      <label className="field">
        <span>{t("log.path")}</span>
        <StorageDirectoryInput settingKey="logDir" value={logDir} placeholder={t("log.placeholder")} disabled={!loggingEnabled} />
      </label>
      <p className="field-hint">
        {info ? (
          info.exists
            ? f("log.currentWithSize", { path: info.path, size: Math.max(1, Math.round(info.sizeBytes / 1024)) })
            : f("log.currentEmpty", { path: info.path })
        ) : ""}
      </p>
      <div className="row-actions">
        <Button onClick={choose}>
          <IconText icon={<Icon name="folder" />}>{t("log.chooseFolder")}</IconText>
        </Button>
        <Button onClick={openFile}>
          <IconText icon="↗">{t("log.openFile")}</IconText>
        </Button>
        <Button onClick={openDir}>
          <IconText icon="↗">{t("log.openDir")}</IconText>
        </Button>
        {logDir ? (
          <Button onClick={() => void setDir("")}>
            <IconText icon="↺">{t("log.reset")}</IconText>
          </Button>
        ) : null}
      </div>
    </>
  );
}

function PanelHeadAccountPill() {
  const account = useAppStore((state) => state.account);
  const model = useAppStore((state) => state.params.model);
  const language = useAppStore((state) => state.settings?.language);
  const refreshAccount = useAppStore((state) => state.refreshAccount);
  const [refreshing, setRefreshing] = useState(false);
  const [showOpusUsage, setShowOpusUsage] = useState(false);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  if (!account.hasToken) return null;
  const showV5Allowance =
    (account.tierLevel === 3 && Boolean(model && isNAIV5Model(model))) ||
    Boolean(account.opusUsage && model && isNAIV5Model(model));
  const usagePercent = account.opusUsage
    ? Math.round(Math.min(100, Math.max(0, account.opusUsage.isNegative ? 0 : account.opusUsage.percent)) * 10) / 10
    : null;
  const balanceText = account.anlasBalance ?? t("common.unknown");
  const title = showV5Allowance
    ? `${account.tierName ?? t("account.configured")} · ${f("account.anlas", { balance: balanceText })} · V5 ${usagePercent === null ? "--" : `${usagePercent}%`}`
    : `${account.tierName ?? t("account.configured")} · ${f("account.anlas", { balance: balanceText })}`;
  const handleClick = () => {
    if (showV5Allowance) {
      setShowOpusUsage(true);
      return;
    }
    if (refreshing) return;
    setRefreshing(true);
    void refreshAccount().finally(() => setRefreshing(false));
  };
  return (
    <>
      <button
        type="button"
        className={clsx("panel-head-account-pill", account.stale && "stale")}
        onClick={handleClick}
        disabled={!showV5Allowance && refreshing}
        title={showV5Allowance ? `${title} · ${t("opusUsage.open")}` : title}
        aria-label={showV5Allowance ? t("opusUsage.open") : title}
      >
        <span>{account.tierName ?? t("account.configured")} · {balanceText}</span>
        {showV5Allowance && <b>V5 {usagePercent === null ? "--" : `${usagePercent}%`}</b>}
      </button>
      {showV5Allowance && showOpusUsage && <OpusUsageDialog onClose={() => setShowOpusUsage(false)} />}
    </>
  );
}

function RedesignedGenerationProgress() {
  return useDesktopLayout() === "redesign" ? <GenerationProgressLine /> : null;
}

function CreateLowBalanceBanner({ openSettings }: { openSettings: () => void }) {
  const account = useAppStore((state) => state.account);
  const settings = useAppStore((state) => state.settings);
  const params = useAppStore((state) => state.params);
  const alert = useAppStore((state) => state.insufficientBalanceAlert);
  const latestSingleQuote = useAppStore((state) => state.latestSingleQuote);
  const refreshAccount = useAppStore((state) => state.refreshAccount);
  const clearAlert = useAppStore((state) => state.clearInsufficientBalanceAlert);
  const [refreshing, setRefreshing] = useState(false);

  if (!account.hasToken || settings?.imageProvider === "openai-images") return null;

  const copy = balanceUiText(settings?.language);
  const relayUrl = alert?.relayRechargeUrl ?? safeRelayRechargeUrl(settings?.apiBaseUrl, settings?.imageBaseUrl);
  const isRelay = alert ? alert.isRelay : Boolean(settings?.naiPointsAccount || relayUrl);
  const balance = account.anlasBalance ?? alert?.remainingBalance;
  const singleQuote =
    latestSingleQuote && latestSingleQuote.isRelay === isRelay
      ? latestSingleQuote.amount
      : undefined;
  const hasFreeOpus =
    !isRelay &&
    account.hasActiveSubscription === true &&
    (account.tierLevel ?? 0) >= 3 &&
    (!isNAIV5Model(params.model) ||
      (account.opusUsage?.isNegative !== true && (account.opusUsage?.percent ?? 100) > 0));
  const proactiveLow =
    !alert &&
    typeof balance === "number" &&
    (singleQuote !== undefined
      ? (singleQuote > 0 && balance < singleQuote) || (isRelay && balance <= 0 && singleQuote !== 0)
      : balance <= 0 && (isRelay || !hasFreeOpus));

  if (!alert && !proactiveLow) return null;

  const required = alert?.requiredPoints ?? singleQuote;
  const title = alert
    ? (isRelay ? copy.relayExhaustedTitle : copy.officialExhaustedTitle)
    : balance !== undefined && balance <= 0
      ? (isRelay ? copy.relayZeroTitle : copy.officialZeroTitle)
      : (isRelay ? copy.relayBelowQuoteTitle : copy.officialBelowQuoteTitle);
  const body = alert
    ? alert.message
    : copy.proactiveBody(balance ?? 0, required, isRelay);

  const doRefresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    void refreshAccount({ preserveStatus: Boolean(alert) }).finally(() => setRefreshing(false));
  };

  return (
    <div className="low-balance-banner" role="alert" data-testid="create-low-balance-banner">
      <div className="low-balance-banner-head">
        <strong>{title}</strong>
        {alert && (
          <button
            type="button"
            className="low-balance-banner-close"
            aria-label={copy.dismissLabel}
            onClick={clearAlert}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      <p className="low-balance-banner-body">{body}</p>
      <div className="low-balance-banner-actions">
        {relayUrl && (
          <Button
            variant="primary"
            className="btn-sm"
            onClick={() => void window.naiDesktop.openExternal(relayUrl)}
          >
            {copy.rechargeShort}
          </Button>
        )}
        <Button variant="secondary" className="btn-sm" onClick={openSettings}>
          {copy.accountSettings}
        </Button>
        <Button variant="ghost" className="btn-sm" disabled={refreshing} onClick={doRefresh}>
          {refreshing ? copy.refreshing : copy.refreshBalance}
        </Button>
      </div>
    </div>
  );
}

function InsufficientBalanceModal({ openSettings }: { openSettings: () => void }) {
  const open = useAppStore((state) => state.insufficientBalanceDialogOpen);
  const alert = useAppStore((state) => state.insufficientBalanceAlert);
  const account = useAppStore((state) => state.account);
  const language = useAppStore((state) => state.settings?.language);
  const dismiss = useAppStore((state) => state.dismissInsufficientBalanceDialog);
  const refreshAccount = useAppStore((state) => state.refreshAccount);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismiss]);

  if (!open || !alert) return null;
  const copy = balanceUiText(language);
  const unit = alert.isRelay ? copy.relayUnit : copy.officialUnit;
  const currentBalance = account.anlasBalance ?? alert.remainingBalance;
  const title = alert.isRelay ? copy.relayExhaustedTitle : copy.officialExhaustedTitle;

  const doRefresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    void refreshAccount({ preserveStatus: true }).finally(() => setRefreshing(false));
  };

  return (
    <AppPortal>
      <div
        className="modal-backdrop insufficient-balance-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) dismiss();
        }}
      >
        <section
          className="modal insufficient-balance-modal"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="insufficient-balance-title"
          data-testid="insufficient-balance-modal"
        >
          <header>
            <h2 id="insufficient-balance-title">{title}</h2>
            <button type="button" aria-label={copy.closeLabel} onClick={dismiss}>
              <Icon name="close" />
            </button>
          </header>
          <div className="insufficient-balance-body">
            <p className="insufficient-balance-message">{alert.message}</p>
            <div className="insufficient-balance-stats">
              <div>
                <span>{copy.remainingLabel}</span>
                <strong data-testid="insufficient-balance-remaining">
                  {currentBalance !== undefined ? `${currentBalance} ${unit}` : copy.unknown}
                </strong>
              </div>
              {alert.requiredPoints !== undefined && (
                <div>
                  <span>{copy.requiredLabel}</span>
                  <strong>{alert.requiredPoints} {unit}</strong>
                </div>
              )}
            </div>
          </div>
          <footer className="insufficient-balance-actions">
            <Button variant="ghost" disabled={refreshing} onClick={doRefresh}>
              {refreshing ? copy.refreshing : copy.refreshBalance}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                dismiss();
                openSettings();
              }}
            >
              {copy.accountSettings}
            </Button>
            {alert.relayRechargeUrl && (
              <Button
                variant="primary"
                onClick={() => {
                  const url = alert.relayRechargeUrl!;
                  dismiss();
                  void window.naiDesktop.openExternal(url);
                }}
              >
                {copy.rechargeRelay}
              </Button>
            )}
            <Button variant={alert.relayRechargeUrl ? "secondary" : "primary"} onClick={dismiss}>
              {copy.gotIt}
            </Button>
          </footer>
        </section>
      </div>
    </AppPortal>
  );
}

function AccountAndRunButton({
  label,
  onRun,
  openSettings,
  model,
  allowQueue = false,
  usesPreciseReferences = false,
  disabled = false,
  disabledReason = "",
}: {
  label: string;
  onRun: () => void;
  openSettings: () => void;
  model?: string;
  allowQueue?: boolean;
  usesPreciseReferences?: boolean;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const account = useAppStore((state) => state.account);
  const language = useAppStore((state) => state.settings?.language);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const cancel = useAppStore((state) => state.cancel);
  const togglePause = useAppStore((state) => state.togglePause);
  const queuePaused = useAppStore((state) => state.queuePaused);
  const waitingRelay = useAppStore(s=>s.relayWait);
  const stationBilling = useAppStore(s => Boolean(s.settings?.naiPointsAccount));
  const generationQueueLength = useAppStore((state) => state.generationQueue.length);
  const queueAdding = useAppStore((state) => state.queueAdding);
  const enqueueGeneration = useAppStore((state) => state.enqueueGeneration);
  const currentAnlasSpent = useAppStore((state) => state.currentAnlasSpent);
  const refreshAccount = useAppStore((state) => state.refreshAccount);
  const [refreshingAccount, setRefreshingAccount] = useState(false);
  const [showOpusUsage, setShowOpusUsage] = useState(
    () => new URLSearchParams(window.location.search).get("uiCapture") === "opusUsage",
  );
  const [accountDetailsCollapsed, setAccountDetailsCollapsed] = useState(
    () => localStorage.getItem("langbai.account-details-collapsed") === "1",
  );
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const showV5Allowance =
    (account.tierLevel === 3 && Boolean(model && isNAIV5Model(model))) ||
    Boolean(account.opusUsage && model && isNAIV5Model(model));
  const usagePercent = account.opusUsage
    ? Math.round(Math.min(100, Math.max(0, account.opusUsage.isNegative ? 0 : account.opusUsage.percent)) * 10) / 10
    : null;
  const params = useAppStore(state => state.params);
  const hasPrecise = useAppStore(state => state.settings?.imageProvider !== "openai-images" && Boolean(state.preciseReferences?.length));
  const mediumBlocked = usesPreciseReferences && hasPrecise && isNAIMediumEffort(params);
  const remainingImages = usagePercent === null ? null : estimateOpusImages(params, usagePercent);
  const refillPercent = account.opusUsage && account.opusUsage.timeUntilNextPercent > 0
    ? Math.round((86_400 / account.opusUsage.timeUntilNextPercent) * 10) / 10
    : null;
  const refillImages = refillPercent === null ? null : estimateOpusImages(params, refillPercent);
  async function refreshBalance() {
    setRefreshingAccount(true);
    try {
      await refreshAccount();
    } finally {
      setRefreshingAccount(false);
    }
  }
  function toggleAccountDetails() {
    setAccountDetailsCollapsed((collapsed) => {
      const next = !collapsed;
      localStorage.setItem("langbai.account-details-collapsed", next ? "1" : "0");
      return next;
    });
  }
  return (
    <div className="left-footer generation-run-footer">
      <div className="generation-run-details">
      <div className={clsx("account-details-shell", accountDetailsCollapsed && "collapsed")}>
        <button
          type="button"
          className="account-details-toggle"
          onClick={toggleAccountDetails}
          aria-expanded={!accountDetailsCollapsed}
          aria-label={accountDetailsCollapsed ? t("account.expandDetails") : t("account.collapseDetails")}
          title={accountDetailsCollapsed ? t("account.expandDetails") : t("account.collapseDetails")}
        >
          <span className="account-details-toggle-copy">
            <strong>{account.hasToken ? account.tierName ?? t("account.configured") : t("account.notSet")}</strong>
            {accountDetailsCollapsed && (
              <small>
                {f("account.anlas", { balance: account.anlasBalance ?? t("common.unknown") })}
                {showV5Allowance ? ` · V5 ${usagePercent === null ? "--" : `${usagePercent}%`}` : ""}
              </small>
            )}
          </span>
          <Icon name="chevronRight" className={clsx("disclosure-chevron", !accountDetailsCollapsed && "open")} />
        </button>
        <AnimatedCollapse open={!accountDetailsCollapsed}>{<div className="account-details-content">
            <div className="account-mini">
              <div>
                <strong>{t("account.balanceTitle")}</strong>
                <small>
                  {f("account.anlas", { balance: account.anlasBalance ?? t("common.unknown") })}
                  {account.expiresAt ? f("account.expires", { date: account.expiresAt }) : ""}
                </small>
              </div>
              <button type="button" onClick={() => void refreshBalance()} disabled={!account.hasToken || refreshingAccount}>
                {refreshingAccount ? t("account.refreshing") : t("account.refresh")}
              </button>
            </div>
            {!showV5Allowance && !account.hasToken && (
              <p className="account-allowance-empty" role="status">
                {t("account.allowanceSignIn")}
              </p>
            )}
            {showV5Allowance && (
              <button
                type="button"
                className={`account-opus-usage${account.stale ? " stale" : ""}`}
                aria-label={account.stale ? t("opusUsage.stale") : t("opusUsage.open")}
                onClick={() => setShowOpusUsage(true)}
              >
                <span className="account-opus-main">
                  <span className="account-opus-label">V5</span>
                  <span className="account-opus-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={usagePercent ?? 0}>
                    <span style={{ width: `${usagePercent ?? 0}%` }} />
                  </span>
                  <strong>{usagePercent === null ? "--" : `${usagePercent}%`}</strong>
                  <em>{remainingImages === null ? t("opusUsage.unavailable") : f("opusUsage.compactImages", { images: remainingImages })}</em>
                </span>
                <small className="account-opus-explanation">
                  {refillPercent === null || refillImages === null
                    ? t("opusUsage.compactRule")
                    : f("opusUsage.compactExplanation", { percent: refillPercent, images: refillImages })}
                </small>
              </button>
            )}
          </div>}</AnimatedCollapse>
      </div>
      </div>
      {mediumBlocked && <div className="run-disabled-reason" role="status">{t("reference.preciseMedium")}</div>}
      {!account.hasToken ? (
        <Button variant="primary" className="full" onClick={openSettings}>
          <IconText icon={<Icon name="key" />}>{t("account.setupFirst")}</IconText>
        </Button>
      ) : (
        <div className="run-state-swap">
          <div
            className={clsx("run-state-pane", isGenerating && "active")}
            aria-hidden={!isGenerating}
            inert={!isGenerating}
          >
            <div className="run-state-pane-inner">
              {!waitingRelay && <RedesignedGenerationProgress />}
              {allowQueue && <QueuePanel />}
              {!stationBilling && <div className="anlas-spent">
                {currentAnlasSpent != null ? f("account.currentSpent", { amount: currentAnlasSpent }) : t("account.currentReading")}
              </div>}
              {waitingRelay ? (
                <RelayRetryRow key={waitingRelay.until} wait={waitingRelay}
                  runButton={<Button variant="primary" className="run-row-btn" disabled>
                    <IconText icon="▶">{t("generate.run")}</IconText>
                  </Button>} />
              ) : allowQueue ? (
                <Button
                  variant="primary"
                  className="full queue-add-button"
                  onClick={() => void enqueueGeneration()}
                  disabled={Boolean(waitingRelay) || queueAdding || mediumBlocked}
                >
                  {queueAdding ? (
                    t("account.addingQueueCost")
                  ) : (
                    <>
                      <Icon name="plus" />
                      <span>
                        {generationQueueLength > 0
                          ? f("account.addQueueWaiting", { count: generationQueueLength })
                          : t("account.addQueue")}
                      </span>
                    </>
                  )}
                </Button>
              ) : null}
              {waitingRelay ? (
                <div className="relay-wait-tools">
                  {allowQueue && <button className="relay-tool-btn" type="button" onClick={togglePause}>
                    <Icon name={queuePaused ? "play" : "pause"} />
                    <span>{t(queuePaused ? "account.resume" : "account.pause")}</span>
                  </button>}
                  <span className="relay-wait-exit">
                    <button className="relay-tool-btn" type="button" onClick={() => void cancel()} aria-label={t("relay.cancel")}>
                      {t("relay.cancelShort")}
                    </button>
                    <small>{t("relay.stopQueueNote")}</small>
                  </span>
                </div>
              ) : <div className={clsx("run-button-row", !allowQueue && !queuePaused && "single-action")}>
                {allowQueue || queuePaused ? (
                  <Button variant="secondary" className="run-row-btn" onClick={togglePause}>
                    <Icon name={queuePaused ? "play" : "pause"} />
                    <span>{queuePaused ? t("account.resume") : t("account.pause")}</span>
                  </Button>
                ) : null}
                <Button variant="danger" className="run-row-btn" onClick={() => void cancel()}>
                  <Icon name="close" />
                  <span>{t("account.stop")}</span>
                </Button>
              </div>}
            </div>
          </div>
          <div
            className={clsx("run-state-pane", !isGenerating && "active")}
            aria-hidden={isGenerating}
            inert={isGenerating}
          >
            <div className="run-state-pane-inner">
              {disabled && disabledReason ? <div className="run-disabled-reason">{disabledReason}</div> : null}
              <Button variant="primary" className="full" onClick={onRun} disabled={disabled || mediumBlocked}>
                <IconText icon="▶">{label}</IconText>
              </Button>
            </div>
          </div>
        </div>
      )}
      {showV5Allowance && showOpusUsage && <OpusUsageDialog onClose={() => setShowOpusUsage(false)} />}
    </div>
  );
}

// ── Generate panel (T2I) ──────────────────────────────────────────────────────
function GeneratePanel({openSettings}:{openSettings:()=>void}) {
  const redesign = useDesktopLayout() === "redesign";
  const imageProvider = useAppStore(state=>state.settings?.imageProvider);
  const language = useAppStore((state) => state.settings?.language);
  const generate = useAppStore((state) => state.generate);
  const batchCount = useAppStore((state) => state.batchCount);
  const setBatchCount = useAppStore((state) => state.setBatchCount);
  const batchIntervalSeconds = useAppStore((state) => state.batchIntervalSeconds);
  const setBatchIntervalSeconds = useAppStore((state) => state.setBatchIntervalSeconds);
  const fileNamePrefix = useAppStore((state) => state.params.fileNamePrefix);
  const model = useAppStore((state) => state.params.model);
  const setParam = useAppStore((state) => state.setParam);
  const groups = useAppStore((state) => state.historyGroups);
  const generationGroupId = useAppStore((state) => state.generationGroupId);
  const setGenerationGroupId = useAppStore((state) => state.setGenerationGroupId);
  const createGenerationGroup = useAppStore((state) => state.createGenerationGroup);
  const [newGroupName, setNewGroupName] = useState("");
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);

  if(imageProvider==='openai-images') return <CompatibleGenerationPanel openSettings={openSettings} />;

  const costPreview = <FeatureCostCard label={t("cost.beforeRun")} feature="generate" />;
  const batchFields = <>
    <CommittedNumberInput label={t("generate.batchCount")} value={batchCount} min={1} max={999} normalize={(value) => Math.max(1, Math.min(999, Math.round(value)))} onCommit={setBatchCount} />
    <CommittedNumberInput
      label={t("generate.batchInterval")}
      value={batchIntervalSeconds}
      min={0}
      max={3600}
      normalize={(value) => Math.max(0, Math.min(3600, Math.round(value)))}
      onCommit={setBatchIntervalSeconds}
    />
  </>;
  return (
    <>
      <div className="panel-scroll">
        <AutomaticComparisonControl surface="generate:t2i" />
        <PromptAndParams />
        {redesign ? <>
          <div className="panel-section-anchor" data-panel-section="batch" aria-hidden="true" />
          <div className="batch-inline-grid">{batchFields}</div>
        </> : batchFields}
        
        <label className="field">
          <span>{t("generate.fileNamePrefix")}</span>
          <input
            value={fileNamePrefix}
            placeholder={t("generate.fileNamePlaceholder")}
            onChange={(e) => setParam("fileNamePrefix", e.target.value)}
          />
        </label>
        <div className="field">
          <span>{t("generate.historyGroup")}</span>
          <SelectMenu
            value={groups.some((group) => group.id === generationGroupId) ? generationGroupId : ""}
            ariaLabel={t("generate.historyGroup")}
            options={[
              { value: "", label: t("history.ungrouped") },
              ...groups.map((group) => ({ value: group.id, label: group.name })),
            ]}
            onChange={(value) => void setGenerationGroupId(value)}
          />
        </div>
        <div className="history-group-create generation-group-create">
          <input
            value={newGroupName}
            placeholder={t("history.newGroup")}
            onChange={(event) => setNewGroupName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              const name = newGroupName.trim();
              if (!name) return;
              void createGenerationGroup(name);
              setNewGroupName("");
            }}
          />
          <button
            type="button"
            disabled={!newGroupName.trim()}
            onClick={() => {
              const name = newGroupName.trim();
              if (!name) return;
              void createGenerationGroup(name);
              setNewGroupName("");
            }}
          >
            {t("history.create")}
          </button>
        </div>

        {costPreview}
      </div>
      <AccountAndRunButton
        label={batchCount > 1 ? f("generate.batchRun", { count: batchCount }) : t("generate.run")}
        usesPreciseReferences onRun={() => void generate()}
        openSettings={openSettings}
        model={model}
        allowQueue
      />
    </>
  );
}

// ── I2I panel ─────────────────────────────────────────────────────────────────
function I2IPanel({ openSettings }: { openSettings: () => void }) {
  const redesign = useDesktopLayout() === "redesign";
  const language = useAppStore((state) => state.settings?.language);
  const i2iParams = useAppStore((state) => state.i2iParams);
  const batchCount = useAppStore((state) => state.batchCount);
  const model = useAppStore((state) => state.params.model);
  const setI2IParam = useAppStore((state) => state.setI2IParam);
  const i2iSourceMode = useAppStore((state) => state.i2iSourceMode);
  const setI2ISourceMode = useAppStore((state) => state.setI2ISourceMode);
  const setBatchCount = useAppStore((state) => state.setBatchCount);
  const batchIntervalSeconds = useAppStore((state) => state.batchIntervalSeconds);
  const setBatchIntervalSeconds = useAppStore((state) => state.setBatchIntervalSeconds);
  const generateI2I = useAppStore((state) => state.generateI2I);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const costPreview = <FeatureCostCard label={t("cost.beforeRun")} feature="i2i" />;
  const batchFields = <>
    <CommittedNumberInput label={t("generate.batchCount")} value={batchCount} min={1} max={999} normalize={(value) => Math.max(1, Math.min(999, Math.round(value)))} onCommit={setBatchCount} />
    <CommittedNumberInput
      label={t("generate.batchInterval")}
      value={batchIntervalSeconds}
      min={0}
      max={3600}
      normalize={(value) => Math.max(0, Math.min(3600, Math.round(value)))}
      onCommit={setBatchIntervalSeconds}
    />
  </>;
  return (
    <>
      <div className="panel-scroll">
        <AutomaticComparisonControl surface="generate:i2i" />
        <WorkbenchImageUpload imageToImage />
        <div className="field">
          <span>{t("inpaint.nextSource")}</span>
          <div className="mode-buttons i2i-source-policy" role="group" aria-label={t("inpaint.nextSourceLabel")}>
            <Button variant={i2iSourceMode === "original" ? "primary" : "secondary"} onClick={() => setI2ISourceMode("original")}>{t("inpaint.sourceOriginal")}</Button>
            <Button variant={i2iSourceMode === "latest" ? "primary" : "secondary"} onClick={() => setI2ISourceMode("latest")}>{t("inpaint.sourceLatest")}</Button>
          </div>
          
        </div>
        <SliderInput label={t("i2i.strength")} value={i2iParams.strength} min={0} max={1} step={0.01} onChange={(v) => setI2IParam("strength", v)} />
        <NumberInput label={t("i2i.extraNoiseSeed")} value={i2iParams.extraNoiseSeed} min={0} onChange={(v) => setI2IParam("extraNoiseSeed", v)} />
        <div className="panel-divider" />
        <PromptAndParams imageToImage />
        {redesign ? <>
          <div className="panel-section-anchor" data-panel-section="batch" aria-hidden="true" />
          <div className="batch-inline-grid">{batchFields}</div>
        </> : batchFields}
        
        {costPreview}
      </div>
      <AccountAndRunButton
        label={batchCount > 1 ? f("generate.batchRun", { count: batchCount }) : t("i2i.run")}
        usesPreciseReferences onRun={() => void generateI2I()}
        openSettings={openSettings}
        model={model}
      />
    </>
  );
}

// ── Inpaint panel ─────────────────────────────────────────────────────────────
export function InpaintPanel({ openSettings }: { openSettings: () => void }) {
  const effort = useAppStore(state => state.params.effort);
  const language = useAppStore((state) => state.settings?.language);
  const inpaintSourceMode = useAppStore((state) => state.inpaintSourceMode);
  const setInpaintSourceMode = useAppStore((state) => state.setInpaintSourceMode);
  const inpaintPositivePrompt = useAppStore((state) => state.inpaintPositivePrompt);
  const setInpaintPositivePrompt = useAppStore((state) => state.setInpaintPositivePrompt);
  const inpaintModel = useAppStore((state) => state.inpaintModel);
  const setInpaintModel = useAppStore((state) => state.setInpaintModel);
  const inpaintStrength = useAppStore((state) => state.inpaintStrength);
  const setInpaintStrength = useAppStore((state) => state.setInpaintStrength);
  const brushSize = useAppStore((state) => state.brushSize);
  const setBrushSize = useAppStore((state) => state.setBrushSize);
  const brushOpacity = useAppStore((state) => state.brushOpacity);
  const setBrushOpacity = useAppStore((state) => state.setBrushOpacity);
  const brushColor = useAppStore((state) => state.brushColor);
  const setBrushColor = useAppStore((state) => state.setBrushColor);
  const brushMode = useAppStore((state) => state.brushMode);
  const setBrushMode = useAppStore((state) => state.setBrushMode);
  const brushShape = useAppStore((state) => state.brushShape);
  const setBrushShape = useAppStore((state) => state.setBrushShape);
  const clearInpaintMask = useAppStore((state) => state.clearInpaintMask);
  const region = useAppStore(s=>s.inpaintRegion),source = useAppStore(s=>s.workbenchImage);
  const original = useAppStore(s=>s.i2iOriginalImage);
  const sizeMode = useAppStore(s=>s.inpaintSizeMode), customSize = useAppStore(s=>s.inpaintCustomSize);
  const setSizeMode = useAppStore(s=>s.setInpaintSizeMode), setCustomSize = useAppStore(s=>s.setInpaintCustomSize);
  const sizeSource = inpaintSourceMode === 'original' ? original ?? source : source;
  let sizePlan: ReturnType<typeof inpaintSizePlan> | undefined, sizeError = '';
  if (sizeSource) { try { sizePlan = inpaintSizePlan(sizeMode, customSize, sizeSource, region, language); } catch(e) { sizeError = (e as Error).message; } }
  const inpaint = useAppStore((state) => state.inpaint);
  const openaiEngine = useAppStore((state) => state.settings?.inpaintEngine) === "openai";
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  return (
    <>
      <div className="panel-scroll">
        <AutomaticComparisonControl surface="inpaint" />
        <WorkbenchImageUpload />
        <div className="field">
          <span>{t("inpaint.nextSource")}</span>
          <div className="mode-buttons i2i-source-policy" role="group" aria-label={t("inpaint.nextSourceLabel")}>
            <Button variant={inpaintSourceMode === "original" ? "primary" : "secondary"} onClick={() => void setInpaintSourceMode("original")}>{t("inpaint.sourceOriginal")}</Button>
            <Button variant={inpaintSourceMode === "latest" ? "primary" : "secondary"} onClick={() => void setInpaintSourceMode("latest")}>{t("inpaint.sourceLatest")}</Button>
          </div>
          
        </div>
        <InpaintEngineSwitch />
        {!openaiEngine && <>
        <label className="field">
          <span>{t("inpaint.model")}</span>
          <SelectMenuCompat value={inpaintModel} onChange={(e) => setInpaintModel(e.target.value as typeof inpaintModel)}>
            {NAI_INPAINT_MODELS.map((m) => (
              <option value={m.value} key={m.value}>{localizedDesktopOptionLabel(language, m.value, m.label)}</option>
            ))}
          </SelectMenuCompat>
        </label>
        <EffortControl model={inpaintModel} value={effort ?? "high"} language={language} onChange={value => useAppStore.getState().setParam("effort", value)} />
        <Button
          className="full"
          variant="ghost"
          onClick={() => {
            setInpaintModel("nai-diffusion-5-full-inpainting");
            setInpaintStrength(1);
            setBrushSize(4);
            setBrushOpacity(0.55);
            setBrushColor("#ffffff");
            setBrushMode("paint");
            setBrushShape("round");
          }}
        >
          <IconText icon={<Icon name="refresh" />}>{t("inpaint.restoreDefaults")}</IconText>
        </Button>
        <SliderInput label={t("inpaint.strength")} value={inpaintStrength} min={0.1} max={1} step={0.01} onChange={setInpaintStrength} />
        <small className={clsx(
          "field-hint inpaint-strength-hint",
          inpaintStrength < 0.6 && "warning",
        )}>
          {t(
            inpaintStrength < 0.6
              ? "inpaint.strengthLowHint"
              : inpaintStrength > 0.9
                ? "inpaint.strengthFullHint"
                : "inpaint.strengthHighHint",
          )}
        </small>
        </>}
        <SliderInput
          label={t("inpaint.brushSize")}
          value={brushSize}
          min={INPAINT_BRUSH_SLIDER_MIN}
          max={INPAINT_BRUSH_SLIDER_MAX}
          step={1}
          onChange={setBrushSize}
        />
        <SliderInput label={t("inpaint.brushOpacity")} value={brushOpacity} min={0.05} max={1} step={0.01} onChange={setBrushOpacity} />
        <div className="field inpaint-color-field">
          <span>{t("inpaint.brushColor")}</span>
          <div className="inpaint-color-palette" role="group" aria-label={t("inpaint.brushColor")}>
            {["#ffffff", "#000000", "#ef4444", "#7c3aed", "#06b6d4", "#22c55e", "#f59e0b"].map((color) => <button key={color} type="button" className={brushColor === color ? "active" : ""} style={{ backgroundColor: color }} aria-label={`${t("inpaint.brushColor")} ${color}`} aria-pressed={brushColor === color} title={color} onClick={() => setBrushColor(color)} />)}
          </div>
        </div>
        <div className="mode-buttons">
          <Button variant={brushMode === "paint" ? "primary" : "secondary"} onClick={() => setBrushMode("paint")}>
            <IconText icon={<Icon name="brush" />}>{t("inpaint.paintBrush")}</IconText>
          </Button>
          <Button variant={brushMode === "erase" ? "primary" : "secondary"} onClick={() => setBrushMode("erase")}>
            <IconText icon={<Icon name="eraser" />}>{t("inpaint.eraser")}</IconText>
          </Button>
        </div>
        <div className="mode-buttons inpaint-shape-panel-buttons">
          <Button variant={brushShape === "round" ? "primary" : "secondary"} onClick={() => setBrushShape("round")}>
            <span className="inpaint-shape-button-label"><span className="inpaint-shape-swatch round" />{t("inpaint.roundBrush")}</span>
          </Button>
          <Button variant={brushShape === "square" ? "primary" : "secondary"} onClick={() => setBrushShape("square")}>
            <span className="inpaint-shape-button-label"><span className="inpaint-shape-swatch square" />{t("inpaint.squareBrush")}</span>
          </Button>
        </div>
        
        <Button className="full" onClick={clearInpaintMask}>
          <IconText icon={<Icon name="clear" />}>{t("inpaint.clearMask")}</IconText>
        </Button>
        <div className="panel-divider" />
        {openaiEngine ? <OpenAIInpaintControls openSettings={openSettings} /> : <>
        <InpaintPromptSource/>
        <PromptAndParams
          includeModel={false}
          includeSize={false}
          sizeControls={<InpaintSizeControls mode={sizeMode} custom={customSize} source={sizeSource} region={region} language={language} onMode={setSizeMode} onSize={setCustomSize}/>}
          promptOverride={{ value: inpaintPositivePrompt, onChange: setInpaintPositivePrompt }}
        />
        {!sizeError && <FeatureCostCard label={t("cost.beforeRun")} feature="inpaint" sizeOverride={sizePlan?.requestSize} />}
        </>}
      </div>
      {openaiEngine ? <OpenAIInpaintRunButton /> : <AccountAndRunButton label={t("inpaint.run")} onRun={() => void inpaint()} openSettings={openSettings} disabled={Boolean(sizeError)} disabledReason={sizeError} />}
    </>
  );
}

// ── Upscale panel ─────────────────────────────────────────────────────────────
function UpscalePanel({ openSettings }: { openSettings: () => void }) {
  const language = useAppStore((state) => state.settings?.language);
  const workbenchImage = useAppStore((state) => state.workbenchImage);
  const scale = useAppStore((state) => state.upscaleScale);
  const setScale = useAppStore((state) => state.setUpscaleScale);
  const upscale = useAppStore((state) => state.upscaleCurrentImage);
  const plan = workbenchImage ? planUpscale(workbenchImage.width, workbenchImage.height, scale) : null;
  const preparedSize = plan ? { width: plan.inputWidth, height: plan.inputHeight, resized: plan.resized } : null;
  const outputSize = plan ? { width: plan.width, height: plan.height } : null;
  const outputTooLarge = Boolean(plan?.exceedsLimit);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const outputLimitReason = outputTooLarge && outputSize
    ? f("upscale.outputLimit", { output: `${outputSize.width}×${outputSize.height}`, limit: `${MAX_NAI_UPSCALE_OUTPUT_DIMENSION}×${MAX_NAI_UPSCALE_OUTPUT_DIMENSION}` })
    : "";
  return (
    <>
      <div className="panel-scroll">
        <AutomaticComparisonControl surface="postprocess:upscale" />
        <WorkbenchImageUpload />
        <small className="field-hint">{t("upscale.explain")}</small>
        <div className="scale-buttons">
          <Button variant={scale === 2 ? "primary" : "secondary"} onClick={() => setScale(2)}>2×</Button>
          <Button variant={scale === 4 ? "primary" : "secondary"} onClick={() => setScale(4)}>4×</Button>
          <Button variant={scale === "max" ? "primary" : "secondary"} onClick={() => setScale("max")}>MAX</Button>
        </div>
        {workbenchImage && (
          <div className={clsx("info-card", (preparedSize?.resized || outputTooLarge) && "limit-card")}>
            <strong>{t("upscale.sizeEstimate")}</strong>
            <span>
              {preparedSize?.resized
                ? `${workbenchImage.width}×${workbenchImage.height} → ${t("upscale.preResize")} ${preparedSize.width}×${preparedSize.height} → ${outputSize?.width}×${outputSize?.height}`
                : `${workbenchImage.width}×${workbenchImage.height} → ${outputSize?.width}×${outputSize?.height}`}
            </span>
            {preparedSize?.resized ? (
              <small>{t("upscale.resizeHint")}</small>
            ) : null}
            {outputTooLarge ? <small>{outputLimitReason}</small> : null}
          </div>
        )}
        <FeatureCostCard label={t("cost.beforeRun")} feature="upscale" />
      </div>
      <AccountAndRunButton
        label={f("upscale.run", { scale: scale === "max" ? "MAX" : scale }).replace(/MAX\s*[×x]/, "MAX")}
        onRun={() => void upscale()}
        openSettings={openSettings}
        disabled={outputTooLarge}
        disabledReason={outputLimitReason}
      />
    </>
  );
}

export function EnhancePanel({ openSettings }: { openSettings: () => void }) {
  const language = useAppStore((state) => state.settings?.language);
  const workbenchImage = useAppStore((state) => state.workbenchImage);
  const params = useAppStore((state) => state.params);
  const enhanceCfg = useAppStore((state) => state.enhanceCfg);
  const setEnhanceCfg = useAppStore((state) => state.setEnhanceCfg);
  const resetEnhanceCfg = useAppStore((state) => state.resetEnhanceCfg);
  const submitI2I = useAppStore((state) => state.generateI2I);
  const [magnitude, setMagnitude] = useState(2);
  const preset = naiEnhancePreset(magnitude);
  const [enhanceScale, setEnhanceScale] = useState<1 | 2 | "max">(1);
  const [enhanceCfgDraft, setEnhanceCfgDraft] = useState<string | null>(null);
  const previewCfg = normalizeEnhanceCfg(enhanceCfgDraft, enhanceCfg);
  const enhanceCfgInputId = useId();
  const enhanceCfgText = enhanceCfgLabels(language);
  const commitEnhanceCfgDraft = useCallback(() => {
    if (enhanceCfgDraft === null) return;
    if (previewCfg !== useAppStore.getState().enhanceCfg) setEnhanceCfg(previewCfg);
    setEnhanceCfgDraft(null);
  }, [enhanceCfgDraft, previewCfg, setEnhanceCfg]);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);

  const isMax = enhanceScale === "max";
  const officialMax = isMax && params.model.startsWith("nai-diffusion-5-");
  const inputSize = workbenchImage ? adaptiveNAIImageSize(workbenchImage.width, workbenchImage.height, params) : params;

  const requestedTarget = workbenchImage
    ? resolveNAIEnhanceOutputSize(workbenchImage.width, workbenchImage.height, isMax ? 1 : enhanceScale, params)
    : null;
  const outputTooLarge = Boolean(!isMax && enhanceScale === 2 && requestedTarget?.exceedsLimit);
  const target = workbenchImage && requestedTarget
    ? outputTooLarge
      ? requestedTarget
      : officialMax ? maxNAIEnhanceSize(inputSize.width, inputSize.height) : adaptiveNAIImageSize(workbenchImage.width * (isMax ? 2 : enhanceScale), workbenchImage.height * (isMax ? 2 : enhanceScale), params)
    : null;
  // V5 MAX sends the input dimensions; the service scales the result. Bind
  // the same request geometry to preview and submission, never to normal I2I.
  const requestSize = officialMax ? inputSize : target ?? undefined;
  const generateI2I = (level: number) => submitI2I(level, { size: requestSize, upscaledEnhance: officialMax });
  async function runEnhance() {
    if (!requestedTarget) return;
    if (!isMax && enhanceScale === 2 && requestedTarget.exceedsLimit) return;
    // Activation does not require blur. Commit before the store snapshots the batch.
    commitEnhanceCfgDraft();
    await generateI2I(magnitude);
  }
  const outputLimitReason = outputTooLarge && target
    ? f("enhance.outputLimit", { size: `${target.width}×${target.height}`, pixels: (target.width * target.height).toLocaleString(), limit: NAI_MAX_PIXEL_AREA.toLocaleString() })
    : "";
  return (
    <>
      <div className="panel-scroll">
        <AutomaticComparisonControl surface="generate:enhance" />
        <WorkbenchImageUpload />
        <SliderInput label={f("enhance.magnitude", { value: magnitude })} value={magnitude} min={1} max={NAI_ENHANCE_PRESETS.length} step={1} onChange={setMagnitude} />
        <small className="field-hint">{t("enhance.explain")}</small>
        <div className="enhance-cfg-card" data-enhance-cfg>
          <div className="enhance-cfg-head">
            <label htmlFor={enhanceCfgInputId}>{enhanceCfgText.label}</label>
            <div className="enhance-cfg-controls">
              <button
                type="button"
                className="enhance-cfg-reset"
                onClick={() => { setEnhanceCfgDraft(null); resetEnhanceCfg(); }}
              >
                {enhanceCfgText.reset}
              </button>
              <input
                id={enhanceCfgInputId}
                type="number"
                className="enhance-cfg-input"
                min={MIN_ENHANCE_CFG}
                max={MAX_ENHANCE_CFG}
                step={ENHANCE_CFG_STEP}
                value={enhanceCfgDraft ?? String(enhanceCfg)}
                onChange={(e) => setEnhanceCfgDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.key === "Enter") commitEnhanceCfgDraft();
                  else setEnhanceCfgDraft(null);
                }}
                onBlur={commitEnhanceCfgDraft}
              />
            </div>
          </div>
          <RangeInput
            aria-label={enhanceCfgText.label}
            min={MIN_ENHANCE_CFG}
            max={MAX_ENHANCE_CFG}
            step={ENHANCE_CFG_STEP}
            value={previewCfg}
            onChange={(e) => { setEnhanceCfgDraft(null); setEnhanceCfg(Number(e.target.value)); }}
          />
          <p className="enhance-cfg-hint">{enhanceCfgText.hint}</p>
        </div>
        <div className="field">
          <span>{t("enhance.scale")}</span>
          <div className="scale-buttons">
            <Button variant={enhanceScale === 1 ? "primary" : "secondary"} onClick={() => setEnhanceScale(1)}>{t("enhance.keepResolution")}</Button>
            <Button variant={enhanceScale === 2 ? "primary" : "secondary"} onClick={() => setEnhanceScale(2)}>{t("enhance.doubleResolution")}</Button>
            <Button variant={isMax ? "primary" : "secondary"} onClick={() => setEnhanceScale("max")}>MAX</Button>
          </div>
        </div>
        {workbenchImage && target ? <div className={clsx("info-card", outputTooLarge && "limit-card")}><strong>{t("enhance.outputSize")}</strong><span>{workbenchImage.width}×{workbenchImage.height} → {target.width}×{target.height}</span><small>{outputTooLarge ? outputLimitReason : t("enhance.outputHint")}</small></div> : null}
        <FeatureCostCard label={t("cost.beforeRun")} feature="i2i" sizeOverride={requestSize} i2iOverride={{ ...preset, upscaledEnhance: officialMax }} cfgScaleOverride={previewCfg} />
      </div>
      <AccountAndRunButton label={f("enhance.run", { scale: isMax ? "MAX" : enhanceScale }).replace(/MAX\s*[×x]/, "MAX")} usesPreciseReferences onRun={() => void runEnhance()} openSettings={openSettings} disabled={outputTooLarge} disabledReason={outputLimitReason} />
    </>
  );
}

// ── Director Tools panel ──────────────────────────────────────────────────────
function DirectorPanel({ openSettings }: { openSettings: () => void }) {
  const language = useAppStore((state) => state.settings?.language);
  const workbenchImage = useAppStore((state) => state.workbenchImage);
  const tool = useAppStore((state) => state.directorTool);
  const setTool = useAppStore((state) => state.setDirectorTool);
  const options = useAppStore((state) => state.augmentOptions);
  const setOption = useAppStore((state) => state.setAugmentOption);
  const run = useAppStore((state) => state.runDirectorTool);
  const preparedSize = workbenchImage
    ? fitSizeWithinPixels(workbenchImage.width, workbenchImage.height, MAX_NAI_DIRECTOR_INPUT_PIXELS)
    : null;
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  return (
    <>
      <div className="panel-scroll">
        <AutomaticComparisonControl surface="postprocess:director" />
        <WorkbenchImageUpload />
        <div className="director-tools">
          {DIRECTOR_TOOLS.map((item) => (
            <button className={clsx(tool === item.value && "active")} key={item.value} onClick={() => setTool(item.value)}>
              {localizedDesktopOptionLabel(language, item.value, item.label)}
            </button>
          ))}
        </div>
        {tool === "colorize" && (
          <label className="field">
            <span>{t("director.colorizePrompt")}</span>
            <input value={options.colorizePrompt} placeholder={t("director.colorizePlaceholder")} onChange={(e) => setOption("colorizePrompt", e.target.value)} />
          </label>
        )}
        {tool === "emotion" && (
          <>
            <label className="field">
              <span>{t("director.emotion")}</span>
              <SelectMenuCompat value={options.emotion} onChange={(e) => setOption("emotion", e.target.value as typeof options.emotion)}>
                {EMOTION_OPTIONS.map((em) => (
                  <option value={em.value} key={em.value}>{localizedDesktopOptionLabel(language, em.value, em.label)}</option>
                ))}
              </SelectMenuCompat>
            </label>
            <SliderInput label={t("director.emotionLevel")} value={options.emotionLevel} min={0} max={5} step={1} onChange={(v) => setOption("emotionLevel", v)} />
          </>
        )}
        <SliderInput label={t("director.defry")} value={options.defry} min={0} max={5} step={1} onChange={(v) => setOption("defry", v)} />
        {workbenchImage && preparedSize?.resized ? (
          <div className="info-card limit-card">
            <strong>{t("director.sizeProtection")}</strong>
            <span>
              {f("director.sizeProtectionPath", {
                source: `${workbenchImage.width}×${workbenchImage.height}`,
                prepared: `${preparedSize.width}×${preparedSize.height}`,
              })}
            </span>
            <small>{t("director.sizeProtectionHint")}</small>
          </div>
        ) : null}
        <FeatureCostCard label={t("cost.beforeRun")} feature="director" />
      </div>
      <AccountAndRunButton label={t("director.run")} onRun={() => void run()} openSettings={openSettings} />
    </>
  );
}

function PostprocessPanel({ openSettings }: { openSettings: () => void }) {
  const [mode, setMode] = useState<"upscale" | "director">("upscale");
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const setActiveCanvasSurface = useAppStore((state) => state.setActiveCanvasSurface);
  useEffect(() => {
    setActiveCanvasSurface(mode === "upscale" ? "postprocess:upscale" : "postprocess:director");
  }, [mode, setActiveCanvasSurface]);
  return (
    <>
      <div className="postprocess-mode-switcher" role="group" aria-label={t("postprocess.tools")}>
        <button type="button" aria-pressed={mode === "upscale"} className={clsx(mode === "upscale" && "active")} onClick={() => setMode("upscale")}>{t("postprocess.upscale")}</button>
        <button type="button" aria-pressed={mode === "director"} className={clsx(mode === "director" && "active")} onClick={() => setMode("director")}>{t("postprocess.director")}</button>
      </div>
      {mode === "upscale"
        ? <UpscalePanel openSettings={openSettings} />
        : <DirectorPanel openSettings={openSettings} />}
    </>
  );
}

// ── Inspect panel (AI 反推提示词) ─────────────────────────────────────────────
// Per-mode system-prompt template editor (used in both 反推 and 转换 settings).
function ModeTemplateEditor({
  value,
  defaults,
  onChange,
  title,
}: {
  value: ModePromptTemplates;
  defaults: ModePromptTemplates;
  onChange: (next: ModePromptTemplates) => void;
  title?: string;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const [mode, setMode] = useState<ReversePromptMode>("tags");
  const labels: [ReversePromptMode, string][] = [
    ["tags", t("mode.tags")],
    ["natural", t("mode.natural")],
    ["mixed", t("mode.mixed")],
  ];
  const override = value?.[mode]?.trim() ?? "";
  const defaultText = defaults[mode] ?? "";
  const isCustom = override.length > 0 && override !== defaultText.trim();
  // Show the built-in default text when there's no override, so it's never hidden.
  const shown = override.length > 0 ? value[mode] : defaultText;
  const activeModeLabel = labels.find(([v]) => v === mode)?.[1] ?? t("mode.tags");
  return (
    <div className="field">
      <span className="field-label-row">
        <strong>{title ?? t("template.editorTitle")}</strong>
        {t("template.modeSeparated")}
        <span className={clsx("tpl-state", isCustom && "custom")}>{isCustom ? t("template.custom") : t("template.default")}</span>
      </span>
      <div className="mode-selector" style={{ marginBottom: 8 }}>
        {labels.map(([val, label]) => (
          <button
            key={val}
            type="button"
            className={clsx("mode-btn", mode === val && "active")}
            onClick={() => setMode(val)}
          >
            {label}
          </button>
        ))}
      </div>
      <textarea
        className="prompt-box"
        style={{ minHeight: 160 }}
        value={shown}
        onChange={(e) => onChange({ ...value, [mode]: e.target.value })}
      />
      <div className="tpl-actions">
        <button
          type="button"
          className="prompt-tool-btn"
          disabled={override.length > 0 && !isCustom}
          title={t("template.restoreModeTitle")}
          onClick={() => onChange({ ...value, [mode]: defaultText })}
        >
          {f("template.restoreMode", { mode: activeModeLabel })}
        </button>
      </div>
      <small className="settings-hint">{t("template.modeHint")}</small>
    </div>
  );
}

function SingleTemplateEditor({
  value,
  defaultValue,
  onChange,
  title,
  description,
}: {
  value: string;
  defaultValue: string;
  onChange: (next: string) => void;
  title: string;
  description?: string;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const override = value?.trim() ?? "";
  const isCustom = override.length > 0 && override !== defaultValue.trim();
  const shown = override.length > 0 ? value : defaultValue;
  return (
    <div className="field">
      <span className="field-label-row">
        <strong>{title}</strong>
        {description}
        <span className={clsx("tpl-state", isCustom && "custom")}>{isCustom ? t("template.custom") : t("template.default")}</span>
      </span>
      <textarea
        className="prompt-box"
        style={{ minHeight: 180 }}
        value={shown}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="tpl-actions">
        <button
          type="button"
          className="prompt-tool-btn"
          disabled={override.length > 0 && !isCustom}
          title={t("template.restoreTitle")}
          onClick={() => onChange(defaultValue)}
        >
          {t("template.restore")}
        </button>
      </div>
    </div>
  );
}

function PromptVariantCards({
  variants,
  onUse,
}: {
  variants: PromptVariants | null;
  onUse: (text: string) => void;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  if (!variants || (!variants.namePrompt.trim() && !variants.featurePrompt.trim())) return null;
  const cards = [
    [t("variant.nameTitle"), t("variant.nameHint"), variants.namePrompt],
    [t("variant.featureTitle"), t("variant.featureHint"), variants.featurePrompt],
  ] as const;
  return (
    <div className="prompt-variant-grid">
      {cards.map(([title, hint, text]) => (
        <div className="prompt-variant-card" key={title}>
          <div>
            <strong>{title}</strong>
            <small>{hint}</small>
          </div>
          <textarea readOnly value={text} />
          <Button className="full" disabled={!text.trim()} onClick={() => onUse(text)}>
            {t("variant.use")}
          </Button>
        </div>
      ))}
    </div>
  );
}

function jumpToPromptWorkbenchSection(button: HTMLElement, section: "result" | "history") {
  const scroller = button.closest(".prompt-tool-workflow");
  const target = scroller?.querySelector<HTMLElement>(`[data-prompt-workbench="${section}"]`);
  if (!target || !scroller) return;
  const y = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  const bar = scroller.querySelector(".prompt-workflow-nav");
  scroller.scrollTo({ top: y - (bar?.clientHeight ?? 0) - 12 });
  target.focus({ preventScroll: true });
}

function ReversePanel() {
  const setInspectImage = useAppStore((state) => state.setInspectImage);
  const clearInspect = useAppStore((state) => state.clearInspect);
  const inspectImageUrl = useAppStore((state) => state.inspectImageUrl);
  const reversePromptText = useAppStore((state) => state.reversePromptText);
  const reversePromptWarnings = useAppStore((state) => state.reversePromptWarnings);
  const reversePromptMode = useAppStore((state) => state.reversePromptMode);
  const reversePromptScope = useAppStore((state) => state.reversePromptScope);
  const reversePromptHint = useAppStore((state) => state.reversePromptHint);
  const v5ContentOnly=useAppStore(s=>s.v5ContentOnly);
  const v5ReverseBubbles=useAppStore(s=>s.v5ReverseBubbles);
  const reverseKnownCharacter = useAppStore((state) => state.reverseKnownCharacter);
  const reversePromptVariants = useAppStore((state) => state.reversePromptVariants);
  const setReversePromptMode = useAppStore((state) => state.setReversePromptMode);
  const setReversePromptScope = useAppStore((state) => state.setReversePromptScope);
  const setReversePromptHint = useAppStore((state) => state.setReversePromptHint);
  const setReverseKnownCharacter = useAppStore((state) => state.setReverseKnownCharacter);
  const runReversePrompt = useAppStore((state) => state.runReversePrompt);
  const setReversePromptText = useAppStore((state) => state.setReversePromptText);
  const reverseJobs = useAppStore((state) => state.reverseJobs);
  const reverseQueueCollapsed = useAppStore((state) => state.reverseQueueCollapsed);
  const toggleReverseQueueCollapsed = useAppStore((state) => state.toggleReverseQueueCollapsed);
  const removeReverseJob = useAppStore((state) => state.removeReverseJob);
  const reverseHistory = useAppStore((state) => state.reverseHistory);
  const loadReverseHistory = useAppStore((state) => state.loadReverseHistory);
  const deleteReverseHistoryItem = useAppStore((state) => state.deleteReverseHistoryItem);
  const clearReverseHistory = useAppStore((state) => state.clearReverseHistory);
  const setParam = useAppStore((state) => state.setParam);

  async function setReverseTemplateVersion(version: "v4.5" | "v5", edition: PromptSkillVersion) {
    await window.naiDesktop.setSetting("reversePromptTemplateVersion", version);
    await window.naiDesktop.setSetting("reversePromptSkillVersion", skillVersionForModel(edition,version));
    await useAppStore.getState().refreshSettings();
  }
  const setToast = useAppStore((state) => state.setToast);
  const settings = useAppStore((state) => state.settings);
  const reverseTemplateVersion = settings?.reversePromptTemplateVersion ?? "v5";
  const language = settings?.language;
  const inspectMeta = useAppStore((state) => state.inspectMeta);
  const [dragging, setDragging] = useState(false);
  const fileReadRevision = useRef(0);
  const hasImage = Boolean(inspectImageUrl);

  const reverseBusy = reverseJobs.some((job) => job.status === "processing");
  useEffect(() => {
    void loadReverseHistory();
  }, [loadReverseHistory]);
  useEffect(() => () => {
    // Any FileReader that finishes after this panel unmounts must discard and
    // revoke its not-yet-stored object URL instead of reviving stale state.
    fileReadRevision.current += 1;
  }, []);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);

  const metadataReport = useMemo(
    () => inspectMeta ? inspectImageMetadata(inspectMeta) : null,
    [inspectMeta],
  );

  const modes: [ReversePromptMode, string, string][] = [
    ["tags", t("mode.tags"), t("inspect.mode.tagsTip")],
    ["natural", t("mode.natural"), t("inspect.mode.naturalTip")],
    ["mixed", t("mode.mixed"), t("inspect.mode.mixedTip")],
  ];
  const scopes: [ReversePromptScope, string, string][] = [
    ["full", t("inspect.scope.full"), t("inspect.scope.fullTip")],
    ["character", t("inspect.scope.character"), t("inspect.scope.characterTip")],
    ["object", t("inspect.scope.object"), t("inspect.scope.objectTip")],
    ["scene", t("inspect.scope.scene"), t("inspect.scope.sceneTip")],
  ];

  function handleFile(file: File) {
    const revision = ++fileReadRevision.current;
    const url = URL.createObjectURL(file);
    // Real filesystem path, when resolvable — used only so a reverse history
    // record can later be dropped once this source image is gone.
    const path = (file as File & { path?: string }).path || window.naiDesktop.getPathForFile(file);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      if (revision !== fileReadRevision.current) {
        URL.revokeObjectURL(url);
        return;
      }
      const buf = ev.target?.result as ArrayBuffer;
      // Store base64 for vision API; also read PNG meta as bonus
      const bytes = new Uint8Array(buf);
      const chunks: string[] = [];
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)));
      }
      const b64 = btoa(chunks.join(""));
      const meta = await parseImageMetaAsync(buf);
      if (revision !== fileReadRevision.current) {
        URL.revokeObjectURL(url);
        return;
      }
      setInspectImage(url, meta, b64, path);
    };
    reader.onerror = () => URL.revokeObjectURL(url);
    reader.onabort = () => URL.revokeObjectURL(url);
    try {
      reader.readAsArrayBuffer(file);
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  function applyToPanel() {
    if (!reversePromptText.trim()) return;
    setParam("positivePrompt", reversePromptText.trim());
    setToast(t("shared.reusedToGenerate"));
  }



  // Apply selected template to the reverse prompt result
  function applyTemplate(tpl: PromptTemplate) {
    const base = reversePromptText.trim();
    const parts = [tpl.prefix.trim(), base, tpl.suffix.trim()].filter(Boolean);
    const merged = parts.join(", ");
    setReversePromptText(merged);
    setToast(f("prompt.templateApplied", { name: tpl.name }));
  }

  const templates: PromptTemplate[] = settings?.promptTemplates ?? [];

  return (
    <>
      <div className="panel-scroll prompt-tool-workflow">
        <div className="prompt-workflow-nav">
          <Button disabled={!reversePromptText.trim()} onClick={(e) => jumpToPromptWorkbenchSection(e.currentTarget, "result")}>{t("inspect.result")}</Button>
          <Button onClick={(e) => jumpToPromptWorkbenchSection(e.currentTarget, "history")}>{pageUi(language).history} · {reverseHistory.length}</Button>
        </div>
        <div
          className={clsx("inspect-drop-zone", dragging && "dragging")}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          data-image-paste="drop" tabIndex={0} onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) handleFile(file);
          }}
        >
          {hasImage ? (
            <img src={inspectImageUrl} className="wb-thumb" style={{ maxHeight: 110 }} alt={t("inspect.imageAlt")} />
          ) : (
            <span style={{ fontSize: "calc(12px * var(--ui-text-scale, 1))" }}>{t("inspect.dropHint")}</span>
          )}
          <FilePicker compact buttonLabel={<IconText icon={<Icon name="folderOpen" />}>{t("inspect.openFile")}</IconText>}
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) { handleFile(f); e.target.value = ""; }
              }}
          />
        </div>

        {hasImage && metadataReport && <MetadataApplyPanel report={metadataReport} language={normalizeAppLanguage(language)} />}

        <PromptSkillControls model={reverseTemplateVersion} edition={skillVersionForModel(settings?.reversePromptSkillVersion,reverseTemplateVersion)} language={language} disabled={reverseBusy} onChange={(model,edition)=>void setReverseTemplateVersion(model,edition).catch(error=>setToast(String(error)))}/>

        <div className="mode-selector">
          {modes.map(([val, label, tip]) => (
            <button
              key={val}
              className={clsx("mode-btn", reversePromptMode === val && "active")}
              title={tip}
              onClick={() => setReversePromptMode(val)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="reverse-scope-card">
          <span className="field-label-row">{t("inspect.scopeTitle")}</span>
          <div className="mode-selector compact">
            {scopes.map(([val, label, tip]) => (
              <button
                key={val}
                className={clsx("mode-btn", reversePromptScope === val && "active")}
                title={tip}
                onClick={() => setReversePromptScope(val)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="field">
            <span>{t("inspect.subjectHint")}</span>
            <input
              value={reversePromptHint}
              placeholder={t("inspect.subjectPlaceholder")}
              onChange={(e) => setReversePromptHint(e.target.value)}
            />
          </label>
          {(settings?.reversePromptSkillVersion??'3.0.0')==='3.0.0'&&<label className="checkbox-line"><input type="checkbox" checked={v5ContentOnly} onChange={e=>useAppStore.setState({v5ContentOnly:e.target.checked})}/>{v5Text(settings?.language,'content')}</label>}
        {(settings?.reversePromptSkillVersion??'3.0.0')==='3.0.0'&&<label className="checkbox-line"><input type="checkbox" checked={v5ReverseBubbles} onChange={e=>useAppStore.setState({v5ReverseBubbles:e.target.checked})}/>{v5Text(settings?.language,'extract')}</label>}
        <label className="checkbox-line prompt-character-toggle">
            <input
              type="checkbox"
              checked={reverseKnownCharacter}
              onChange={(e) => setReverseKnownCharacter(e.target.checked)}
            />
            <span>{t("inspect.knownCharacter")}</span>
          </label>
        </div>

        {hasImage && (
          <Button
            variant="primary"
            className="full"
            onClick={() => void runReversePrompt()}
          >
            <IconText icon={reverseBusy ? "…" : "◎"}>{t("inspect.run")}</IconText>
          </Button>
        )}

        <TextToolQueuePanel
          jobs={reverseJobs}
          collapsed={reverseQueueCollapsed}
          onToggleCollapsed={toggleReverseQueueCollapsed}
          onRemoveJob={removeReverseJob}
        />

        {reversePromptText && (
          <>
            <div className="inspect-result-label" tabIndex={-1} data-prompt-workbench="result">{t("inspect.result")}</div>
            <textarea
              className="prompt-box prompt-workbench-output"
              style={{ minHeight: 120 }}
              value={reversePromptText}
              onChange={(e) => setReversePromptText(e.target.value)}
            />
            {reversePromptWarnings.length > 0 && (
              <div className="metadata-warnings prompt-result-warnings" role="status" aria-live="polite">
                <Icon name="warning" />
                <div>{reversePromptWarnings.map((warning, index) => <p key={index}>{warning}</p>)}</div>
              </div>
            )}
            <PromptVariantCards variants={reversePromptVariants} onUse={(text) => setReversePromptText(text, reversePromptWarnings)} />
            {templates.length > 0 && (
              <div className="template-apply-row">
                <span style={{ fontSize: "calc(12px * var(--ui-text-scale, 1))" }}>{t("inspect.applyTemplate")}</span>
                <div className="template-chip-list">
                  {templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      className="template-chip"
                      onClick={() => applyTemplate(tpl)}
                    >
                      {tpl.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <section className="prompt-workbench-history" data-prompt-workbench="history" tabIndex={-1} aria-label={pageUi(language).history}>
        <TextToolHistoryPanel
          items={reverseHistory}
          onDelete={(id) => void deleteReverseHistoryItem(id)}
          onClear={() => void clearReverseHistory()}
          onUse={setReversePromptText}
        />
        </section>

        {!hasImage && (
          <div className="inspect-hint">
            <p>{t("inspect.emptyHint1")}</p>
            <p>{t("inspect.emptyHint2")}</p>
          </div>
        )}
      </div>
      <div className="left-footer">
        <div style={{ display: "grid", gap: 8 }}>
          <Button
            variant="primary"
            className="full"
            disabled={!reversePromptText.trim()}
            onClick={applyToPanel}
          >
            <IconText icon="↙">{t("inspect.reuse")}</IconText>
          </Button>
          {hasImage && (
            <Button className="full" onClick={clearInspect}>
              <IconText icon="✕">{t("inspect.clearImage")}</IconText>
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

// ── Left panel ────────────────────────────────────────────────────────────────
function ClassicLeftPanel({ openSettings }: { openSettings: () => void }) {
  const activeTab = useAppStore((state) => state.activeTab);
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const [generateMode, setGenerateMode] = useState<"t2i" | "i2i" | "enhance">("t2i");
  const setActiveCanvasSurface = useAppStore((state) => state.setActiveCanvasSurface);
  const currentImage = useAppStore((state) => state.currentImage);
  const workbenchImage = useAppStore((state) => state.workbenchImage);
  const loadWorkbenchFromPath = useAppStore((state) => state.loadWorkbenchFromPath);
  const tabItems = useMemo(() => getLocalizedTabItems(language), [language]);
  const generateText = useMemo(() => getGeneratePanelText(language), [language]);
  const meta = tabItems.find((item) => item.value === activeTab) ?? tabItems[0];
  useEffect(() => {
    if (activeTab === "generate") setActiveCanvasSurface(`generate:${generateMode}`);
    if (activeTab === "inpaint") setActiveCanvasSurface("inpaint");
  }, [activeTab, generateMode, setActiveCanvasSurface]);
  useEffect(() => {
    if (
      activeTab === "generate" &&
      generateMode === "enhance" &&
      !workbenchImage &&
      currentImage?.filePath
    ) {
      void loadWorkbenchFromPath(currentImage.filePath, { silent: true });
    }
  }, [activeTab, currentImage?.filePath, generateMode, loadWorkbenchFromPath, workbenchImage]);
  return (
    <aside className="left-panel">
      <div className="panel-head">
        <span aria-hidden="true"><Icon name={meta.icon} /></span>
        <div>
          <strong>{meta.title}</strong>
          <small>{meta.desc}</small>
        </div>
      </div>
      {(activeTab === "generate" || activeTab === "inpaint" || activeTab === "postprocess") && (
        <div className="left-panel-balance-slot">
          <CreateLowBalanceBanner openSettings={openSettings} />
        </div>
      )}
      {activeTab === "generate" && (
        <>
          <div className="generate-mode-switcher">
            <button
              className={clsx(generateMode === "t2i" && "active")}
              onClick={() => setGenerateMode("t2i")}
            >
              {generateText.modeSwitch.textToImage}
            </button>
            <button
              className={clsx(generateMode === "i2i" && "active")}
              onClick={() => setGenerateMode("i2i")}
            >
              {generateText.modeSwitch.imageToImage}
            </button>
            <button
              className={clsx(generateMode === "enhance" && "active")}
              onClick={() => setGenerateMode("enhance")}
            >
              {t("postprocess.enhance")}
            </button>
          </div>
          {generateMode === "t2i"
            ? <GeneratePanel openSettings={openSettings} />
            : generateMode === "i2i"
              ? <I2IPanel openSettings={openSettings} />
              : <EnhancePanel openSettings={openSettings} />}
        </>
      )}
      {activeTab === "inpaint" && <InpaintPanel openSettings={openSettings} />}
      {activeTab === "postprocess" && <PostprocessPanel openSettings={openSettings} />}
      {activeTab === "inspect" && <ReversePanel />}
      {activeTab === "convert" && <PromptConverterPanel />}
    </aside>
  );
}

function LeftPanel({ openSettings }: { openSettings: () => void }) {
  const activeTab = useAppStore((state) => state.activeTab);
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const [generateMode, setGenerateMode] = useState<"t2i" | "i2i" | "enhance">("t2i");
  const setActiveCanvasSurface = useAppStore((state) => state.setActiveCanvasSurface);
  const currentImage = useAppStore((state) => state.currentImage);
  const workbenchImage = useAppStore((state) => state.workbenchImage);
  const loadWorkbenchFromPath = useAppStore((state) => state.loadWorkbenchFromPath);
  const tabItems = useMemo(() => getLocalizedTabItems(language), [language]);
  const generateText = useMemo(() => getGeneratePanelText(language), [language]);
  const meta = tabItems.find((item) => item.value === activeTab) ?? tabItems[0];
  useEffect(() => {
    if (activeTab === "generate") setActiveCanvasSurface(`generate:${generateMode}`);
    if (activeTab === "inpaint") setActiveCanvasSurface("inpaint");
  }, [activeTab, generateMode, setActiveCanvasSurface]);
  useEffect(() => {
    if (
      activeTab === "generate" &&
      generateMode === "enhance" &&
      !workbenchImage &&
      currentImage?.filePath
    ) {
      void loadWorkbenchFromPath(currentImage.filePath, { silent: true });
    }
  }, [activeTab, currentImage?.filePath, generateMode, loadWorkbenchFromPath, workbenchImage]);
  const dt = dockText(language);
  const leftCollapsed = useDockStore((state) => state.leftCollapsed);
  const toggleLeftCollapsed = useDockStore((state) => state.toggleLeftCollapsed);
  const setLeftCollapsed = useDockStore((state) => state.setLeftCollapsed);
  const stripDragRef = useRef<number | null>(null);

  return (
    <aside
      className={clsx(
        "left-panel is-docked",
        leftCollapsed ? "is-collapsed dock-strip left-dock-strip" : "is-open",
      )}
    >
      {leftCollapsed && (
        <div
          className="left-dock-strip-face"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            stripDragRef.current = e.clientX;
          }}
          onPointerMove={(e) => {
            if (stripDragRef.current === null) return;
            if (e.clientX - stripDragRef.current > 36) {
              stripDragRef.current = null;
              setLeftCollapsed(false);
            }
          }}
          onPointerUp={() => { stripDragRef.current = null; }}
          onPointerCancel={() => { stripDragRef.current = null; }}
          onClick={() => setLeftCollapsed(false)}
        >
          <button
            type="button"
            className="shell-icon-btn left-dock-expand-btn"
            title={dt.expandLeft}
            aria-label={dt.expandLeft}
            onClick={() => setLeftCollapsed(false)}
          >
            <Icon name="chevronRight" />
          </button>
          <button
            type="button"
            className="dock-strip-tab"
            title={`${dt.expandLeft} · ${meta.title}`}
            aria-label={dt.expandLeft}
            onClick={() => setLeftCollapsed(false)}
          >
            <Icon name={meta.icon} className="dock-strip-icon" />
            <span className="dock-strip-label">{meta.label || dt.leftParamsShort}</span>
          </button>
        </div>
      )}
      <div
        className="left-panel-inner"
        aria-hidden={leftCollapsed || undefined}
        inert={leftCollapsed || undefined}
      >
      <div className="panel-head">
        <span aria-hidden="true"><Icon name={meta.icon} /></span>
        <div className="panel-head-copy">
          <strong>{meta.title}</strong>
          <small>{meta.desc}</small>
        </div>
        <div className="panel-head-actions">
          {(activeTab === "generate" || activeTab === "inpaint" || activeTab === "postprocess") && (
            <PanelHeadAccountPill />
          )}
          <button
            type="button"
            className="shell-icon-btn left-panel-collapse-btn"
            title={dt.collapseLeft}
            aria-label={dt.collapseLeft}
            onClick={toggleLeftCollapsed}
          >
            <Icon name="chevronRight" className="left-panel-collapse-icon" />
          </button>
        </div>
      </div>
      {activeTab === "generate" && (
        <div className="generate-mode-switcher" role="tablist" aria-label={meta.title}>
          <button
            role="tab"
            aria-selected={generateMode === "t2i"}
            className={clsx(generateMode === "t2i" && "active")}
            onClick={() => setGenerateMode("t2i")}
          >
            {generateText.modeSwitch.textToImage}
          </button>
          <button
            role="tab"
            aria-selected={generateMode === "i2i"}
            className={clsx(generateMode === "i2i" && "active")}
            onClick={() => setGenerateMode("i2i")}
          >
            {generateText.modeSwitch.imageToImage}
          </button>
          <button
            role="tab"
            aria-selected={generateMode === "enhance"}
            className={clsx(generateMode === "enhance" && "active")}
            onClick={() => setGenerateMode("enhance")}
          >
            {t("postprocess.enhance")}
          </button>
        </div>
      )}
      <PanelSectionNav key={`nav:${activeTab}:${generateMode}`} />
      {(activeTab === "generate" || activeTab === "inpaint" || activeTab === "postprocess") && (
        <div className="left-panel-balance-slot">
          <CreateLowBalanceBanner openSettings={openSettings} />
        </div>
      )}
      <div key={`stage:${activeTab}:${generateMode}`} className="left-panel-mode-stage">
        {activeTab === "generate" && (
          generateMode === "t2i"
            ? <GeneratePanel openSettings={openSettings} />
            : generateMode === "i2i"
              ? <I2IPanel openSettings={openSettings} />
              : <EnhancePanel openSettings={openSettings} />
        )}
        {activeTab === "inpaint" && <InpaintPanel openSettings={openSettings} />}
        {activeTab === "postprocess" && <PostprocessPanel openSettings={openSettings} />}
        {activeTab === "inspect" && <ReversePanel />}
        {activeTab === "convert" && <PromptConverterPanel />}
      </div>
      </div>
    </aside>
  );
}

// ── Prompt Converter panel ────────────────────────────────────────────────────
export function PromptConverterPanel() {
  const convertInput = useAppStore((state) => state.convertInput);
  const convertResult = useAppStore((state) => state.convertResult);
  const convertResultWarnings = useAppStore((state) => state.convertResultWarnings);
  const setConvertInput = useAppStore((state) => state.setConvertInput);
  const setConvertResult = useAppStore((state) => state.setConvertResult);
  const convertMode = useAppStore((state) => state.convertMode);
  const v5ConvertMono=useAppStore(s=>s.v5ConvertMono);
  const v5ConvertBubbles=useAppStore(s=>s.v5ConvertBubbles);
  const convertKnownCharacter = useAppStore((state) => state.convertKnownCharacter);
  const convertResultVariants = useAppStore((state) => state.convertResultVariants);
  const setConvertMode = useAppStore((state) => state.setConvertMode);
  const setConvertKnownCharacter = useAppStore((state) => state.setConvertKnownCharacter);
  const runConvertPrompt = useAppStore((state) => state.runConvertPrompt);
  const convertJobs = useAppStore((state) => state.convertJobs);
  const convertQueueCollapsed = useAppStore((state) => state.convertQueueCollapsed);
  const toggleConvertQueueCollapsed = useAppStore((state) => state.toggleConvertQueueCollapsed);
  const removeConvertJob = useAppStore((state) => state.removeConvertJob);
  const convertHistory = useAppStore((state) => state.convertHistory);
  const loadConvertHistory = useAppStore((state) => state.loadConvertHistory);
  const deleteConvertHistoryItem = useAppStore((state) => state.deleteConvertHistoryItem);
  const clearConvertHistory = useAppStore((state) => state.clearConvertHistory);
  const setParam = useAppStore((state) => state.setParam);

  async function setConvertTemplateVersion(version: ReversePromptTemplateVersion, edition: PromptSkillVersion) {
    await window.naiDesktop.setSetting("convertPromptTemplateVersion", version);
    await window.naiDesktop.setSetting("convertPromptSkillVersion", skillVersionForModel(edition,version));
    await useAppStore.getState().refreshSettings();
  }
  const setToast = useAppStore((state) => state.setToast);
  const settings = useAppStore((state) => state.settings);
  const convertTemplateVersion = settings?.convertPromptTemplateVersion ?? "v5";
  const templates: PromptTemplate[] = settings?.promptTemplates ?? [];
  const language = settings?.language;

  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const convertBusy = convertJobs.some((job) => job.status === "processing");
  const [convertTarget,setConvertTarget] = useState<'image'|'comic'>(()=>{try{return localStorage.getItem('langbai.convert.target.v1')==='comic'?'comic':'image';}catch{return 'image';}});
  const templateCopy=templateLibraryCopy(language);
  const targetPicker=<div className="convert-target-picker" role="group" aria-label={templateCopy[32]}>{(['image','comic'] as const).map((kind,index)=><Button key={kind} aria-pressed={convertTarget===kind} onClick={()=>{setConvertTarget(kind);try{localStorage.setItem('langbai.convert.target.v1',kind);}catch{}}}>{templateCopy[33+index]}</Button>)}</div>;
  useEffect(() => {
    void loadConvertHistory();
  }, [loadConvertHistory]);

  function applyToPanel() {
    if (!convertResult.trim()) return;
    setParam("positivePrompt", convertResult.trim());
    setToast(t("shared.reusedToGenerate"));
  }

  function applyTemplate(tpl: PromptTemplate) {
    const base = convertResult.trim();
    const parts = [tpl.prefix.trim(), base, tpl.suffix.trim()].filter(Boolean);
    setConvertResult(parts.join(", "));
    setToast(f("prompt.templateApplied", { name: tpl.name }));
  }



  if(convertTarget==='comic') return <div className="panel-scroll"><div className="convert-header"><strong>{t("convert.title")}</strong><small>{templateCopy[28]}</small></div>{targetPicker}<ComicPromptComposer draftKey="langbai.convert.comic-draft.v1" initialInput={convertInput} language={language}/></div>;

  return (
    <>
      <div className="panel-scroll prompt-tool-workflow">
        <div className="prompt-workflow-nav">
          <Button disabled={!convertResult.trim()} onClick={(e) => jumpToPromptWorkbenchSection(e.currentTarget, "result")}>{t("convert.result")}</Button>
          <Button onClick={(e) => jumpToPromptWorkbenchSection(e.currentTarget, "history")}>{pageUi(language).history} · {convertHistory.length}</Button>
        </div>
        <div className="convert-header">
          <strong>{t("convert.title")}</strong>
          <small>{t("convert.subtitle")}</small>
        </div>
        {targetPicker}
        <label className="field">
          <span>{t("convert.input")}</span>
          <textarea
            className="prompt-box"
            style={{ minHeight: 110 }}
            value={convertInput}
            placeholder={t("convert.placeholder")}
            onChange={(e) => setConvertInput(e.target.value)}
          />
        </label>

        <PromptSkillControls model={convertTemplateVersion} edition={skillVersionForModel(settings?.convertPromptSkillVersion,convertTemplateVersion)} language={language} disabled={convertBusy} onChange={(model,edition)=>void setConvertTemplateVersion(model,edition).catch(error=>setToast(String(error)))}/>

        <div className="mode-selector">
          {([
            ["tags", t("mode.tags")],
            ["natural", t("mode.natural")],
            ["mixed", t("mode.mixed")],
          ] as [ReversePromptMode, string][]).map(([val, label]) => (
            <button
              key={val}
              className={clsx("mode-btn", convertMode === val && "active")}
              onClick={() => setConvertMode(val)}
            >
              {label}
            </button>
          ))}
        </div>

        {(settings?.convertPromptSkillVersion??'3.0.0')==='3.0.0'&&<label className="checkbox-line"><input type="checkbox" checked={v5ConvertMono} onChange={e=>useAppStore.setState({v5ConvertMono:e.target.checked})}/>{v5Text(settings?.language,'mono')}</label>}
        {(settings?.convertPromptSkillVersion??'3.0.0')==='3.0.0'&&<label className="checkbox-line"><input type="checkbox" checked={v5ConvertBubbles} onChange={e=>useAppStore.setState({v5ConvertBubbles:e.target.checked})}/>{v5Text(settings?.language,'balloons')}</label>}
        <label className="checkbox-line prompt-character-toggle">
          <input
            type="checkbox"
            checked={convertKnownCharacter}
            onChange={(e) => setConvertKnownCharacter(e.target.checked)}
          />
          <span>{t("convert.knownCharacter")}</span>
        </label>

        <Button
          variant="primary"
          className="full"
          disabled={!convertInput.trim()}
          onClick={() => void runConvertPrompt()}
        >
          <IconText icon={convertBusy ? "…" : "⇄"}>
            {t(`convert.run.${convertMode}`)}
          </IconText>
        </Button>

        <TextToolQueuePanel
          jobs={convertJobs}
          collapsed={convertQueueCollapsed}
          onToggleCollapsed={toggleConvertQueueCollapsed}
          onRemoveJob={removeConvertJob}
        />

        {convertResult && (
          <>
            <div className="inspect-result-label" tabIndex={-1} data-prompt-workbench="result">{t("convert.result")}</div>
            <small title={v5Text(settings?.language,'review')}>{(()=>{const m=promptMetrics(convertResult);return '有效单元 '+m.units+' · '+['结构','服饰颜色','数量','体型'].map((k,i)=>k+(m.flags[i]?'：有匹配':'：待复核')).join(' · ')})()}</small>
            <textarea
              className="prompt-box prompt-workbench-output"
              style={{ minHeight: 130 }}
              value={convertResult}
              onChange={(e) => setConvertResult(e.target.value)}
            />
            {convertResultWarnings.length > 0 && (
              <div className="metadata-warnings prompt-result-warnings" role="status" aria-live="polite">
                <Icon name="warning" />
                <div>{convertResultWarnings.map((warning, index) => <p key={index}>{warning}</p>)}</div>
              </div>
            )}
            <PromptVariantCards variants={convertResultVariants} onUse={setConvertResult} />
            {templates.length > 0 && (
              <div className="template-apply-row">
                <span style={{ fontSize: "calc(12px * var(--ui-text-scale, 1))" }}>{t("convert.applyTemplate")}</span>
                <div className="template-chip-list">
                  {templates.map((tpl) => (
                    <button key={tpl.id} className="template-chip" onClick={() => applyTemplate(tpl)}>
                      {tpl.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <section className="prompt-workbench-history" data-prompt-workbench="history" tabIndex={-1} aria-label={pageUi(language).history}>
        <TextToolHistoryPanel
          items={convertHistory}
          onDelete={(id) => void deleteConvertHistoryItem(id)}
          onClear={() => void clearConvertHistory()}
          onUse={setConvertResult}
        />
        </section>

        {!convertResult && (
          <div className="inspect-hint">
            <p>{t("convert.emptyHint1")}</p>
            <p>{t("convert.emptyHint2")}</p>
          </div>
        )}
      </div>
      <div className="left-footer">
        <div style={{ display: "grid", gap: 8 }}>
          <Button variant="primary" className="full" disabled={!convertResult.trim()} onClick={applyToPanel}>
            <IconText icon="↙">{t("convert.reuse")}</IconText>
          </Button>
          <Button
            className="full"
            disabled={!convertResult.trim()}
            onClick={() => { void navigator.clipboard.writeText(convertResult); setToast(t("convert.copied")); }}
          >
            <IconText icon="⧉">{t("convert.copy")}</IconText>
          </Button>
        </div>
      </div>
    </>
  );
}

// ── AI call log panel ─────────────────────────────────────────────────────────
function AiLogPanel() {
  const [entries, setEntries] = useState<AiCallLogEntry[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<"all" | "ok" | "fail">("all");
  const [logQuery, setLogQuery] = useState("");
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const list = await window.naiDesktop.getAiCallLog();
      setEntries(Array.isArray(list) ? list : []);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function clearAll() {
    try {
      await window.naiDesktop.clearAiCallLog();
      setExpanded(new Set());
      await load();
    } catch { setFailed(true); }
  }

  const copy = pageUi(language);
  const query = logQuery.trim().toLocaleLowerCase();
  const visibleLogs = entries.filter(entry => (filter === "all" || (filter === "ok") === entry.ok)
    && (!query || [entry.label, entry.model].some(value => value?.toLocaleLowerCase().includes(query))));
  return (
    <main className="ai-log-panel" aria-busy={loading}>
      <div className="ai-log-head">
        <div>
          <strong>{t("aiLog.title")}</strong>
          <small>{t("aiLog.subtitle")}</small>
        </div>
        <div className="ai-log-actions">
          <button className="btn btn-ghost" onClick={() => void load()} disabled={loading}>
            {loading ? t("aiLog.refreshing") : t("aiLog.refresh")}
          </button>
          <button className="btn btn-danger" onClick={() => void clearAll()} disabled={!entries.length}>
            {t("aiLog.clear")}
          </button>
        </div>
      </div>
      <div className="ai-log-filters" role="group" aria-label={copy.filters}>
        <label className="ai-log-search">
          <Icon name="search" aria-hidden="true"/>
          <input type="search" aria-label={copy.searchLogs} placeholder={copy.searchLogs} value={logQuery} onChange={e => setLogQuery(e.target.value)} />
        </label>
        <div className="ai-log-filter-status">
          <div className="studio-mini-segments">{(["all","ok","fail"] as const).map(status => <Button key={status} aria-pressed={filter === status} onClick={() => setFilter(status)}>{status === "all" ? copy.all : t(`aiLog.${status}`)}</Button>)}</div>
          <output aria-live="polite">{visibleLogs.length} / {entries.length}</output>
        </div>
      </div>
      {failed && <div className="ai-log-load-error" role="alert">{copy.loadFailed} <Button onClick={() => void load()} disabled={loading}>{t("aiLog.refresh")}</Button></div>}
      {visibleLogs.length === 0 ? (
        <div className="ai-log-empty">{entries.length ? copy.noMatch : t("aiLog.empty")}</div>
      ) : (
        <div className="ai-log-list">
          {visibleLogs.map((entry) => {
            const open = expanded.has(entry.id);
            return (
              <div className={clsx("ai-log-item", entry.ok ? "ok" : "fail")} key={entry.id}>
                <button type="button" className="ai-log-item-head" aria-expanded={open} onClick={() => toggle(entry.id)}>
                  <Icon name="chevronRight" className={clsx("ai-log-caret disclosure-chevron", open && "open")} />
                  <span className={clsx("ai-log-badge", entry.ok ? "ok" : "fail")}>{entry.ok ? t("aiLog.ok") : t("aiLog.fail")}</span>
                  <span className="ai-log-label">{entry.label}</span>
                  <span className="ai-log-meta">{entry.api === "vision" ? t("aiLog.visionApi") : t("aiLog.textApi")} · {entry.model}</span>
                  <span className="ai-log-time">{format(new Date(entry.time), "HH:mm:ss")}</span>
                </button>
                <AnimatedCollapse open={open} lazy>
                  <div className="ai-log-body">
                    <AiLogField title={t("aiLog.systemPrompt")} text={entry.systemPrompt} />
                    <AiLogField title={t("aiLog.user")} text={entry.userText} />
                    <AiLogField title={entry.ok ? t("aiLog.responseOk") : t("aiLog.responseFail")} text={entry.response} />
                  </div>
                </AnimatedCollapse>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

function AiLogField({ title, text }: { title: string; text: string }) {
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  return (
    <div className="ai-log-field">
      <div className="ai-log-field-head">
        <span>{title}</span>
        <button
          type="button"
          className="btn btn-ghost btn-mini"
          onClick={() => void navigator.clipboard.writeText(text)}
          disabled={!text}
        >
          {t("aiLog.copy")}
        </button>
      </div>
      <pre className="ai-log-pre">{text || t("aiLog.emptyValue")}</pre>
    </div>
  );
}

// ── Image canvas (center) ─────────────────────────────────────────────────────
type ViewableImage = { id?: string; filePath?: string; fileUrl: string; width: number; height: number };

function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function ZoomableImageStage({
  image,
  compareBeforeImage,
  automaticComparison = true,
  comparisonSurface = "",
  alt,
}: {
  image: ViewableImage;
  compareBeforeImage?: ViewableImage | null;
  automaticComparison?: boolean;
  comparisonSurface?: string;
  alt: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const beforeImageRef = useRef<HTMLImageElement>(null);
  const pointerPointRef = useRef<{ x: number; y: number } | null>(null);
  const compareClipRef = useRef<HTMLDivElement>(null);
  const compareDividerRef = useRef<HTMLButtonElement>(null);
  const compareDragRef = useRef(false);
  const compareRectRef = useRef<DOMRect | null>(null);
  const comparePositionRef = useRef(50);
  const pendingComparePositionRef = useRef(50);
  const compareAnimationFrameRef = useRef<number | null>(null);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const panMovedRef = useRef(false);
  const wheelTransformRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });
  const wheelHandlerRef = useRef<(event: WheelEvent) => void>(() => {});
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [shellSize, setShellSize] = useState({ width: 0, height: 0 });
  const [intrinsicSize, setIntrinsicSize] = useState({ width: 0, height: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isOverImage, setIsOverImage] = useState(false);
  const canCompare = Boolean(
    compareBeforeImage?.fileUrl &&
    compareBeforeImage.fileUrl !== image.fileUrl &&
    (!compareBeforeImage.filePath ||
      !image.filePath ||
      compareBeforeImage.filePath !== image.filePath),
  );
  const [compareEnabled,setCompareEnabled]=useResultComparison(comparisonSurface,image.id ?? image.fileUrl,compareBeforeImage?.filePath ?? compareBeforeImage?.fileUrl ?? "",canCompare,automaticComparison);
  wheelTransformRef.current = { zoom, pan };
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const history = useAppStore((state) => state.history);
  const navigation = useMemo(() => imageStageNavigation(history, image), [history, image]);
  const navigationText = historyPickerText(language);
  const previewImages = useMemo(() => {
    if (!fullscreen) return [];
    return navigation.index < 0
      ? [{ src: image.fileUrl, alt }]
      : history.map((item, index) => ({
          src: index === navigation.index ? image.fileUrl : item.fileUrl,
          alt,
        }));
  }, [fullscreen, navigation.index, image.fileUrl, alt, history]);
  const frameSize = useMemo(() => {
    const shellWidth = shellSize.width;
    const shellHeight = shellSize.height;
    const imageWidth = Math.max(1, intrinsicSize.width || image.width || 1);
    const imageHeight = Math.max(1, intrinsicSize.height || image.height || 1);
    if (shellWidth <= 0 || shellHeight <= 0) return undefined;
    const aspect = imageWidth / imageHeight;
    let width = shellWidth;
    let height = width / aspect;
    if (height > shellHeight) {
      height = shellHeight;
      width = height * aspect;
    }
    return { width, height };
  }, [image.height, image.width, intrinsicSize.height, intrinsicSize.width, shellSize.height, shellSize.width]);

  useEffect(() => {
    // Reset transforms for the new picture, but keep the full-size viewer mounted.
    setZoom(1);
    setPan({ x: 0, y: 0 });
    panStartRef.current = null;
    panMovedRef.current = false;
    setIsPanning(false);
    comparePositionRef.current = 50;
    pendingComparePositionRef.current = 50;
    if (compareAnimationFrameRef.current !== null) {
      cancelAnimationFrame(compareAnimationFrameRef.current);
      compareAnimationFrameRef.current = null;
    }
    if (compareClipRef.current) compareClipRef.current.style.clipPath = "inset(0 0 0 50%)";
    if (compareDividerRef.current) compareDividerRef.current.style.left = "50%";
    setIntrinsicSize({ width: 0, height: 0 });
  }, [image.fileUrl, compareBeforeImage?.fileUrl, automaticComparison]);

  useEffect(() => {
    const point = pointerPointRef.current;
    setIsOverImage(Boolean(point && containsDisplayedImagePoint(point.x, point.y)));
  }, [zoom, pan, frameSize, intrinsicSize, compareEnabled, image.fileUrl]);

  useEffect(() => {
    const element = shellRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setShellSize({ width: rect.width, height: rect.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    // React's delegated wheel listeners are passive; the image must consume
    // scrolling without moving the surrounding page.
    const wheel = (event: WheelEvent) => wheelHandlerRef.current(event);
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      element.removeEventListener('wheel', wheel);
    };
  }, []);

  useEffect(() => () => {
    if (compareAnimationFrameRef.current !== null) {
      cancelAnimationFrame(compareAnimationFrameRef.current);
    }
  }, []);


  function clampPanForZoom(nextPan: { x: number; y: number }, nextZoom: number) {
    if (!frameSize || shellSize.width <= 0 || shellSize.height <= 0) return nextPan;
    const baseLeft = (shellSize.width - frameSize.width) / 2;
    const baseTop = (shellSize.height - frameSize.height) / 2;
    const scaledWidth = frameSize.width * nextZoom;
    const scaledHeight = frameSize.height * nextZoom;
    const centeredX = (shellSize.width - scaledWidth) / 2 - baseLeft;
    const centeredY = (shellSize.height - scaledHeight) / 2 - baseTop;
    const minX = scaledWidth > shellSize.width ? shellSize.width - baseLeft - scaledWidth : centeredX;
    const maxX = scaledWidth > shellSize.width ? -baseLeft : centeredX;
    const minY = scaledHeight > shellSize.height ? shellSize.height - baseTop - scaledHeight : centeredY;
    const maxY = scaledHeight > shellSize.height ? -baseTop : centeredY;
    return {
      x: clampNumber(nextPan.x, minX, maxX),
      y: clampNumber(nextPan.y, minY, maxY),
    };
  }

  wheelHandlerRef.current = (event: WheelEvent) => {
    if (!event.deltaY || !Number.isFinite(event.deltaY) || !frameSize || !shellRef.current) return;
    event.preventDefault();
    if (panStartRef.current || compareDragRef.current) return;
    const previous = wheelTransformRef.current;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? shellSize.height : 1);
    const nextZoom = clampNumber(previous.zoom * Math.exp(-clampNumber(delta, -100, 100) * 0.002), 1, 8);
    if (nextZoom === previous.zoom) return;
    const bounds = shellRef.current.getBoundingClientRect();
    const pointX = event.clientX - bounds.left - (shellSize.width - frameSize.width) / 2;
    const pointY = event.clientY - bounds.top - (shellSize.height - frameSize.height) / 2;
    const ratio = nextZoom / previous.zoom;
    const nextPan = nextZoom === 1 ? { x: 0, y: 0 } : clampPanForZoom({
      x: pointX - (pointX - previous.pan.x) * ratio,
      y: pointY - (pointY - previous.pan.y) * ratio,
    }, nextZoom);
    // Keep consecutive wheel events in sync even before React commits a frame.
    wheelTransformRef.current = { zoom: nextZoom, pan: nextPan };
    setZoom(nextZoom);
    setPan(nextPan);
  };

  function updateComparePosition(clientX: number) {
    const rect = compareRectRef.current ?? frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    const next = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    pendingComparePositionRef.current = clampNumber(next, 0, 100);
    if (compareAnimationFrameRef.current !== null) return;
    compareAnimationFrameRef.current = requestAnimationFrame(() => {
      const position = pendingComparePositionRef.current;
      comparePositionRef.current = position;
      if (compareClipRef.current) {
        compareClipRef.current.style.clipPath = `inset(0 0 0 ${position}%)`;
      }
      if (compareDividerRef.current) {
        compareDividerRef.current.style.left = `${position}%`;
      }
      compareAnimationFrameRef.current = null;
    });
  }

  function beginCompareDragging(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    compareDragRef.current = true;
    compareRectRef.current = frameRef.current?.getBoundingClientRect() ?? null;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateComparePosition(event.clientX);
  }

  function moveCompareDivider(event: React.PointerEvent<HTMLButtonElement>) {
    if (compareDragRef.current) updateComparePosition(event.clientX);
  }

  function stopCompareDragging(event: React.PointerEvent<HTMLButtonElement>) {
    compareDragRef.current = false;
    compareRectRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function containsDisplayedImagePoint(x: number, y: number) {
    // Different before/after aspect ratios may letterbox inside the same frame.
    const bounds = frameRef.current?.getBoundingClientRect();
    const before = compareEnabled && canCompare && bounds && x < bounds.left + bounds.width * comparePositionRef.current / 100;
    return imageStageContainsPoint(before ? beforeImageRef.current : imageRef.current, x, y);
  }

  function moveHistoryImage(delta: number) {
    const state = useAppStore.getState();
    // Read the current selection again for rapid/repeated keys, before React commits.
    const current = state.activeTab === "inspect" ? image : resolveCanvasImage(state) ?? image;
    const live = imageStageNavigation(state.history, current);
    const next = delta < 0 ? live.previous : live.next;
    if (!next) return;
    if (!fullscreen) shellRef.current?.focus({ preventScroll: true });
    state.selectImage(next);
  }

  function handleStageKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if ((event.target as HTMLElement).closest('input,textarea,select,button,a,[contenteditable]:not([contenteditable="false"]),[role="textbox"]')) return;
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!delta || navigation.index < 0) return;
    event.preventDefault();
    event.stopPropagation();
    moveHistoryImage(delta);
  }

  function handleImageClick(event: React.MouseEvent<HTMLDivElement>) {
    if(panMovedRef.current){panMovedRef.current=false;event.preventDefault();return;}
    if (!compareEnabled && !(event.target as HTMLElement).closest("button") && containsDisplayedImagePoint(event.clientX, event.clientY)) setFullscreen(true);
  }

  function handleImageDoubleClick(event: React.MouseEvent<HTMLDivElement>) {
    if (panMovedRef.current || (event.target as HTMLElement).closest("button")) return;
    if (containsDisplayedImagePoint(event.clientX, event.clientY)) setFullscreen(true);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button") || !containsDisplayedImagePoint(event.clientX, event.clientY)) return;
    event.currentTarget.focus({preventScroll:true});
    panMovedRef.current = false;
    if (zoom <= 1) return;
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target as HTMLElement;
    if (target.closest("button")) return;
    event.preventDefault();
    panStartRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
    setIsPanning(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    pointerPointRef.current = { x: event.clientX, y: event.clientY };
    setIsOverImage(containsDisplayedImagePoint(event.clientX, event.clientY));
    if (!panStartRef.current) return;
    const start = panStartRef.current;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) panMovedRef.current = true;
    setPan(clampPanForZoom({
      x: start.panX + event.clientX - start.x,
      y: start.panY + event.clientY - start.y,
    }, zoom));
  }

  function stopPanning(event: React.PointerEvent<HTMLDivElement>) {
    setIsPanning(false);
    panStartRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be released when the pointer leaves the app window.
    }
  }

  return (
    <div className="image-stage">
      <div className="image-viewer-toolbar"><ImageFavoriteButton src={image.fileUrl}/>
        {navigation.index >= 0 && <>
          <button type="button" className="btn btn-ghost btn-mini" aria-label={navigationText[1]} title={navigationText[1]} disabled={!navigation.previous} onClick={() => moveHistoryImage(-1)}>‹</button>
          <span>{navigation.index + 1} / {history.length}</span>
          <button type="button" className="btn btn-ghost btn-mini" aria-label={navigationText[2]} title={navigationText[2]} disabled={!navigation.next} onClick={() => moveHistoryImage(1)}>›</button>
        </>}
        <button type="button" className="btn btn-ghost btn-mini" onClick={()=>setFullscreen(true)}>{workflowText(language).preview}</button>
        {canCompare ? (
          <button
            type="button"
            className={clsx("btn btn-ghost btn-mini", compareEnabled && "active")}
            onClick={() => setCompareEnabled((value) => !value)}
          >
            {t("viewer.compare")}
          </button>
        ) : null}
      </div>
      <div
        ref={shellRef}
        data-image-copy-src={image.fileUrl}
        onClick={handleImageClick}
        onDoubleClick={handleImageDoubleClick}
        tabIndex={0}
        aria-label={alt}
        onKeyDown={handleStageKeyDown}
        className={clsx("zoom-frame-shell", zoom > 1 && "is-zoomed", isPanning && "is-panning", isOverImage && "is-over-image")}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => { pointerPointRef.current = null; setIsOverImage(false); }}
        onPointerUp={stopPanning}
        onPointerCancel={stopPanning}
        onLostPointerCapture={stopPanning}
        onAuxClick={(event) => event.preventDefault()}
      >
        <div
          ref={frameRef}
          className={clsx("zoom-frame", compareEnabled && canCompare && "is-comparing")}
          style={{ ...frameSize, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        >
          {compareEnabled && canCompare ? (
            <>
              <img ref={beforeImageRef} className="zoom-image" src={compareBeforeImage!.fileUrl} alt={t("viewer.beforeAlt")} draggable={false} />
              <div ref={compareClipRef} className="compare-after-clip" style={{ clipPath: "inset(0 0 0 50%)" }}>
                <img
                  ref={imageRef}
                  className="zoom-image zoom-image-absolute"
                  src={image.fileUrl}
                  alt={t("viewer.afterAlt")}
                  draggable={false}
                  onLoad={(event) => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    if (naturalWidth > 0 && naturalHeight > 0) setIntrinsicSize({ width: naturalWidth, height: naturalHeight });
                  }}
                  onError={() => {
                    if (image.id) void useAppStore.getState().dropMissingImage(image.id);
                  }}
                />
              </div>
              <button
                ref={compareDividerRef}
                type="button"
                className="compare-divider"
                style={{ left: "50%" }}
                onPointerDown={beginCompareDragging}
                onPointerMove={moveCompareDivider}
                onPointerUp={stopCompareDragging}
                onPointerCancel={stopCompareDragging}
                aria-label={t("viewer.compareDividerLabel")}
                title={t("viewer.compareDividerLabel")}
              >
                <span />
              </button>
            </>
          ) : (
            <img
              ref={imageRef}
              className="zoom-image"
              src={image.fileUrl}
              alt={alt}
              draggable={zoom === 1}
              title={t("viewer.dragTitle")}
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) setIntrinsicSize({ width: naturalWidth, height: naturalHeight });
              }}
              onDragStart={(event) => {
                event.preventDefault();
                panMovedRef.current = true;
                window.naiDesktop.startImageDrag(image.fileUrl);
              }}
              onError={() => {
                if (image.id) void useAppStore.getState().dropMissingImage(image.id);
              }}
            />
          )}
        </div>
      </div>
      {fullscreen&&<AppPortal><div className="style-image-lightbox" role="dialog" aria-modal="true" aria-label={alt} onClick={event=>{if(event.target===event.currentTarget)setFullscreen(false);}}><button type="button" aria-label={t("common.close")} onClick={()=>setFullscreen(false)}>×</button><PreviewImageViewer
        images={previewImages}
        index={Math.max(0, navigation.index)}
        onIndex={index => { const next = useAppStore.getState().history[index]; if (navigation.index >= 0 && next) useAppStore.getState().selectImage(next); }}
        navigation={navigation.index < 0 ? undefined : {
          index: navigation.index, total: history.length,
          onPrevious: navigation.previous ? () => moveHistoryImage(-1) : undefined,
          onNext: navigation.next ? () => moveHistoryImage(1) : undefined,
        }}
        onBackgroundClick={()=>setFullscreen(false)}
      /></div></AppPortal>}
    </div>
  );
}

export function ImageCanvas({ redesign = false }: { redesign?: boolean } = {}) {
  const currentImage = useAppStore(resolveCanvasImage);
  const comparisonBeforeImage = useAppStore((state) => state.comparisonBeforeImage);
  const comparisonSurface = useAppStore((state) => state.comparisonSurface);
  const activeCanvasSurface = useAppStore((state) => state.activeCanvasSurface);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const generationPreview = useAppStore((state) => state.generationPreview);
  const generationPhase = useAppStore((state) => state.generationPhase);
  const activeTab = useAppStore((state) => state.activeTab);
  const generate = useAppStore((state) => state.generate);
  const settings = useAppStore((state) => state.settings);
  const language = settings?.language;
  const inspectImageUrl = useAppStore((state) => state.inspectImageUrl);
  const loadWorkbenchFromPath = useAppStore((state) => state.loadWorkbenchFromPath);
  const [dropOver, setDropOver] = useState(false);
  const [handoffPreview, setHandoffPreview] = useState<typeof generationPreview>(null);
  const [handoffLeaving, setHandoffLeaving] = useState(false);
  const superDrop = settings?.superDrop ?? false;
  const dropEnabled = superDrop || activeTab === "generate" || activeTab === "postprocess";
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const streamPreviewComplete = generationPhase === "saving" || (generationPreview?.progress ?? 0) >= 1;
  const visibleGenerationPreview = isGenerating ? generationPreview : handoffPreview;
  const previewComplete = !isGenerating || streamPreviewComplete;
  const relayWaiting = useAppStore(s=>Boolean(s.relayWait));
  const waitingCopy = relayWaiting ? {title:t("relay.awaitRetry"),hint:t("station.manual")} : generationPhase === "preparing"
    ? { title: t("canvas.preparingTitle"), hint: t("canvas.preparingHint") }
    : generationPhase === "requesting"
      ? { title: t("canvas.requestingTitle"), hint: t("canvas.requestingHint") }
      : generationPhase === "saving"
        ? { title: t("canvas.savingTitle"), hint: t("canvas.savingHint") }
        : { title: t("canvas.generatingTitle"), hint: t("canvas.generatingHint") };
  const comparisonBelongsToActiveTab =
    (activeTab === "generate" && comparisonSurface?.startsWith("generate:")) ||
    (activeTab === "inpaint" && comparisonSurface === "inpaint") ||
    (activeTab === "postprocess" && comparisonSurface?.startsWith("postprocess:"));

  useEffect(() => {
    if (isGenerating) {
      if (generationPreview?.imageDataUrl && streamPreviewComplete) {
        setHandoffPreview(generationPreview);
        setHandoffLeaving(false);
      } else if (generationPhase === "preparing" || generationPhase === "requesting") {
        setHandoffPreview(null);
        setHandoffLeaving(false);
      }
      return;
    }
    if (!handoffPreview?.imageDataUrl) return;
    // A successful store handoff uses the exact final stream frame while the
    // durable local URL decodes. If it does not match, the request failed or was
    // cancelled and no completion cross-fade should be shown.
    if (currentImage?.fileUrl !== handoffPreview.imageDataUrl) {
      setHandoffPreview(null);
      setHandoffLeaving(false);
      return;
    }
    let firstFrame = 0;
    let secondFrame = 0;
    let finishTimer = 0;
    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        setHandoffLeaving(true);
        finishTimer = window.setTimeout(() => {
          setHandoffPreview(null);
          setHandoffLeaving(false);
        }, 180);
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(finishTimer);
    };
  }, [generationPhase, generationPreview, handoffPreview, isGenerating, streamPreviewComplete]);

  function handleDragOver(e: React.DragEvent) {
    if (!dropEnabled || !hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    setDropOver(true);
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDropOver(false);
    if (!dropEnabled) return;
    const filePath = await droppedImagePath(e.dataTransfer);
    if (filePath) {
      void loadWorkbenchFromPath(filePath, {restoreMetadata: activeTab === "generate"});
    }
  }

  if (activeTab === "inspect") {
    return (
      <main className="canvas-area">
        {inspectImageUrl ? (
          <ZoomableImageStage image={{ fileUrl: inspectImageUrl, width: 1, height: 1 }} alt={t("inspect.canvasAlt")} />
        ) : (
          <div className="coming-soon">
            <div className="coming-soon-icon"><Icon name="scan" /></div>
            <h2>{t("inspect.canvasTitle")}</h2>
            <p>{t("inspect.canvasHint")}</p>
          </div>
        )}
      </main>
    );
  }

  if (activeTab === "convert") {
    return (
      <main className="canvas-area">
        <div className="coming-soon">
          <div className="coming-soon-icon"><Icon name="swap" /></div>
          <h2>{t("convert.title")}</h2>
          <p>{t("convert.emptyHint1")}</p>
        </div>
      </main>
    );
  }

  if (activeTab === "postprocess" && !currentImage && !isGenerating) {
    return (
      <main
        className="canvas-area"
        onDragOver={handleDragOver}
        onDragLeave={() => setDropOver(false)}
        data-image-paste="drop" tabIndex={0} onDrop={handleDrop}
      >
        {dropOver && (
          <div className="superdrop-overlay">
            <span>{t("canvas.dropToLoad")}</span>
          </div>
        )}
        <div className="coming-soon">
          <div className="coming-soon-icon"><Icon name="wand" /></div>
          <h2>{t("postprocess.emptyTitle")}</h2>
          <p>{t("postprocess.emptyHint")}</p>
          <Button variant="primary" className="workbench-empty-action" onClick={() => void useAppStore.getState().loadWorkbenchImage()}>
            <IconText icon={<Icon name="folderOpen" />}>{t("workbench.load")}</IconText>
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main
      className="canvas-area"
      onDragOver={handleDragOver}
      onDragLeave={() => setDropOver(false)}
      data-image-paste="drop" tabIndex={0} onDrop={handleDrop}
    >
      {dropOver && (
        <div className="superdrop-overlay">
          <span>{t("canvas.dropToLoad")}</span>
        </div>
      )}
      {(isGenerating || handoffPreview) && (
        <div
          className={clsx(
            "generating-overlay",
            visibleGenerationPreview?.imageDataUrl ? "has-stream-preview" : "is-waiting",
            !isGenerating && "is-completing",
            handoffLeaving && "is-leaving",
          )}
          aria-live="polite"
        >
          {visibleGenerationPreview?.imageDataUrl ? (
            <>
              <div className="generation-stream-frame">
                <img src={visibleGenerationPreview.imageDataUrl} alt={t("canvas.streamingTitle")} />
              </div>
              <div className="generation-stream-status">
                <strong>{previewComplete ? t("canvas.savingTitle") : t("canvas.streamingTitle")}</strong>
                <small>
                  {previewComplete
                    ? t("canvas.savingHint")
                    : f("canvas.streamingProgress", {
                        current: visibleGenerationPreview.currentStep ?? 0,
                        total: visibleGenerationPreview.totalSteps ?? 0,
                        percent: Math.round(visibleGenerationPreview.progress * 100),
                      })}
                </small>
                <span aria-hidden="true">
                  <i style={{ width: `${Math.round(visibleGenerationPreview.progress * 100)}%` }} />
                </span>
              </div>
            </>
          ) : (
            <div className="generation-wait-card">
              {!relayWaiting && <div className="spinner" />}
              <div className="generation-wait-copy">
                <strong>{waitingCopy.title}</strong>
                <small>{waitingCopy.hint}</small>
              </div>
              {!relayWaiting && <span className="generation-wait-track" aria-hidden="true"><i /></span>}
            </div>
          )}
        </div>
      )}
      {!currentImage && !isGenerating && (
        <button className="empty-canvas" onClick={generate}>
          {redesign ? <span className="empty-illustration is-plain" aria-hidden="true">
            <Icon name="image" />
          </span> : <span className="empty-illustration" aria-hidden="true">
            <span className="empty-orb empty-orb-a" />
            <span className="empty-orb empty-orb-b" />
            <span className="empty-gem"><Icon name="sparkles" /></span>
          </span>}
          <strong>{t("canvas.emptyTitle")}</strong>
          <span>{t("canvas.emptyHint")}</span>
          <span className="empty-shortcuts">
            <span>{t("canvas.shortcutAutocomplete")}</span>
            <span>{dropEnabled ? t("canvas.shortcutDrop") : t("canvas.shortcutApiOnly")}</span>
            <span>{t("canvas.shortcutReuse")}</span>
          </span>
        </button>
      )}
      {currentImage && <ZoomableImageStage
        image={currentImage}
        compareBeforeImage={comparisonBelongsToActiveTab && comparisonSurface === activeCanvasSurface ? comparisonBeforeImage : null}
        comparisonSurface={activeCanvasSurface}
        automaticComparison={normalizeAutomaticComparison(settings?.automaticComparison)[activeCanvasSurface]}
        alt={t("canvas.resultAlt")}
      />}
    </main>
  );
}

// ── Reusable in-app input modal (Electron has no window.prompt) ────────────────
function InputModal({
  title,
  label,
  initial,
  initialRating,
  confirmText,
  onConfirm,
  onClose,
}: {
  title: string;
  label: string;
  initial: string;
  initialRating?: number;
  confirmText?: string;
  onConfirm: (value: string, rating?: number) => void;
  onClose: () => void;
}) {
  const ft=useFeatureText();
  const [value, setValue] = useState(initial);
  const [rating, setRating] = useState(String(initialRating ?? 0));
  const ratingValid = initialRating === undefined || (rating.trim() !== "" && Number.isFinite(Number(rating)) && Number(rating) >= 0 && Number(rating) <= 5);
  const submit = () => { if(value.trim() && ratingValid) onConfirm(value, initialRating === undefined ? undefined : Number(rating)); };
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <AppPortal>
      <div className="modal-backdrop" onMouseDown={onClose}>
        <div className="modal input-modal" onMouseDown={(e) => e.stopPropagation()}>
          <header>
            <h2>{title}</h2>
            <button aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
          </header>
          <div className="input-modal-body">
            <label className="field">
              <span>{label}</span>
              <input
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submit();
                  else if (e.key === "Escape") onClose();
                }}
              />
            </label>
            {initialRating !== undefined && <fieldset style={{border:0,padding:0,margin:0,display:"grid",gap:10}}><legend>{ft("评分 / Rating（0–5）")}</legend>
              <SelectMenu ariaLabel={ft("快捷评分")} label={ft("快捷评分")} value={rating} options={Array.from({length:11},(_,i)=>({value:String(i/2),label:String(i/2)}))} onChange={setRating}/>
              <label className="field"><span>{ft("自定义评分（例如 3.6、4.8）")}</span><input aria-label={ft("自定义评分")} type="number" min={0} max={5} step="any" value={rating} onChange={e=>setRating(e.target.value)} /></label>
              {!ratingValid && <p role="alert">{ft("请输入 0 到 5 之间的数字。")}</p>}
            </fieldset>}
          </div>
          <footer className="input-modal-footer">
            <Button onClick={onClose}>{t("common.cancel")}</Button>
            <Button variant="primary" disabled={!value.trim() || !ratingValid} onClick={submit}>{confirmText ?? t("common.confirm")}</Button>
          </footer>
        </div>
      </div>
    </AppPortal>
  );
}

type ProxyPreset = AppSettings["proxyMode"];

function proxyPresetFor(mode: AppSettings["proxyMode"], value: string): ProxyPreset {
  if (["auto", "direct", "http", "socks", "custom"].includes(mode)) return mode;
  const normalized = value.trim().toLowerCase().replace(/\/$/, "");
  if (!normalized) return "direct";
  if (normalized === DEFAULT_HTTP_PROXY) return "http";
  if (normalized === DEFAULT_SOCKS_PROXY) return "socks";
  return "custom";
}

function ProxyPresetControl({ mode, value, onChange }: {
  mode: AppSettings["proxyMode"];
  value: string;
  onChange: (mode: AppSettings["proxyMode"], value: string) => void;
}) {
  const [preset, setPreset] = useState<ProxyPreset>(() => proxyPresetFor(mode, value));
  const [customValue, setCustomValue] = useState(value);
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);

  useEffect(() => {
    setCustomValue(value);
    setPreset(proxyPresetFor(mode, value));
  }, [mode, value]);

  function selectPreset(next: ProxyPreset) {
    setPreset(next);
    if (next === "auto" || next === "direct") onChange(next, "");
    if (next === "http") onChange(next, DEFAULT_HTTP_PROXY);
    if (next === "socks") onChange(next, DEFAULT_SOCKS_PROXY);
    if (next === "custom") onChange(next, customValue);
  }

  return (
    <div className="proxy-preset-control">
      <label className="field">
        <span>{t("proxy.label")}</span>
        <SelectMenuCompat value={preset} onChange={(event) => selectPreset(event.target.value as ProxyPreset)}>
          <option value="auto">{t("proxy.auto")}</option>
          <option value="http">{t("proxy.http")}</option>
          <option value="direct">{t("proxy.direct")}</option>
          <option value="socks">{t("proxy.socks")}</option>
          <option value="custom">{t("proxy.custom")}</option>
        </SelectMenuCompat>
      </label>
      {preset === "custom" && (
        <label className="field">
          <span>{t("proxy.customLabel")}</span>
          <input
            value={customValue}
            placeholder={t("proxy.placeholder")}
            onChange={(event) => {
              setCustomValue(event.target.value);
              onChange("custom", event.target.value);
            }}
          />
        </label>
      )}
      <div className={clsx("proxy-current", (preset === "direct" || preset === "auto") && "direct")}>
        <strong>{preset === "auto" ? t("proxy.currentAuto") : preset === "direct" ? t("proxy.currentDirect") : t("proxy.currentProxy")}</strong>
        <code>{preset === "auto" ? t("proxy.autoValue") : preset === "direct" ? t("proxy.directValue") : (preset === "custom" ? customValue : value) || t("proxy.empty")}</code>
      </div>
    </div>
  );
}

function TokenGuideModal({ onClose }: { onClose: () => void }) {
  const [previewImage, setPreviewImage] = useState("");
  const language = useAppStore((state) => state.settings?.language);
  const text = getTokenGuideText(language);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if (previewImage) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, previewImage]);
  const steps = text.steps.map((step, index) => ({
    ...step,
    image: `./tutorial/token-step-${index + 1}.webp`,
  }));
  return (
    <AppPortal>
      <div className="modal-backdrop token-guide-backdrop">
        <div className="modal token-guide-modal">
          <header>
            <div>
              <h2>{text.title}</h2>
              <p>{text.subtitle}</p>
            </div>
            <button type="button" aria-label={text.close} onClick={onClose}><Icon name="close" /></button>
          </header>
          <div className="token-guide-body">
            {steps.map((item, index) => (
              <figure className="token-guide-step" key={item.image}>
                <figcaption>
                  <span className="token-guide-number">{index + 1}</span>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.description}</p>
                  </div>
                </figcaption>
                <button type="button" className="token-guide-image-button" onClick={() => setPreviewImage(item.image)}>
                  <img src={item.image} alt={`${text.stepAltPrefix} ${text.stepAltSuffix} ${index + 1}: ${item.title}`} loading="lazy" draggable={false} />
                  <span>{text.zoom}</span>
                </button>
              </figure>
            ))}
            <div className="token-guide-warning">
              {text.warning}
            </div>
          </div>
          <footer>
            <Button onClick={() => window.naiDesktop.openExternal(novelAiImageUrl)}>{text.openNovelAi}</Button>
            <Button variant="primary" onClick={onClose}>{text.confirm}</Button>
          </footer>
        </div>
      </div>
      {previewImage && (
        <div className="token-guide-preview" onClick={event=>{if(event.target===event.currentTarget)setPreviewImage("");}}>
          <button type="button" aria-label={text.close} onClick={() => setPreviewImage("")}><Icon name="close" /></button>
          <PreviewImageViewer images={[{src:previewImage,alt:text.previewAlt}]} index={0} onIndex={()=>{}} onBackgroundClick={()=>setPreviewImage("")}/>
        </div>
      )}
    </AppPortal>
  );
}

// ── History panel ─────────────────────────────────────────────────────────────
function HistoryPanel({ redesign }: { redesign: boolean }) {
  const [quick,setQuick]=useState(false);
  const cardTab=useAppStore(s=>s.activeTab);
  const canUseCards=cardTab==='generate'||cardTab==='inpaint';
  const history = useAppStore((state) => state.history);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const generationPhase = useAppStore((state) => state.generationPhase);
  const dates = useAppStore((state) => state.historyDates);
  const groups = useAppStore((state) => state.historyGroups);
  const selectedDate = useAppStore((state) => state.selectedDate);
  const selectedGroupId = useAppStore((state) => state.selectedGroupId);
  const setSelectedDate = useAppStore((state) => state.setSelectedDate);
  const setSelectedGroupId = useAppStore((state) => state.setSelectedGroupId);
  const createHistoryGroup = useAppStore((state) => state.createHistoryGroup);
  const renameHistoryGroup = useAppStore((state) => state.renameHistoryGroup);
  const deleteHistoryGroup = useAppStore((state) => state.deleteHistoryGroup);
  const exportHistoryGroup = useAppStore((state) => state.exportHistoryGroup);
  const setHistoryItemGroup = useAppStore((state) => state.setHistoryItemGroup);
  const selectImage = useAppStore((state) => state.selectImage);
  const deleteHistory = useAppStore((state) => state.deleteHistory);
  const renameHistoryItem = useAppStore((state) => state.renameHistoryItem);
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const setToast = useAppStore((state) => state.setToast);
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const relayWaiting = useAppStore(s=>Boolean(s.relayWait));
  const pendingHistoryLabel = relayWaiting ? t("relay.awaitRetry") : generationPhase === "saving" ? t("canvas.savingTitle") : t("canvas.generatingTitle");
  const [newGroupName, setNewGroupName] = useState("");
  // Renaming stays inside the app so it is themeable and non-blocking.
  const [renameTarget, setRenameTarget] = useState<
    { kind: "item" | "group"; id: string; initial: string; title: string; label: string } | null
  >(null);
  const [filePathTarget,setFilePathTarget]=useState<string>();
  const [historyPreview, setHistoryPreview] = useState<{ images: PreviewImage[]; index: number } | null>(null);
  function openHistoryItem(item: HistoryItem) {
    if (!isGenerating) {
      selectImage(item);
      return;
    }
    // A finished task can prepend results while the viewer is open. Keep the
    // visible list independent of both that refresh and the workbench inputs.
    const index = history.findIndex(entry => entry.id === item.id);
    if (index >= 0) setHistoryPreview({
      images: history.map(entry => ({ src: entry.fileUrl, alt: entry.filePath.split(/[\\/]/).pop() || t("history.thumbAlt") })),
      index,
    });
  }
  const historyScrollRef = useRef<HTMLDivElement>(null);
  // Keep very large history lists virtualized even while generating so toggling
  // isGenerating never mounts thousands of history cards at once, while small
  // lists keep direct snapshot browsing.
  const virtualizeHistory = history.length >= 80 && (!isGenerating || history.length >= 200);
  const historyRowVirtualizer = useVirtualizer({
    count: virtualizeHistory ? Math.ceil(history.length / 2) : 0,
    getScrollElement: () => historyScrollRef.current,
    estimateSize: () => 236,
    overscan: 4,
    getItemKey: (index) => history[index * 2]?.id ?? index,
  });
  const historyItemGroupOptions = [
    { value: "", label: t("history.ungrouped") },
    ...groups.map((group) => ({ value: group.id, label: group.name })),
  ];

  function renameItem(item: HistoryItem) {
    const current = item.filePath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") ?? "";
    setRenameTarget({ kind: "item", id: item.id, initial: current, title: t("history.renameImageModal"), label: t("history.renameImageLabel") });
  }

  function submitGroup() {
    const name = newGroupName.trim();
    if (!name) return;
    void createHistoryGroup(name);
    setNewGroupName("");
  }

  const activeGroup = groups.find((g) => g.id === selectedGroupId);
  const canExport = selectedGroupId !== "" && history.length > 0;

  function renameActiveGroup() {
    if (!activeGroup) return;
    setRenameTarget({ kind: "group", id: activeGroup.id, initial: activeGroup.name, title: t("history.renameGroupModal"), label: t("history.renameGroupLabel") });
  }

  function confirmRename(value: string) {
    const name = value.trim();
    const target = renameTarget;
    setRenameTarget(null);
    if (!name || !target) return;
    if (target.kind === "item") void renameHistoryItem(target.id, name);
    else void renameHistoryGroup(target.id, name);
  }

  async function deleteActiveGroup() {
    if (!activeGroup) return;
    if (await confirmAction(f("history.deleteGroupConfirm", { name: activeGroup.name }))) {
      void deleteHistoryGroup(activeGroup.id);
    }
  }

  async function deleteItem(item: HistoryItem) {
    if (!(await confirmAction(`${t("common.delete")}: ${item.filePath.split(/[\\/]/).pop()}?`))) return;
    const deleted = await deleteHistory(item.id);
    if (deleted) setToast(t("history.deleteImageDone"));
  }

  async function inspectHistoryMetadata(item: HistoryItem) {
    const result = await window.naiDesktop.saveMetadataSnapshotFromPath(item.filePath);
    if (!result.ok) {
      setToast(t("history.metadataFailed"));
      return;
    }
    setActiveTab("metadata");
  }

  const renderHistoryItem = (item: HistoryItem) => (
    <div className="history-item" key={item.id}>
      <button type="button" aria-label={t("history.thumbAlt")} onClick={() => openHistoryItem(item)}>
        <div className="history-thumb-frame">
          <img
            src={item.fileUrl}
            alt={t("history.thumbAlt")}
            draggable
            loading="lazy"
            decoding="async"
            title={t("history.dragTitle")}
            onDragStart={(event) => {
              event.preventDefault();
              event.stopPropagation();
              window.naiDesktop.startImageDrag(item.filePath);
            }}
            onError={() => void useAppStore.getState().dropMissingImage(item.id)}
          />
        </div>
      </button>
      <div className="history-item-footer">
        <span className="history-meta">{item.model} · {item.width}×{item.height}</span>
        <div className="history-item-group-row" onClick={(event) => event.stopPropagation()}>
          <SelectMenu
            className="history-item-group-trigger"
            value={item.groupId ?? ""}
            ariaLabel={t("history.itemGroupTitle")}
            label={<Icon name="folder" />}
            options={historyItemGroupOptions}
            onChange={(value) => void setHistoryItemGroup(item.id, value || undefined)}
          />
        </div>
      </div>
      <HistoryItemMenu src={item.fileUrl} label={t("history.moreActions")} filePathLabel={t("history.viewFilePath")} onFilePath={()=>setFilePathTarget(item.filePath)}
        metadataLabel={t("history.menuMetadata")} renameLabel={t("history.rename")} deleteLabel={t("history.menuDelete")}
        metadataTitle={t("history.metadataTitle")} renameTitle={t("history.renameImageTitle")} deleteTitle={t("history.deleteImageTitle")}
        onMetadata={() => void inspectHistoryMetadata(item)} onRename={() => renameItem(item)} onDelete={() => void deleteItem(item)}
        loadParamsLabel={favoritesText(language).loadParams} onLoadParams={() => void applyImageParameters(item.filePath)}/>
    </div>
  );

  const dt = dockText(language);

  if(quick&&canUseCards)return <QuickCards key={cardTab} language={language} back={()=>setQuick(false)}/>;
  return (
    <aside className="history-panel">
      <div className="history-title">
        <div className={redesign ? "history-title-copy" : undefined}>
          <div className="history-title-heading">
            <strong>{t("history.title")}</strong>
            {canUseCards && (
              <button type="button" className="btn secondary compact quick-rail-button" onClick={() => setQuick(true)}>
                <Icon name="template" /> {quickCopy(language)[0]}
              </button>
            )}
          </div>
          <small>{history.length > 0 ? f("history.count", { count: history.length }) : t("history.emptySubtitle")}</small>
        </div>
        {redesign ? <div className="history-title-actions">
          <button
            type="button"
            className="shell-icon-btn history-panel-close-btn"
            title={dt.collapseRight}
            aria-label={dt.collapseRight}
            onClick={() => useAppStore.getState().setWsHistoryCollapsed(true)}
          >
            <Icon name="chevronRight" />
          </button>
        </div> : <ConvertedHistoryRestoreButton disabled={isGenerating} />}
      </div>
      <div className="history-filters">
        <SelectMenu
          ariaLabel={t("history.dateAria")}
          value={selectedDate}
          options={[{ value: "", label: t("history.allDates") }, ...dates.map((date) => ({ value: date, label: date }))]}
          onChange={(value) => void setSelectedDate(value)}
        />
        <SelectMenu
          ariaLabel={t("history.groupAria")}
          value={selectedGroupId}
          options={[
            { value: "", label: t("history.allGroups") },
            { value: "__ungrouped", label: t("history.ungrouped") },
            ...groups.map((group) => ({ value: group.id, label: group.name })),
          ]}
          onChange={(value) => void setSelectedGroupId(value)}
        />
        <div className="history-group-create">
          <input
            value={newGroupName}
            placeholder={t("history.newGroup")}
            onChange={(e) => setNewGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitGroup();
            }}
          />
          <button type="button" onClick={submitGroup}>{t("history.create")}</button>
        </div>
        <div className="history-group-actions">
          <button type="button" disabled={!canExport} title={t("history.exportTitle")} onClick={() => void exportHistoryGroup(selectedGroupId)}>
            <Icon name="download" /> {t("history.export")}
          </button>
          <button type="button" disabled={!activeGroup} title={t("history.renameGroupTitle")} onClick={renameActiveGroup}>
            <Icon name="brush" /> {t("history.rename")}
          </button>
          <button type="button" disabled={!activeGroup} title={t("history.deleteGroupTitle")} onClick={deleteActiveGroup}>
            <Icon name="trash" /> {t("history.delete")}
          </button>
        </div>
        {redesign && <div className="history-restore-row">
          <ConvertedHistoryRestoreButton disabled={isGenerating} />
        </div>}
      </div>
      <div ref={historyScrollRef} className={clsx("history-grid", virtualizeHistory && "is-virtualized")}>
        {isGenerating && (
          <div className="history-item history-item-pending" aria-label={pendingHistoryLabel}>
            <div className="history-thumb-frame history-thumb-pending" aria-hidden="true">
              <span><Icon name="sparkles" /></span>
            </div>
            <div className="history-item-footer">
              <span className="history-meta">{pendingHistoryLabel}</span>
            </div>
          </div>
        )}
        {history.length === 0 && !isGenerating && (
          <div className="history-empty">
            <span><Icon name="image" /></span>
            <strong>{t("history.emptyTitle")}</strong>
            <small>{t("history.emptyHint")}</small>
          </div>
        )}
        {virtualizeHistory ? (
          <div className="history-virtual-inner" style={{ height: historyRowVirtualizer.getTotalSize() }}>
            {historyRowVirtualizer.getVirtualItems().map((row) => (
              <div
                key={row.key}
                ref={historyRowVirtualizer.measureElement}
                data-index={row.index}
                className="history-virtual-row"
                style={{ transform: `translateY(${row.start}px)` }}
              >
                {history.slice(row.index * 2, row.index * 2 + 2).map(renderHistoryItem)}
              </div>
            ))}
          </div>
        ) : history.map(renderHistoryItem)}
      </div>
      {historyPreview && <ImagePreviewDialog
        images={historyPreview.images} index={historyPreview.index}
        onIndex={index => setHistoryPreview(current => current && ({ ...current, index }))}
        onClose={() => setHistoryPreview(null)}
      />}
      {filePathTarget!==undefined&&<FilePathDialog path={filePathTarget} title={t("history.viewFilePath")} copyLabel={t("aiLog.copy")} copiedLabel={t("convert.copied")} closeLabel={t("common.close")} unavailable={t("history.pathUnavailable")} onClose={()=>setFilePathTarget(undefined)}/>}
      {renameTarget && (
        <InputModal
          title={renameTarget.title}
          label={renameTarget.label}
          initial={renameTarget.initial}
          confirmText={t("history.renameConfirm")}
          onConfirm={confirmRename}
          onClose={() => setRenameTarget(null)}
        />
      )}
    </aside>
  );
}

const MemoizedHistoryPanel = memo(HistoryPanel);

// ── Settings modal ────────────────────────────────────────────────────────────

function DesktopLayoutSelector({language}: {language?:string}) {
  const layout=useDesktopLayout();
  const labels=desktopLayoutLabels(language);
  return <label className="field" data-desktop-layout-setting>
    <span>{labels[0]}</span>
    <SelectMenuCompat aria-label={labels[0]} value={layout} onChange={e=>setDesktopLayout(e.target.value)}>
      <option value="classic">{labels[1]}</option>
      <option value="redesign">{labels[2]}</option>
    </SelectMenuCompat>
    <small>{labels[3]}</small>
  </label>;
}
export function SettingsModal({
  onClose,
  variant = "modal",
  onOpenReleaseNotes,
}: {
  onClose: () => void;
  variant?: "modal" | "page";
  onOpenReleaseNotes?: () => void;
}) {
  const ft=useFeatureText();
  const [section, setSection] = useState(
    () => takeRequestedSettingsSection() ?? new URLSearchParams(window.location.search).get("uiSettingsSection") ?? "api",
  );
  const sectionMotion=useStudioRegionMotion(section);
  const [navQuery,setNavQuery]=useState("");
  useEffect(()=>{const navigate=()=>{const next=takeRequestedSettingsSection();if(next)setSection(next);};window.addEventListener('studio:settings-section',navigate);return()=>window.removeEventListener('studio:settings-section',navigate);},[]);
  const settings = useAppStore((state) => state.settings);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const setShowOnboarding = useAppStore((state) => state.setShowOnboarding);
  const [showTokenGuide, setShowTokenGuide] = useState(false);
  const [newTplName, setNewTplName] = useState("");
  const [newTplPrefix, setNewTplPrefix] = useState("");
  const [newTplSuffix, setNewTplSuffix] = useState("");
  const [newTplNeg, setNewTplNeg] = useState("");
  const [modelCheckKind, setModelCheckKind] = useState<"reverse" | "convert" | "translate" | "">("");
  const [modelCheckMessage, setModelCheckMessage] = useState("");
  const [detectedModels, setDetectedModels] = useState<string[]>([]);
  const [detectedKind, setDetectedKind] = useState<"reverse" | "convert" | "translate" | "">("");
  const [tagTestQuery, setTagTestQuery] = useState("");
  const [tagTestMessage, setTagTestMessage] = useState("");
  const [tagTestTags, setTagTestTags] = useState<TagSuggestion[]>([]);
  const [tagTesting, setTagTesting] = useState(false);
  const [aitagCacheStats, setAitagCacheStats] = useState({ bytes: 0, files: 0 });
  const [aitagCacheBusy, setAitagCacheBusy] = useState(false);
  const reverseConvertPresetFileRef = useRef<HTMLInputElement>(null);
  const [reverseConvertPresetStatus, setReverseConvertPresetStatus] = useState("");
  const [renamingReverseConvertPresetId, setRenamingReverseConvertPresetId] = useState("");
  const [renamingReverseConvertPresetName, setRenamingReverseConvertPresetName] = useState("");
  const [aitagCacheRetentionDays, setAitagCacheRetentionDays] = useState(() => {
    const days = Number(localStorage.getItem("langbai.aitag.cache-retention-days.v1") ?? "30");
    return Number.isFinite(days) ? days : 30;
  });
  const language = settings?.language;
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);

  useEffect(() => {
    if (section !== "storage") return;
    void window.naiDesktop.aitagCacheStats().then(setAitagCacheStats).catch(() => undefined);
  }, [section]);

  if (!settings) return null;

  const promptPresetTask = section === "ai-reverse" ? "reverse" : "convert";
  const promptPresetSelectionKey = promptPresetTask === "reverse" ? "reverseSystemPromptPresetId" : "convertSystemPromptPresetId";
  const promptPresetSelectedId = settings[promptPresetSelectionKey] ?? settings.reverseConvertPromptPresetId;
  const promptImportText = systemPromptImportText(settings.language);
  const update = async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    await window.naiDesktop.setSetting(key, value);
    await refreshSettings();
  };
  const persistReverseConvertPresets = async (
    presets: ImageTaskPromptPreset[],
    selectedId: string,
  ) => {
    await window.naiDesktop.setSetting("reverseConvertPromptPresets", presets);
    await window.naiDesktop.setSetting(promptPresetSelectionKey, selectedId);
    await refreshSettings();
  };
  const importReverseConvertPreset = async (file?: File) => {
    if (!file) return;
    setReverseConvertPresetStatus("");
    try {
      if (file.size > MAX_SYSTEM_PROMPT_IMPORT_BYTES) throw new SystemPromptImportError("bytes");
      const bytes = await file.arrayBuffer();
      const source = decodeSystemPromptFile(new Uint8Array(bytes));
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const sourceHash = [...new Uint8Array(digest)]
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
      const result = importImageSystemPrompt(source, { filename: file.name, sourceHash });
      const preset = imageTaskPromptPresetFromSampler(result.preset);
      const current = settings.reverseConvertPromptPresets ?? [];
      const duplicateIndex = current.findIndex((item) => (
        item.source !== "builtin" && preset.sourceHash && item.sourceHash?.toLowerCase() === preset.sourceHash.toLowerCase()
      ));
      const presets = duplicateIndex >= 0
        // The source hash identifies the imported file, not later user edits.
        // Reimport selects the existing profile without overwriting its body.
        ? current
        : [preset, ...current];
      const selectedId = duplicateIndex >= 0 ? current[duplicateIndex].id : preset.id;
      await persistReverseConvertPresets(presets, selectedId);
      setReverseConvertPresetStatus([
        `${t("settings.promptPresetImported")}: ${presets.find(item => item.id === selectedId)?.name ?? preset.name}`,
        ...result.warnings,
      ].join(" "));
    } catch (reason) {
      setReverseConvertPresetStatus(
        `${t("settings.promptPresetImportFailed")}: ${systemPromptImportErrorText(reason, settings.language)}`,
      );
    } finally {
      if (reverseConvertPresetFileRef.current) reverseConvertPresetFileRef.current.value = "";
    }
  };
  const beginRenameReverseConvertPreset = () => {
    const selected = settings.reverseConvertPromptPresets.find(
      (item) => item.id === promptPresetSelectedId,
    );
    if (!selected) return;
    setRenamingReverseConvertPresetId(selected.id);
    setRenamingReverseConvertPresetName(selected.name);
  };
  const saveReverseConvertPresetName = async () => {
    const name = renamingReverseConvertPresetName.trim().slice(0, 160);
    if (!renamingReverseConvertPresetId || !name) return;
    const updatedAt = new Date().toISOString();
    await persistReverseConvertPresets(
      settings.reverseConvertPromptPresets.map((item) => item.id === renamingReverseConvertPresetId
        ? { ...item, name, updatedAt }
        : item),
      promptPresetSelectedId,
    );
    setRenamingReverseConvertPresetId("");
    setReverseConvertPresetStatus(t("settings.promptPresetRenamed"));
  };
  const deleteReverseConvertPreset = async () => {
    const selected = settings.reverseConvertPromptPresets.find(
      (item) => item.id === promptPresetSelectedId,
    );
    if (!selected || selected.source === "builtin" || !(await confirmAction(`${t("settings.deletePromptPreset")}: ${selected.name}?`))) return;
    const presets = settings.reverseConvertPromptPresets.filter((item) => item.id !== selected.id);
    const replacements = (["convert", "reverse"] as const).flatMap((task) => {
      const key = task === "convert" ? "convertSystemPromptPresetId" : "reverseSystemPromptPresetId";
      if ((settings[key] ?? settings.reverseConvertPromptPresetId) !== selected.id) return [];
      const fallback = createDefaultImageTaskPromptPreset(task);
      if (!presets.some(item => item.id === fallback.id)) presets.push(fallback);
      return [{ key, id: fallback.id } as const];
    });
    await window.naiDesktop.setSetting("reverseConvertPromptPresets", presets);
    for (const replacement of replacements) await window.naiDesktop.setSetting(replacement.key, replacement.id);
    await refreshSettings();
    setRenamingReverseConvertPresetId("");
    setReverseConvertPresetStatus(t("settings.promptPresetDeleted"));
  };
  const updateProxy = async (mode: AppSettings["proxyMode"], value: string) => {
    await window.naiDesktop.setSetting("proxyMode", mode);
    await window.naiDesktop.setSetting("proxyUrl", value);
    await refreshSettings();
  };
  const selectDir = async () => {
    try { await window.naiDesktop.selectOutputDir(); await refreshSettings(); }
    catch (error) { useAppStore.getState().setToast(error instanceof Error ? error.message : String(error)); }
  };
  const selectGalleryDir = async () => {
    try { await window.naiDesktop.selectOnlineGalleryDownloadDir(); await refreshSettings(); }
    catch (error) { useAppStore.getState().setToast(error instanceof Error ? error.message : String(error)); }
  };
  const clearAitagCache = async () => {
    setAitagCacheBusy(true);
    try {
      setAitagCacheStats(await window.naiDesktop.aitagClearCache());
    } finally {
      setAitagCacheBusy(false);
    }
  };
  const cacheSize = aitagCacheStats.bytes < 1024 * 1024
    ? `${(aitagCacheStats.bytes / 1024).toFixed(1)} KB`
    : `${(aitagCacheStats.bytes / (1024 * 1024)).toFixed(1)} MB`;

  function saveNewTemplate() {
    if (!newTplName.trim()) return;
    const tpl: PromptTemplate = {
      id: crypto.randomUUID(),
      name: newTplName.trim(),
      prefix: newTplPrefix.trim(),
      suffix: newTplSuffix.trim(),
      negativePrompt: newTplNeg.trim(),
    };
    const existing = settings?.promptTemplates ?? [];
    void update("promptTemplates", [...existing, tpl]);
    setNewTplName("");
    setNewTplPrefix("");
    setNewTplSuffix("");
    setNewTplNeg("");
  }

  function deleteTemplate(id: string) {
    const existing = settings?.promptTemplates ?? [];
    void update("promptTemplates", existing.filter((t) => t.id !== id));
  }

  const modelCheckSeqRef = useRef(0);
  const tagCheckSeqRef = useRef(0);

  async function detectModels(kind: "reverse" | "convert" | "translate") {
    const seq = ++modelCheckSeqRef.current;
    setModelCheckKind(kind);
    setModelCheckMessage(t("settings.detectModelsToast"));
    setDetectedModels([]);
    setDetectedKind(kind);
    try {
      const result = await window.naiDesktop.listAiModels(kind);
      if (seq !== modelCheckSeqRef.current) return;
      setModelCheckMessage(result.message);
      setDetectedModels(result.models.slice(0, 80));
    } catch (error) {
      if (seq !== modelCheckSeqRef.current) return;
      setModelCheckMessage(compactRemoteErrorText(error));
    } finally {
      if (seq === modelCheckSeqRef.current) setModelCheckKind("");
    }
  }

  async function detectTagServer() {
    const seq = ++tagCheckSeqRef.current;
    setTagTesting(true);
    setTagTestMessage(t("settings.detectTagToast"));
    setTagTestTags([]);
    try {
      const result = await window.naiDesktop.testTagServer(tagTestQuery);
      if (seq !== tagCheckSeqRef.current) return;
      setTagTestMessage(result.message);
      setTagTestTags(result.tags.slice(0, 12));
    } catch (error) {
      if (seq !== tagCheckSeqRef.current) return;
      setTagTestMessage(compactRemoteErrorText(error));
    } finally {
      if (seq === tagCheckSeqRef.current) setTagTesting(false);
    }
  }

  const settingsShellText = getSettingsShellText(settings.language);
  const settingsSectionText = getSettingsSectionText(settings.language);
  const nav: Array<[string, string, IconName]> = [
    ["api", settingsShellText.nav.api, "key"],
    ["storage", settingsShellText.nav.storage, "database"],
    ["backup", settingsShellText.nav.backup, "cloudSync"],
    ["ai-reverse", settingsShellText.nav["ai-reverse"], "smartToy"],
    ["convert-api", settingsShellText.nav["convert-api"], "translate"],
    ["templates", settingsShellText.nav.templates, "template"],
    ["prompt", settingsShellText.nav.prompt, "wand"],
    ["language", settingsShellText.nav.language, "globe"],
    ["sound", ft("提示音"), "volume"],
    ["appearance", settingsShellText.nav.appearance, "palette"],
    ["performance", settingsShellText.nav.performance, "speed"],
    ["mcp", ft("MCP 服务"), "plug"],
    ["about", settingsShellText.nav.about, "info"],
  ];
  const query=navQuery.trim();
  const searchCopy=settingsSearchText(settings.language);
  const navResults=nav.filter(([value,label])=>matchSettingsSection(value,label,query));
  const selectedReverseConvertPreset = selectedImageTaskPromptPreset(settings.reverseConvertPromptPresets, promptPresetSelectedId, promptPresetTask);
  const reverseConvertPresetManager = (
    <section className="reverse-convert-preset-manager">
      <header>
        <div>
          <strong>{promptImportText.title}</strong>
          <small>{promptImportText.hint}</small>
        </div>
        <span>{settings.reverseConvertPromptPresets.length}</span>
      </header>
      <Toggle checked={settings.reverseConvertDshEnabled} onChange={(enabled) => void update("reverseConvertDshEnabled", enabled)} label={promptImportText.enabled} description={promptImportText.disabledHint} />
      {settings.reverseConvertPromptPresets.length ? (
        <label className="field">
          <span>{t("settings.activePromptPreset")}</span>
          <SelectMenuCompat
            value={selectedReverseConvertPreset?.id ?? ""}
            onChange={(event) => void update(promptPresetSelectionKey, event.target.value)}
          >
            {settings.reverseConvertPromptPresets.map((preset) => (
              <option value={preset.id} key={preset.id}>{preset.name}</option>
            ))}
          </SelectMenuCompat>
        </label>
      ) : <div className="info-card"><span>{t("settings.noPromptPresets")}</span></div>}
      {renamingReverseConvertPresetId ? (
        <div className="reverse-convert-preset-rename">
          <input
            autoFocus
            value={renamingReverseConvertPresetName}
            aria-label={t("settings.promptPresetName")}
            onChange={(event) => setRenamingReverseConvertPresetName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void saveReverseConvertPresetName();
              if (event.key === "Escape") setRenamingReverseConvertPresetId("");
            }}
          />
          <Button variant="primary" onClick={() => void saveReverseConvertPresetName()}>
            <IconText icon="✓">{t("common.save")}</IconText>
          </Button>
        </div>
      ) : null}
      <div className="row-actions reverse-convert-preset-actions">
        <input
          ref={reverseConvertPresetFileRef}
          className="tavern-file-input"
          type="file"
          accept=".json,.md,.txt,application/json,text/markdown,text/plain"
          onChange={(event) => void importReverseConvertPreset(event.target.files?.[0])}
        />
        <Button onClick={() => reverseConvertPresetFileRef.current?.click()}>
          <IconText icon="⇩">{promptImportText.import}</IconText>
        </Button>
        <Button disabled={!selectedReverseConvertPreset} onClick={beginRenameReverseConvertPreset}>
          <IconText icon="✎">{t("settings.renamePromptPreset")}</IconText>
        </Button>
        <Button variant="danger" disabled={!selectedReverseConvertPreset || selectedReverseConvertPreset.source === "builtin"} onClick={() => void deleteReverseConvertPreset()}>
          <IconText icon="⌫">{t("settings.deletePromptPreset")}</IconText>
        </Button>
      </div>
      {reverseConvertPresetStatus ? <p className="settings-hint reverse-convert-preset-status" role="status">{reverseConvertPresetStatus}</p> : null}
    </section>
  );

  return (
    <SettingsFrame page={variant === "page"}>
      <div tabIndex={-1} className={clsx("modal settings-modal", variant === "page" && "settings-as-page")} role={variant === "page" ? "region" : undefined} aria-label={variant === "page" ? settingsShellText.title : undefined}>
        <header>
          {variant === "page" ? (
            <button type="button" className="settings-page-back" onClick={onClose}>
              <Icon name="chevronRight" className="settings-back-icon" />
              <span>{shellText(settings.language).settingsBack}</span>
            </button>
          ) : null}
          <h2>{settingsShellText.title}</h2>

          <button aria-label={t("common.close")} onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="settings-body">
          <nav className="settings-nav">
            <div className="settings-finder">
              <label>
                <Icon name="search"/>
                <input className="settings-nav-search" type="search" aria-label={searchCopy.label} placeholder={searchCopy.label} value={navQuery}
                  onChange={event=>setNavQuery(event.target.value)}
                  onKeyDown={event=>{
                    if(event.key==="Escape"&&navQuery){event.preventDefault();event.stopPropagation();setNavQuery("");}
                    if(event.key==="Enter"&&query&&navResults[0]){event.preventDefault();setSection(navResults[0][0]);}
                  }}/>
              </label>
              {query&&<div className="settings-finder-count" role="status">{navResults.length?navResults.length+" "+searchCopy.groups:searchCopy.empty}</div>}
              {query&&<button type="button" className="settings-finder-clear" onClick={()=>setNavQuery("")}>{searchCopy.reset}</button>}
            </div>
            {navResults.map(([value, label, icon]) => (
              <button className={clsx(section === value && "active")} key={value} aria-current={section === value ? "page" : undefined} onClick={() => setSection(value)}>
                <Icon name={icon} /><span>{label}</span>
              </button>
            ))}
          </nav>
          <section ref={sectionMotion} className="settings-content">
            {Boolean(settings?.credentialIssues?.length) && (
              <p className="error-banner" role="alert">{credentialIssueMessage(settings?.language, settings?.credentialIssues ?? [])}</p>
            )}
            {section === "api" && (
              <div className="settings-form">
                <NaiAccountManager variant="settings" />
                <CompatibleImageSettingsCard settings={settings} refresh={refreshSettings} />
                <OpenAIImageEditSettingsCard settings={settings} />
                <Button onClick={() => setShowTokenGuide(true)}><IconText icon="❔">{t("settings.tokenGuide")}</IconText></Button>
                <div className="proxy-card">
                  <ProxyPresetControl mode={settings.proxyMode} value={settings.proxyUrl} onChange={(mode, value) => void updateProxy(mode, value)} />
                  <p className="settings-hint" style={{ margin: "2px 0 8px" }}>
                    {t("settings.proxyHint")}
                  </p>
                  <div className="proxy-scope" style={{ opacity: settings.proxyMode !== "direct" ? 1 : 0.5 }}>
                    <span className="proxy-scope-title">{t("settings.proxyScopeTitle")}</span>
                    {([
                      ["proxyForNai", t("settings.proxyForNai")],
                      ["proxyForAi", t("settings.proxyForAi")],
                      ["proxyForMcp", t("settings.proxyForMcp")],
                      ["proxyForTranslate", t("settings.proxyForTranslate")],
                      ["proxyForUpdate", t("settings.proxyForUpdate")],
                    ] as [keyof AppSettings, string][]).map(([key, label]) => (
                      <label className="checkbox-line" key={key}>
                        <input
                          type="checkbox"
                          disabled={settings.proxyMode === "direct"}
                          checked={settings[key] as boolean}
                          onChange={(e) => void update(key, e.target.checked as never)}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {section === "storage" && (
              <div className="settings-form">
                <label className="field">
                  <span>{t("settings.outputDir")}</span>
                  <StorageDirectoryInput settingKey="outputDir" value={settings.outputDir ?? ""} />
                </label>
                <div className="row-actions">
                  <Button onClick={selectDir}>
                    <IconText icon={<Icon name="folder" />}>{t("settings.browse")}</IconText>
                  </Button>
                  <Button onClick={() => window.naiDesktop.openInExplorer(settings.outputDir)}>
                    <IconText icon="↗">{t("settings.openOutputDir")}</IconText>
                  </Button>
                </div>
                <label className="field">
                  <span>{t("settings.galleryDownloadDir")}</span>
                  <StorageDirectoryInput placeholder={t("settings.galleryDownloadDirFirstUse")} settingKey="onlineGalleryDownloadDir" value={settings.onlineGalleryDownloadDir ?? ""} />
                </label>
                <div className="row-actions">
                  <Button onClick={selectGalleryDir}>
                    <IconText icon={<Icon name="folder" />}>{t("settings.browse")}</IconText>
                  </Button>
                  <Button disabled={!settings.onlineGalleryDownloadDir?.trim()} onClick={() => window.naiDesktop.openInExplorer(settings.onlineGalleryDownloadDir)}>
                    <IconText icon="↗">{t("settings.openGalleryDownloadDir")}</IconText>
                  </Button>
                </div>
                <Toggle
                  checked={settings.keepImageMetadata ?? true}
                  onChange={(v) => void update("keepImageMetadata", v)}
                  label={t("settings.keepMetadata")}
                  description={t("settings.keepMetadataDesc")}
                />
                <Toggle
                  checked={settings.copyImageMetadata ?? false}
                  onChange={(v) => void update("copyImageMetadata", v)}
                  label={favoritesText(settings.language).copyMetadata}
                  description={favoritesText(settings.language).copyMetadataHint}
                />
                <label className="field">
                  <span>{t("settings.imageOutputFormat")}</span>
                  <SelectMenuCompat
                    aria-label={t("settings.imageOutputFormat")}
                    value={settings.imageOutputFormat === "webp" ? "webp" : "png"}
                    onChange={(event) => void update("imageOutputFormat", event.target.value === "webp" ? "webp" : "png")}
                  >
                    <option value="png">{t("settings.imageOutputFormat.png")}</option>
                    <option value="webp">{t("settings.imageOutputFormat.webp")}</option>
                  </SelectMenuCompat>
                  <small className="muted">{t("settings.imageOutputFormatDesc")}</small>
                </label>
                <div className="info-card">
                  <strong>{t("settings.aitagCacheTitle")}</strong>
                  <span>{t("settings.aitagCacheDesc")}</span>
                  <span>{f("settings.aitagCacheSize", { files: aitagCacheStats.files, size: cacheSize })}</span>
                  <label className="field">
                    <span>{t("settings.aitagCacheRetention")}</span>
                    <SelectMenuCompat value={aitagCacheRetentionDays} onChange={(event) => {
                      const days = Number(event.target.value);
                      setAitagCacheRetentionDays(days);
                      localStorage.setItem("langbai.aitag.cache-retention-days.v1", String(days));
                    }}>
                      {[1, 7, 30, 90, 180].map((days) => <option key={days} value={days}>{f("settings.aitagCacheDays", { days })}</option>)}
                      <option value={0}>{t("settings.aitagCacheNever")}</option>
                    </SelectMenuCompat>
                  </label>
                  <div className="row-actions">
                    <Button onClick={() => void clearAitagCache()} disabled={aitagCacheBusy}>
                      {t("settings.clearAitagCache")}
                    </Button>
                  </div>
                </div>
                <LogSettingsSection
                  logDir={settings.logDir ?? ""}
                  loggingEnabled={settings.loggingEnabled ?? true}
                  refreshSettings={refreshSettings}
                />
                <ResourceDatabaseSettings language={settings.language} />
                <TagPackSettings />
                <div className="row-actions">
                  <Button
                    onClick={() => {
                      onClose();
                      setShowOnboarding(true);
                    }}
                  >
                    <IconText icon="❔">{t("settings.onboarding")}</IconText>
                  </Button>
                </div>
                <label className="field">
                  <span>{t("settings.imageNameTemplate")}</span>
                  <input
                    value={settings.imageNameTemplate}
                    placeholder="{date}_{seq}_{model}"
                    onChange={(e) => void update("imageNameTemplate", e.target.value)}
                  />
                  <small className="settings-hint">
                    {f("settings.imageNameHint", { placeholders: "{date} {time} {seq} {seed} {model} {type} {ts}" })}
                  </small>
                </label>
                <DataPortabilitySettings language={settings.language} />
              </div>
            )}
            {section === "performance" && (
              <div className="settings-form">
                <div className="info-card">
                  <strong>{settingsSectionText.performance.strategyTitle}</strong>
                  <span>{settingsSectionText.performance.strategyDesc}</span>
                </div>
                <div className="toggle-list">
                  <Toggle
                    checked={settings.superDrop}
                    onChange={(v) => void update("superDrop", v)}
                    label={settingsSectionText.performance.superDropLabel}
                    description={settingsSectionText.performance.superDropDesc}
                  />
                  <Toggle
                    checked={settings.streamPreviewEnabled ?? true}
                    onChange={(v) => void update("streamPreviewEnabled", v)}
                    label={settingsSectionText.performance.streamPreviewLabel}
                    description={settingsSectionText.performance.streamPreviewDesc}
                  />
                </div>
                <div className="info-card">
                  <strong>{settingsSectionText.performance.persistSectionTitle}</strong>
                  <span>{settingsSectionText.performance.persistSectionDesc}</span>
                </div>
                <div className="toggle-list">
                  <Toggle
                    checked={settings.persistGenerateParams ?? true}
                    onChange={(v) => void update("persistGenerateParams", v)}
                    label={settingsSectionText.performance.persistGenerateLabel}
                    description={settingsSectionText.performance.persistGenerateDesc}
                  />
                  <Toggle
                    checked={settings.persistI2IParams ?? true}
                    onChange={(v) => void update("persistI2IParams", v)}
                    label={settingsSectionText.performance.persistI2ILabel}
                    description={settingsSectionText.performance.persistI2IDesc}
                  />
                  <Toggle
                    checked={settings.persistInpaintParams ?? true}
                    onChange={(v) => void update("persistInpaintParams", v)}
                    label={settingsSectionText.performance.persistInpaintLabel}
                    description={settingsSectionText.performance.persistInpaintDesc}
                  />
                  <Toggle
                    checked={settings.persistUpscaleParams ?? true}
                    onChange={(v) => void update("persistUpscaleParams", v)}
                    label={settingsSectionText.performance.persistUpscaleLabel}
                    description={settingsSectionText.performance.persistUpscaleDesc}
                  />
                  <Toggle
                    checked={settings.persistDirectorParams ?? true}
                    onChange={(v) => void update("persistDirectorParams", v)}
                    label={settingsSectionText.performance.persistDirectorLabel}
                    description={settingsSectionText.performance.persistDirectorDesc}
                  />
                </div>
              </div>
            )}
            {section === "about" && (
              <div className="settings-form about-settings">
                <div className="about-hero-card">
                  <img src={appIconUrl} alt="" />
                  <div>
                    <strong>{APP_NAME}</strong>
                    <span>{f("settings.aboutVersion", { version: APP_VERSION })}</span>
                  </div>
                  {onOpenReleaseNotes && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="about-release-notes-btn"
                      onClick={onOpenReleaseNotes}
                    >
                      <IconText icon="sparkles">{releaseNotesLabels(language).viewButton}</IconText>
                    </Button>
                  )}
                </div>
                <label className="field">
                  <span>{t("settings.updateSource")}</span>
                  <SelectMenuCompat
                    aria-label={t("settings.updateSource")}
                    value={settings.updateSource === "cnb" ? "cnb" : "github"}
                    onChange={(e) => {
                      const next = e.target.value === "cnb" ? "cnb" : "github";
                      void update("updateSource", next).then(() => void useAppStore.getState().checkUpdate());
                    }}
                  >
                    <option value="github">{t("settings.updateSourceGithub")}</option>
                    <option value="cnb">{t("settings.updateSourceCnb")}</option>
                  </SelectMenuCompat>
                </label>
                <div className="about-block">
                  <div>
                    <strong>{t("settings.aboutProjectTitle")}</strong>
                    <span>{t("settings.aboutProjectDesc")}</span>
                  </div>
                  <button
                    type="button"
                    className="about-link"
                    onClick={() => window.naiDesktop.openExternal(projectGithubUrl)}
                  >
                    {projectGithubUrl}
                  </button>
                  <button
                    type="button"
                    className="about-link"
                    onClick={() => window.naiDesktop.openExternal(projectCnbUrl)}
                  >
                    {t("settings.aboutChinaMirror")} · {projectCnbUrl}
                  </button>
                </div>
                <div className="about-block">
                  <div>
                    <strong>{t("settings.aboutAuthorTitle")}</strong>
                    <span>{t("settings.aboutAuthorDesc")}</span>
                  </div>
                  <div className="about-copyline">
                    <span>{t("settings.aboutAuthorQq")}</span>
                    <strong>2786886095</strong>
                  </div>
                  <div className="about-copyline">
                    <span>{t("settings.aboutNovelAiGroup")}</span>
                    <strong>921985070</strong>
                  </div>
                </div>
                <div className="about-block">
                  <div>
                    <strong>{t("settings.aboutSupportTitle")}</strong>
                    <span>{t("settings.aboutSupportMessage")}</span>
                  </div>
                  <div className="reward-grid">
                    <figure>
                      <img src={rewardWechatUrl} alt={t("settings.aboutWechatReward")} />
                      <figcaption>{t("settings.aboutWechatReward")}</figcaption>
                    </figure>
                    <figure>
                      <img src={rewardAlipayUrl} alt={t("settings.aboutAlipayReward")} />
                      <figcaption>{t("settings.aboutAlipayReward")}</figcaption>
                    </figure>
                  </div>
                </div>
              </div>
            )}
            {section === "sound" && <div className="settings-form"><CompletionSoundSettings /></div>}
            {section === "mcp" && <McpServerSettings settings={settings} update={update} />}
            {section === "appearance" && (
              <div className="settings-form">
                {window.naiDesktop?.platform === "win32" && <DesktopLayoutSelector language={settings.language} />}
                <label className="field">
                  <span>{settingsSectionText.appearance.theme}</span>
                  <SelectMenuCompat value={settings.theme} onChange={(e) => void update("theme", e.target.value as AppSettings["theme"])}>
                    <option value="light">{settingsSectionText.appearance.themeLight}</option>
                    <option value="dark">{settingsSectionText.appearance.themeDark}</option>
                    <option value="system">{settingsSectionText.appearance.themeSystem}</option>
                  </SelectMenuCompat>
                </label>
                <TypographySettings />
                {window.naiDesktop?.platform === "win32" && (
                  <label className="field">
                    <span>{windowTrayText(settings.language).label}</span>
                    <SelectMenuCompat
                      value={settings.closeToTray == null ? "ask" : settings.closeToTray ? "tray" : "quit"}
                      onChange={(e) => void update("closeToTray", e.target.value === "ask" ? null : e.target.value === "tray")}
                    >
                      <option value="ask">{windowTrayText(settings.language).ask}</option>
                      <option value="tray">{windowTrayText(settings.language).hide}</option>
                      <option value="quit">{windowTrayText(settings.language).quit}</option>
                    </SelectMenuCompat>
                    <small>{windowTrayText(settings.language).description}</small>
                  </label>
                )}
                <Toggle
                  checked={settings.reduceMotion}
                  onChange={(value) => void update("reduceMotion", value)}
                  label={settingsSectionText.appearance.reduceMotion}
                  description={settingsSectionText.appearance.reduceMotionHint}
                />
                <div className="field">
                  <span>{settingsSectionText.appearance.workspaceLayout}</span>
                  <div className="row-actions">
                    <Button onClick={() => useAppStore.getState().resetWsWidths()}>
                      <IconText icon="⟲">{settingsSectionText.appearance.resetWorkspace}</IconText>
                    </Button>
                  </div>
                  <p className="field-hint">{settingsSectionText.appearance.workspaceHint}</p>
                </div>
              </div>
            )}
            {section === "language" && (
              <div className="settings-form">
                <label className="field">
                  <span>{settingsSectionText.language.language}</span>
                  <SelectMenuCompat value={settings.language} onChange={(e) => void update("language", e.target.value as AppSettings["language"])}>
                    {SUPPORTED_APP_LANGUAGES.map((language) => (
                      <option value={language.code} key={language.code}>
                        {language.menuLabel}
                      </option>
                    ))}
                  </SelectMenuCompat>
                  <small className="settings-hint">{settingsSectionText.language.hint}</small>
                </label>
              </div>
            )}
            {section === "backup" && (
              <BackupRestoreSettings settings={settings} update={update} />
            )}
            {section === "ai-reverse" && (
              <div className="settings-form">
                <p className="settings-hint">{t("settings.aiReverseHint")}</p>
                {reverseConvertPresetManager}
                <label className="field">
                  <span>{t("settings.apiUrl")}</span>
                  <input
                    value={settings.visionApiUrl}
                    placeholder="https://api.openai.com/v1"
                    onChange={(e) => void update("visionApiUrl", e.target.value)}
                  />
                </label>
                <SecretInput
                  label="API Key"
                  value={settings.visionApiKey}
                  placeholder="sk-..."
                  onChange={(e) => void update("visionApiKey", e.target.value)}
                  showLabel={t("settings.showKey")}
                  hideLabel={t("settings.hideKey")}
                />
                <label className="field">
                  <span>{t("settings.modelName")}</span>
                  <input
                    value={settings.visionApiModel}
                    placeholder="gpt-4o"
                    onChange={(e) => void update("visionApiModel", e.target.value)}
                  />
                </label>
                <Button onClick={() => void detectModels("reverse")} disabled={modelCheckKind === "reverse"}>
                  <IconText icon="◎">{modelCheckKind === "reverse" ? t("settings.detecting") : t("settings.detectReverseModels")}</IconText>
                </Button>
                {detectedKind === "reverse" && detectedModels.length > 0 && (
                  <label className="field">
                    <span>{f("settings.detectedModelLabel", { count: detectedModels.length })}</span>
                    <SelectMenuCompat
                      value={detectedModels.includes(settings.visionApiModel) ? settings.visionApiModel : ""}
                      onChange={(e) => e.target.value && void update("visionApiModel", e.target.value)}
                    >
                      <option value="">{t("settings.chooseDetected")}</option>
                      {detectedModels.map((m) => (
                        <option value={m} key={m}>{m}</option>
                      ))}
                    </SelectMenuCompat>
                  </label>
                )}
                <div className="info-card">
                  <strong>{t("settings.reverseTemplate")}</strong>
                  <span>{t("settings.templateMoved")}</span>
                </div>
              </div>
            )}
            {section === "convert-api" && (
              <div className="settings-form">
                <p className="settings-hint">{t("settings.convertHint")}</p>
                {reverseConvertPresetManager}
                <label className="field">
                  <span>{t("settings.apiUrl")}</span>
                  <input
                    value={settings.convertApiUrl}
                    placeholder="https://api.openai.com/v1"
                    onChange={(e) => void update("convertApiUrl", e.target.value)}
                  />
                </label>
                <SecretInput
                  label="API Key"
                  value={settings.convertApiKey}
                  placeholder="sk-..."
                  onChange={(e) => void update("convertApiKey", e.target.value)}
                  showLabel={t("settings.showKey")}
                  hideLabel={t("settings.hideKey")}
                />
                <label className="field">
                  <span>{t("settings.modelName")}</span>
                  <input
                    value={settings.convertApiModel}
                    placeholder="gpt-4o-mini"
                    onChange={(e) => void update("convertApiModel", e.target.value)}
                  />
                </label>
                <Button onClick={() => void detectModels("convert")} disabled={modelCheckKind === "convert"}>
                  <IconText icon="◎">{modelCheckKind === "convert" ? t("settings.detecting") : t("settings.detectConvertModels")}</IconText>
                </Button>
                {detectedKind === "convert" && detectedModels.length > 0 && (
                  <label className="field">
                    <span>{f("settings.detectedModelLabel", { count: detectedModels.length })}</span>
                    <SelectMenuCompat
                      value={detectedModels.includes(settings.convertApiModel) ? settings.convertApiModel : ""}
                      onChange={(e) => e.target.value && void update("convertApiModel", e.target.value)}
                    >
                      <option value="">{t("settings.chooseDetected")}</option>
                      {detectedModels.map((m) => (
                        <option value={m} key={m}>{m}</option>
                      ))}
                    </SelectMenuCompat>
                  </label>
                )}
                <div className="info-card">
                  <strong>{t("settings.convertTemplate")}</strong>
                  <span>{t("settings.templateMoved")}</span>
                </div>
              </div>
            )}
            {modelCheckMessage && ((section === "ai-reverse" && detectedKind === "reverse") || (section === "convert-api" && detectedKind === "convert")) && (
              <div className="status-box ok model-check-result">
                <strong>{modelCheckMessage}</strong>
                {detectedModels.length > 0 && <small>{detectedModels.join(", ")}</small>}
              </div>
            )}
            {section === "templates" && (
              <div className="settings-form">
                <TemplateLibraryPanel settings={settings} onSettingsChanged={refreshSettings}/>
                <details className="template-library-legacy"><summary>{templateLibraryCopy(settings.language)[31]}</summary>
                <VersionedModeTemplateEditor
                  title={t("settings.reverseTemplateTitle")}
                  values={{
                    "v4.5": settings.reversePromptTemplatesV45,
                    v5: settings.reversePromptTemplates,
                  }}
                  defaults={{
                    "v4.5": V45_SCOPED_REVERSE_SYSTEM_PROMPTS,
                    v5: SCOPED_REVERSE_SYSTEM_PROMPTS,
                  }}
                  v2Values={settings.reversePromptTemplatesV2}
                  v2Defaults={Object.fromEntries((["tags","natural","mixed"] as const).map(mode=>[mode,selectPromptSkillTemplate({edition:"2.0.0",targetModel:"v5",task:"reverse",mode,legacyTemplate:""})])) as unknown as ModePromptTemplates}
                  onChange={(version, next, edition) => void update(
                    edition === "2.0.0" ? "reversePromptTemplatesV2" : version === "v4.5" ? "reversePromptTemplatesV45" : "reversePromptTemplates",
                    next,
                  )}
                />
                <VersionedModeTemplateEditor
                  title={t("settings.convertTemplateTitle")}
                  values={{
                    "v4.5": settings.convertPromptTemplatesV45,
                    v5: settings.convertPromptTemplates,
                  }}
                  defaults={{
                    "v4.5": V45_CONVERT_SYSTEM_PROMPTS,
                    v5: CONVERT_SYSTEM_PROMPTS,
                  }}
                  v2Values={settings.convertPromptTemplatesV2}
                  v2Defaults={Object.fromEntries((["tags","natural","mixed"] as const).map(mode=>[mode,selectPromptSkillTemplate({edition:"2.0.0",targetModel:"v5",task:"convert",mode,legacyTemplate:""})])) as unknown as ModePromptTemplates}
                  onChange={(version, next, edition) => void update(
                    edition === "2.0.0" ? "convertPromptTemplatesV2" : version === "v4.5" ? "convertPromptTemplatesV45" : "convertPromptTemplates",
                    next,
                  )}
                />
                <PromptSkillControls allowV3={false} model={settings.promptAssistantTemplateVersion??settings.convertPromptTemplateVersion} edition={skillVersionForModel(settings.promptAssistantSkillVersion,settings.promptAssistantTemplateVersion??settings.convertPromptTemplateVersion)} language={settings.language} onChange={(model,edition)=>{void update("promptAssistantTemplateVersion",model);void update("promptAssistantSkillVersion",edition);}}/>
                <SingleTemplateEditor
                  title={promptEditorText(settings.language).optimize}
                  value={(settings.promptAssistantSkillVersion === "2.0.0" ? settings.promptOptimizeTemplateV2 : settings.promptOptimizeTemplate) ?? ""}
                  defaultValue={settings.promptAssistantSkillVersion === "2.0.0" ? PROMPT_OPTIMIZE_TEMPLATE_V2 : PROMPT_OPTIMIZE_TEMPLATE}
                  onChange={(next) => void update(settings.promptAssistantSkillVersion === "2.0.0" ? "promptOptimizeTemplateV2" : "promptOptimizeTemplate", next)}
                />
                <SingleTemplateEditor
                  title={promptEditorText(settings.language).custom}
                  value={(settings.promptAssistantSkillVersion === "2.0.0" ? settings.promptAssistantTemplateV2 : settings.promptAssistantTemplate) ?? ""}
                  defaultValue={settings.promptAssistantSkillVersion === "2.0.0" ? PROMPT_CUSTOM_TEMPLATE_V2 : PROMPT_CUSTOM_TEMPLATE}
                  onChange={(next) => void update(settings.promptAssistantSkillVersion === "2.0.0" ? "promptAssistantTemplateV2" : "promptAssistantTemplate", next)}
                />
                </details>
              </div>
            )}
            {section === "prompt" && (
              <div className="settings-form">
                <div className="toggle-list">
                  <Toggle checked={settings.autoComplete} onChange={(v) => void update("autoComplete", v)} label={t("settings.autoComplete")} description={t("settings.autoCompleteDesc")} />
                  <Toggle checked={settings.tagServerEnabled} onChange={(v) => void update("tagServerEnabled", v)} label={t("settings.tagServerEnabled")} description={t("settings.tagServerEnabledDesc")} />
                </div>
                <div className="tag-server-card">
                  <label className="field">
                    <span>{t("settings.tagServerType")}</span>
                    <SelectMenuCompat value={settings.tagServerType} onChange={(e) => void update("tagServerType", e.target.value as AppSettings["tagServerType"])}>
                      <option value="rest">{t("settings.transportRest")}</option>
                      <option value="http">{t("settings.transportHttp")}</option>
                      <option value="sse">{t("settings.transportSse")}</option>
                      <option value="stdio">{t("settings.transportStdio")}</option>
                    </SelectMenuCompat>
                  </label>
                  {settings.tagServerType === "stdio" ? (
                    <>
                      <label className="field">
                        <span>{t("settings.command")}</span>
                        <input
                          value={settings.tagServerCommand}
                          placeholder={t("settings.commandPlaceholder")}
                          onChange={(e) => void update("tagServerCommand", e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>{t("settings.args")}</span>
                        <input
                          value={settings.tagServerArgs}
                          placeholder={t("settings.argsPlaceholder")}
                          onChange={(e) => void update("tagServerArgs", e.target.value)}
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <label className="field">
                        <span>{settings.tagServerType === "rest" ? t("settings.serviceUrl") : t("settings.mcpUrl")}</span>
                        <input
                          value={settings.tagServerUrl}
                          placeholder={settings.tagServerType === "rest" ? t("settings.serviceUrlPlaceholder") : t("settings.mcpUrlPlaceholder")}
                          onChange={(e) => void update("tagServerUrl", e.target.value)}
                        />
                      </label>
                      <SecretInput
                        label={t("settings.serviceKey")}
                        value={settings.tagServerApiKey}
                        placeholder={t("settings.serviceKeyPlaceholder")}
                        onChange={(e) => void update("tagServerApiKey", e.target.value)}
                        showLabel={t("settings.showKey")}
                        hideLabel={t("settings.hideKey")}
                      />
                    </>
                  )}
                  {settings.tagServerType !== "rest" && <McpToolSettings settings={settings} onChange={(key,value)=>void update(key,value)}/>}
                  <div className="history-group-create">
                    <input value={tagTestQuery} onChange={(e) => setTagTestQuery(e.target.value)} placeholder={t("settings.testSearchPlaceholder")} />
                    <button type="button" onClick={() => void detectTagServer()} disabled={tagTesting}>
                      {tagTesting ? t("settings.testing") : t("settings.test")}
                    </button>
                  </div>
                  {tagTestMessage && (
                    <div className={clsx("status-box", tagTestTags.length > 0 ? "ok" : "bad")}>
                      <strong>{tagTestMessage}</strong>
                      {tagTestTags.length > 0 && <small>{tagTestTags.map((tag) => tag.tag).join(", ")}</small>}
                    </div>
                  )}
                  <div className="toggle-list" style={{ marginTop: 4 }}>
                    <Toggle checked={settings.mcpForCapsule} onChange={(v) => void update("mcpForCapsule", v)} label={t("settings.mcpForCapsule")} description={t("settings.mcpForCapsuleDesc")} />
                    <Toggle checked={settings.mcpForReverse} onChange={(v) => void update("mcpForReverse", v)} label={t("settings.mcpForReverse")} description={t("settings.mcpForReverseDesc")} />
                    <Toggle checked={settings.mcpForConvert} onChange={(v) => void update("mcpForConvert", v)} label={t("settings.mcpForConvert")} description={t("settings.mcpForConvertDesc")} />
                  </div>
                </div>
                <div className="tag-server-card">
                  <p className="settings-hint" style={{ margin: 0 }}>{t("settings.translateHint")}</p>
                  <Toggle checked={settings.translateRealtime===true} onChange={value=>void update("translateRealtime",value)} label={translationEditorText(settings.language).live} description={translationEditorText(settings.language).liveHint}/>
                  <SelectMenu value={normalizeTranslationPreference(settings.translateTargetLanguage)} options={[{value:'system',label:translationText(settings.language).system},...TRANSLATION_LANGUAGES]} label={translationText(settings.language).target} ariaLabel={translationText(settings.language).target} onChange={value=>void update('translateTargetLanguage',value)}/>

                  <label className="field">
                    <span>{t("settings.translateEngine")}</span>
                    <SelectMenuCompat value={settings.translateProvider} onChange={(e) => void update("translateProvider", e.target.value as AppSettings["translateProvider"])}>
                      <option value="google">{t("settings.googleTranslate")}</option>
                      <option value="baidu">{t("settings.baiduTranslate")}</option>
                      <option value="ai">{t("settings.aiTranslate")}</option>
                    </SelectMenuCompat>
                  </label>
                  {settings.translateProvider === "baidu" && (
                    <>
                      <label className="field">
                        <span>{t("settings.baiduAppId")}</span>
                        <input
                          value={settings.baiduAppId}
                          placeholder={t("settings.baiduAppIdPlaceholder")}
                          onChange={(e) => void update("baiduAppId", e.target.value)}
                        />
                      </label>
                      <SecretInput
                        label={t("settings.baiduSecret")}
                        value={settings.baiduSecret}
                        placeholder={t("settings.baiduSecretPlaceholder")}
                        onChange={(e) => void update("baiduSecret", e.target.value)}
                        showLabel={t("settings.showKey")}
                        hideLabel={t("settings.hideKey")}
                      />
                    </>
                  )}
                  {settings.translateProvider === "ai" && (
                    <>
                      <label className="field">
                        <span>{t("settings.apiUrl")}</span>
                        <input
                          value={settings.translateAiApiUrl}
                          placeholder="https://api.openai.com/v1"
                          onChange={(e) => void update("translateAiApiUrl", e.target.value)}
                        />
                      </label>
                      <SecretInput
                        label="API Key"
                        value={settings.translateAiApiKey}
                        placeholder="sk-..."
                        onChange={(e) => void update("translateAiApiKey", e.target.value)}
                        showLabel={t("settings.showKey")}
                        hideLabel={t("settings.hideKey")}
                      />
                      <label className="field">
                        <span>{t("settings.modelName")}</span>
                        <input
                          value={settings.translateAiModel}
                          placeholder="gpt-4o-mini"
                          onChange={(e) => void update("translateAiModel", e.target.value)}
                        />
                      </label>
                      <Button onClick={() => void detectModels("translate")} disabled={modelCheckKind === "translate"}>
                        <IconText icon="◎">{modelCheckKind === "translate" ? t("settings.detecting") : t("settings.detectTranslateModels")}</IconText>
                      </Button>
                      {detectedKind === "translate" && detectedModels.length > 0 && (
                        <label className="field">
                          <span>{f("settings.detectedModelLabel", { count: detectedModels.length })}</span>
                          <SelectMenuCompat
                            value={detectedModels.includes(settings.translateAiModel) ? settings.translateAiModel : ""}
                            onChange={(e) => e.target.value && void update("translateAiModel", e.target.value)}
                          >
                            <option value="">{t("settings.chooseDetected")}</option>
                            {detectedModels.map((model) => <option value={model} key={model}>{model}</option>)}
                          </SelectMenuCompat>
                        </label>
                      )}
                      {detectedKind === "translate" && modelCheckMessage && (
                        <div className={clsx("status-box", detectedModels.length > 0 ? "ok" : "bad")}>
                          <strong>{modelCheckMessage}</strong>
                          {detectedModels.length > 0 && <small>{detectedModels.join(", ")}</small>}
                        </div>
                      )}
                    </>
                  )}
                </div>
                <p className="settings-hint">{t("settings.promptTemplateHint")}</p>
                {(settings.promptTemplates ?? []).length === 0 && (
                  <p style={{ fontSize: "calc(12px * var(--ui-text-scale, 1))", color: "var(--text-muted)" }}>{t("settings.noTemplates")}</p>
                )}
                {(settings.promptTemplates ?? []).map((tpl) => (
                  <div className="tpl-item" key={tpl.id}>
                    <div className="tpl-item-head">
                      <strong>{tpl.name}</strong>
                      <Button variant="ghost" onClick={() => deleteTemplate(tpl.id)}>
                        <IconText icon="✕">{t("settings.delete")}</IconText>
                      </Button>
                    </div>
                    {tpl.prefix && <small>{f("settings.prefix", { value: tpl.prefix })}</small>}
                    {tpl.suffix && <small>{f("settings.suffix", { value: tpl.suffix })}</small>}
                    {tpl.negativePrompt && <small>{f("settings.negative", { value: tpl.negativePrompt })}</small>}
                  </div>
                ))}
                <div className="tpl-new">
                  <strong style={{ fontSize: "calc(12px * var(--ui-text-scale, 1))" }}>{t("settings.newTemplate")}</strong>
                  <label className="field">
                    <span>{t("settings.templateName")}</span>
                    <input value={newTplName} placeholder={t("settings.templateNamePlaceholder")} onChange={(e) => setNewTplName(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>{t("settings.prefixLabel")}</span>
                    <input value={newTplPrefix} placeholder="masterpiece, best quality, " onChange={(e) => setNewTplPrefix(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>{t("settings.suffixLabel")}</span>
                    <input value={newTplSuffix} placeholder="4k, ultra detail" onChange={(e) => setNewTplSuffix(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>{t("settings.negativePromptOptional")}</span>
                    <input value={newTplNeg} placeholder="lowres, bad anatomy, ..." onChange={(e) => setNewTplNeg(e.target.value)} />
                  </label>
                  <Button variant="primary" onClick={saveNewTemplate} disabled={!newTplName.trim()}>
                    <IconText icon="+">{t("settings.addTemplate")}</IconText>
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>
        <footer>
          <Button variant="primary" onClick={onClose}>
            <IconText icon="✓">{variant === "page" ? shellText(settings.language).settingsBack : t("settings.close")}</IconText>
          </Button>
        </footer>
      </div>
      {showTokenGuide && <TokenGuideModal onClose={() => setShowTokenGuide(false)} />}
    </SettingsFrame>
  );
}

/** Settings opens as a page inside the shell; the modal frame is kept for any
 *  remaining modal callers. */
function SettingsFrame({ page, children }: { page: boolean; children: React.ReactNode }) {
  if (page) return <div className="settings-page">{children}</div>;
  return <AppPortal><div className="modal-backdrop settings-modal-backdrop">{children}</div></AppPortal>;
}

// ── Onboarding wizard ─────────────────────────────────────────────────────────
function OnboardingWizard() {
  const [step, setStep] = useState(0);
  const [token, setToken] = useState("");
  const [tokenStatus, setTokenStatus] = useState<TokenStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [showTokenGuide, setShowTokenGuide] = useState(false);
  const [onboardingProxyMode, setOnboardingProxyMode] = useState<AppSettings["proxyMode"]>("auto");
  const [onboardingProxyUrl, setOnboardingProxyUrl] = useState("");
  const settings = useAppStore((state) => state.settings);
  const load = useAppStore((state) => state.load);
  const setShowOnboarding = useAppStore((state) => state.setShowOnboarding);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const refreshAccount = useAppStore((state) => state.refreshAccount);
  const account = useAppStore((state) => state.account);
  const language = settings?.language;
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  const cards = [
    { badge: t("onboarding.card0.badge"), title: t("onboarding.card0.title"), desc: t("onboarding.card0.desc") },
    { badge: t("onboarding.card1.badge"), title: t("onboarding.card1.title"), desc: t("onboarding.card1.desc") },
    { badge: t("onboarding.card2.badge"), title: t("onboarding.card2.title"), desc: t("onboarding.card2.desc") },
    { badge: t("onboarding.card3.badge"), title: t("onboarding.card3.title"), desc: t("onboarding.card3.desc") },
    { badge: t("onboarding.card4.badge"), title: t("onboarding.card4.title"), desc: t("onboarding.card4.desc") },
    { badge: t("onboarding.card5.badge"), title: t("onboarding.card5.title"), desc: t("onboarding.card5.desc") },
    { badge: t("onboarding.card6.badge"), title: t("onboarding.card6.title"), desc: t("onboarding.card6.desc") },
    { badge: t("onboarding.card7.badge"), title: t("onboarding.card7.title"), desc: t("onboarding.card7.desc") },
  ];
  useEffect(() => {
    if (settings) {
      setOnboardingProxyMode(settings.proxyMode);
      setOnboardingProxyUrl(settings.proxyUrl);
    }
  }, [settings?.proxyMode, settings?.proxyUrl]);
  const finish = async () => {
    await window.naiDesktop.completeSetup();
    await load();
    setShowOnboarding(false);
  };
  const verify = async () => {
    setChecking(true);
    const result = await window.naiDesktop.verifyToken(token);
    setTokenStatus(result);
    setChecking(false);
    await refreshAccount();
  };

  return (
    <AppPortal>
      <div className="modal-backdrop onboarding-backdrop">
      <div className="onboarding">
        <div className="onboarding-top">
          <div className="onboarding-progress" role="progressbar" aria-label={cards[step].title} aria-valuemin={1} aria-valuemax={cards.length} aria-valuenow={step+1}>
            <strong>{step+1} / {cards.length}</strong><span>{cards[step].title}</span>
            <div className="dots" aria-hidden="true">{cards.map((_, index) => <i key={index} className={clsx(index <= step && "active")} />)}</div>
          </div>
          <button onClick={finish}>{t("onboarding.skip")}</button>
        </div>
        <div className="onboarding-body">
          <aside className="onboarding-card">
            <div className="card-head">
              <strong>{APP_NAME}</strong>
              <span>{f("onboarding.step", { current: step + 1, total: cards.length })}</span>
            </div>
            <div className="onboarding-hero-asset">
              <img src={onboardingHeroUrl} alt="" />
            </div>
            <div className="card-foot">ⓘ {cards[step].badge}</div>
          </aside>
          <section className="onboarding-content">
            <h2>{cards[step].title}</h2>
            <p>{cards[step].desc}</p>
            {step === 0 && (
              <div className="settings-form">
                <div className="intro-grid">
                  <div><strong>{t("onboarding.text2imgTitle")}</strong><span>{t("onboarding.text2imgDesc")}</span></div>
                  <div><strong>{t("onboarding.redrawTitle")}</strong><span>{t("onboarding.redrawDesc")}</span></div>
                  <div><strong>{t("onboarding.directorTitle")}</strong><span>{t("onboarding.directorDesc")}</span></div>
                  <div><strong>{t("onboarding.tagsTitle")}</strong><span>{t("onboarding.tagsDesc")}</span></div>
                </div>
                <div className="row-actions">
                  <Button onClick={() => window.naiDesktop.openExternal("https://github.com/2786886095/novelai-image-desktop")}>
                    <IconText icon="↗">{t("onboarding.github")}</IconText>
                  </Button>
                </div>
                <label className="field wide">
                  <span>{t("onboarding.language")}</span>
                  <SelectMenuCompat defaultValue={settings?.language ?? "zh-CN"} onChange={(e) => window.naiDesktop.setSetting("language", e.target.value as AppSettings["language"])}>
                    {SUPPORTED_APP_LANGUAGES.map((language) => (
                      <option value={language.code} key={language.code}>
                        {language.menuLabel}
                      </option>
                    ))}
                  </SelectMenuCompat>
                </label>
              </div>
            )}
            {step === 1 && (
              <div className="onboarding-proxy">
                <div className="onboarding-network-warning">
                  {t("onboarding.networkWarning")}
                </div>
                <ProxyPresetControl
                  mode={onboardingProxyMode}
                  value={onboardingProxyUrl}
                  onChange={(mode, value) => {
                    setOnboardingProxyMode(mode);
                    setOnboardingProxyUrl(value);
                    void (async () => {
                      await window.naiDesktop.setSetting("proxyMode", mode);
                      await window.naiDesktop.setSetting("proxyUrl", value);
                    })();
                  }}
                />
              </div>
            )}
            {step === 2 && (
              <div className="settings-form">
                {account.hasToken && !tokenStatus && (
                  <div className="status-box ok">{t("onboarding.tokenConfigured")}</div>
                )}
                <SecretInput
                  className="wide"
                  label={t("settings.apiTokenLabel")}
                  value={token}
                  placeholder={account.hasToken ? t("onboarding.tokenKeep") : t("settings.apiTokenPlaceholder")}
                  onChange={(e) => setToken(e.target.value)}
                  showLabel={t("settings.showKey")}
                  hideLabel={t("settings.hideKey")}
                />
                <div className="row-actions">
                  <Button variant="primary" onClick={verify} disabled={checking}>
                    {checking ? <IconText icon="…">{t("settings.verifying")}</IconText> : <IconText icon="✓">{t("onboarding.verifySave")}</IconText>}
                  </Button>
                  <Button onClick={() => setShowTokenGuide(true)}>
                    <IconText icon="❔">{t("settings.tokenGuide")}</IconText>
                  </Button>
                </div>
                {tokenStatus && <div className={clsx("status-box", tokenStatus.valid ? "ok" : "bad")}>{tokenStatus.message}</div>}
              </div>
            )}
            {step === 3 && (
              <div className="settings-form">
                <p className="settings-hint" style={{ margin: 0 }}>{t("onboarding.optionalHint")}</p>
                <SecretInput
                  className="wide"
                  label={t("onboarding.visionKeyLabel")}
                  defaultValue={settings?.visionApiKey ?? ""}
                  placeholder={t("onboarding.visionKeyPlaceholder")}
                  onChange={(e) => void window.naiDesktop.setSetting("visionApiKey", e.target.value)}
                  showLabel={t("settings.showKey")}
                  hideLabel={t("settings.hideKey")}
                />
                <SecretInput
                  className="wide"
                  label={t("onboarding.convertKeyLabel")}
                  defaultValue={settings?.convertApiKey ?? ""}
                  placeholder={t("onboarding.convertKeyPlaceholder")}
                  onChange={(e) => void window.naiDesktop.setSetting("convertApiKey", e.target.value)}
                  showLabel={t("settings.showKey")}
                  hideLabel={t("settings.hideKey")}
                />
                <label className="field wide">
                  <span>{t("settings.translateEngine")}</span>
                  <SelectMenuCompat
                    defaultValue={settings?.translateProvider ?? "google"}
                    onChange={(e) => void window.naiDesktop.setSetting("translateProvider", e.target.value as AppSettings["translateProvider"])}
                  >
                    <option value="google">{t("settings.googleTranslate")}</option>
                    <option value="baidu">{t("settings.baiduTranslate")}</option>
                  </SelectMenuCompat>
                </label>
              </div>
            )}
            {step === 4 && (
              <div className="settings-form">
                <label className="field wide">
                  <span>{t("onboarding.currentOutputDir")}</span>
                  <input readOnly value={settings?.outputDir ?? ""} />
                </label>
                <Button
                  onClick={async () => {
                    try {
                      const selected = await window.naiDesktop.selectOutputDir();
                      if (selected) { await refreshSettings(); setShowOnboarding(true); }
                    } catch (error) { useAppStore.getState().setToast(error instanceof Error ? error.message : String(error)); }
                  }}
                >
                  <IconText icon={<Icon name="folder" />}>{t("settings.browse")}</IconText>
                </Button>
                <Toggle
                  checked={settings?.keepImageMetadata ?? true}
                  onChange={(v) =>
                    void (async () => {
                      await window.naiDesktop.setSetting("keepImageMetadata", v);
                      await load();
                    })()
                  }
                  label={t("settings.keepMetadata")}
                  description={t("settings.keepMetadataDesc")}
                />
              </div>
            )}
            {step === 5 && (
              <div className="settings-form">
                <TagPackSettings />
              </div>
            )}
            {step === 6 && (
              <div className="intro-grid">
                <div><strong>{t("onboarding.leftTitle")}</strong><span>{t("onboarding.leftDesc")}</span></div>
                <div><strong>{t("onboarding.centerTitle")}</strong><span>{t("onboarding.centerDesc")}</span></div>
                <div><strong>{t("onboarding.rightTitle")}</strong><span>{t("onboarding.rightDesc")}</span></div>
                <div><strong>{t("onboarding.completeTitle")}</strong><span>{t("onboarding.completeDesc")}</span></div>
              </div>
            )}
            {step === 7 && <div className="done-mark"><Icon name="check" /></div>}
          </section>
        </div>
        <div className="onboarding-footer">
          <Button disabled={step === 0} onClick={() => setStep((v) => Math.max(0, v - 1))}>{t("onboarding.prev")}</Button>
          {step < cards.length - 1
            ? <Button variant="primary" onClick={() => setStep((v) => Math.min(cards.length - 1, v + 1))}>{t("onboarding.next")}</Button>
            : <Button variant="primary" onClick={finish}>{t("onboarding.start")}</Button>}
        </div>
      </div>
      </div>
      {showTokenGuide && <TokenGuideModal onClose={() => setShowTokenGuide(false)} />}
    </AppPortal>
  );
}

// ── Update banner ─────────────────────────────────────────────────────────────
function UpdateBanner() {
  const updateInfo = useAppStore((state) => state.updateInfo);
  const dismissUpdate = useAppStore((state) => state.dismissUpdate);
  const updateProgress = useAppStore((state) => state.updateProgress);
  const downloadUpdate = useAppStore((state) => state.downloadUpdate);
  const language = useAppStore((state) => state.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const f = useCallback((key: string, values: Record<string, unknown>) => desktopUiFormat(language, key, values), [language]);
  // Always render an element so .app-shell keeps a stable 6-row grid; the empty
  // slot collapses to 0 height when there's no update.
  if (!updateInfo?.hasUpdate) return <div className="update-banner-slot" />;

  // Windows downloads a verified Setup.exe from the selected update source
  // (GitHub or CNB.cool China mirror), so both installed and portable builds
  // share the same update experience.
  const manualOnly = window.naiDesktop.platform !== "win32";
  const busy = updateProgress?.kind === "checking" || updateProgress?.kind === "progress";
  const downloaded = updateProgress?.kind === "downloaded";
  const failed = updateProgress?.kind === "error";

  return <>
    <div className="update-banner">
      <span>
        <Icon name="upgrade" /> {f("update.newVersion", { latest: updateInfo.latestVersion, current: updateInfo.currentVersion })}
        {failed && <> · {updateProgress.message}</>}
      </span>
      <div className="update-banner-actions">
        {manualOnly ? (
          <button
            className="btn btn-primary"
            onClick={() => updateInfo.releaseUrl && void window.naiDesktop.openExternal(updateInfo.releaseUrl)}
          >
            {t("update.download")}
          </button>
        ) : downloaded ? (
          <button className="btn btn-primary" disabled>
            {t("update.autoRestarting")}
          </button>
        ) : (
          <button className="btn btn-primary" disabled={busy} onClick={() => void downloadUpdate()}>
            {updateProgress?.kind === "progress"
              ? f("update.downloading", { percent: updateProgress.percent })
              : busy
                ? t("update.checking")
                : t("update.downloadInApp")}
          </button>
        )}
        {!busy && !downloaded ? <button className="btn btn-ghost" onClick={dismissUpdate}>{t("update.later")}</button> : null}
      </div>
    </div>
    {(busy || downloaded) ? <AppPortal>
      <div className="update-install-overlay" role="status" aria-live="polite">
        <section className="update-install-panel">
          <span className="update-install-spinner" aria-hidden="true" />
          <h2>{downloaded ? t("update.autoRestarting") : updateProgress?.kind === "progress" ? f("update.downloading", { percent: updateProgress.percent }) : t("update.checking")}</h2>
          <p>{f("update.newVersion", { latest: updateInfo.latestVersion, current: updateInfo.currentVersion })}</p>
          <div className="update-install-progress"><i style={{ width: `${updateProgress?.kind === "progress" ? Math.max(2, Math.min(100, updateProgress.percent)) : downloaded ? 100 : 12}%` }} /></div>
        </section>
      </div>
    </AppPortal> : null}
  </>;
}

function VersionedModeTemplateEditor({
  title,
  values,
  defaults,
  v2Values,
  v2Defaults,
  onChange,
}: {
  title: string;
  v2Values?: ModePromptTemplates;
  v2Defaults: ModePromptTemplates;
  values: Record<ReversePromptTemplateVersion, ModePromptTemplates>;
  defaults: Record<ReversePromptTemplateVersion, ModePromptTemplates>;
  onChange: (
    version: ReversePromptTemplateVersion,
    next: ModePromptTemplates,
    edition: PromptSkillVersion,
  ) => void;
}) {
  const language = useAppStore((state) => state.settings?.language);
  const [version, setVersion] = useState<ReversePromptTemplateVersion>("v5");
  const [edition,setEdition]=useState<PromptSkillVersion>("2.0.0");
  return (
    <div className="versioned-template-editor">
      <PromptSkillControls allowV3={false} model={version} edition={edition} language={language} onChange={(model,next)=>{setVersion(model);setEdition(next);}}/>
      <ModeTemplateEditor
        title={title}
        value={edition === "2.0.0" ? v2Values ?? {tags:"",natural:"",mixed:""} : values[version]}
        defaults={edition === "2.0.0" ? v2Defaults : defaults[version]}
        onChange={(next) => onChange(version, next, edition)}
      />
    </div>
  );
}

const V5_MIGRATION_NOTICE_KEY = "langbai.notice.v5-model-migration.seen";
const V5_MIGRATION_NOTICE_LEGACY_KEY = "langbai.notice.v5-model-migration.v2";
const V5_MIGRATION_NOTICE_TEXT = {
  "zh-CN": {
    eyebrow: "模型更新提醒",
    title: "NovelAI V5 Full 已上线",
    body: "为避免改变旧项目的复现结果，升级软件不会强制覆盖你已经保存的模型。旧用户如仍显示 V4 / V4.5，请在生成页的模型列表中手动选择 NAI Diffusion V5 Full；新建默认配置已经使用 V5 Full。",
    risk: "V5 的训练分布与旧模型不同，V4 / V4.5 时期的画师标签或画师串可能弱化、失效或呈现不同效果。需要复现旧结果时请保留旧模型，并在切换后重新测试画师串。",
    keep: "保持当前模型",
    go: "前往模型选择",
  },
  "zh-TW": {
    eyebrow: "模型更新提醒",
    title: "NovelAI V5 Full 已上線",
    body: "為避免改變舊專案的重現結果，升級軟體不會強制覆蓋已儲存的模型。舊使用者若仍顯示 V4 / V4.5，請在生成頁的模型清單中手動選擇 NAI Diffusion V5 Full；新建預設已使用 V5 Full。",
    risk: "V5 的訓練分佈與舊模型不同，V4 / V4.5 時期的畫師標籤或畫師串可能減弱、失效或呈現不同效果。需要重現舊結果時請保留舊模型，並在切換後重新測試畫師串。",
    keep: "保留目前模型",
    go: "前往模型選擇",
  },
  "en-US": {
    eyebrow: "Model update",
    title: "NovelAI V5 Full is available",
    body: "Upgrades intentionally preserve the model saved in existing projects so their results remain reproducible. If an older installation still shows V4 or V4.5, choose NAI Diffusion V5 Full manually on Generate. New default configurations already use V5 Full.",
    risk: "V5 has a different training distribution. Artist tags or artist strings tuned for V4/V4.5 may become weaker, stop working, or look different. Keep the legacy model for reproducibility and retest strings after switching.",
    keep: "Keep current model",
    go: "Open model selector",
  },
  "ja-JP": {
    eyebrow: "モデル更新のお知らせ",
    title: "NovelAI V5 Full が利用できます",
    body: "既存プロジェクトの再現性を守るため、更新時に保存済みモデルを強制変更しません。旧環境で V4 / V4.5 のままの場合は、生成画面のモデル一覧から NAI Diffusion V5 Full を手動で選択してください。新規既定値は V5 Full です。",
    risk: "V5 は旧モデルと学習分布が異なるため、V4 / V4.5 向けの画家タグや画家列が弱くなる、効かなくなる、または違う結果になる場合があります。再現には旧モデルを残し、切替後に再検証してください。",
    keep: "現在のモデルを維持",
    go: "モデル選択へ",
  },
  "ko-KR": {
    eyebrow: "모델 업데이트 안내",
    title: "NovelAI V5 Full을 사용할 수 있습니다",
    body: "기존 프로젝트의 재현 결과를 보호하기 위해 업데이트가 저장된 모델을 강제로 변경하지 않습니다. 이전 설치에서 V4 / V4.5가 계속 표시되면 생성 화면의 모델 목록에서 NAI Diffusion V5 Full을 직접 선택하세요. 새 기본 구성은 V5 Full입니다.",
    risk: "V5는 이전 모델과 학습 분포가 달라 V4/V4.5용 작가 태그나 작가 문자열이 약해지거나 작동하지 않거나 다른 결과를 낼 수 있습니다. 재현이 필요하면 이전 모델을 유지하고 전환 후 다시 테스트하세요.",
    keep: "현재 모델 유지",
    go: "모델 선택으로 이동",
  },
} as const;

function V5MigrationNotice() {
  const paramsModel = useAppStore((state) => state.params.model);
  const settings = useAppStore((state) => state.settings);
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const captureMode = new URLSearchParams(window.location.search).has("uiCapture");
  const [dismissed, setDismissed] = useState(() => captureMode
    || localStorage.getItem(V5_MIGRATION_NOTICE_KEY) === "seen"
    || localStorage.getItem(V5_MIGRATION_NOTICE_LEGACY_KEY) === "dismissed");
  const shouldShow = Boolean(settings && !dismissed && !isNAIV5Model(paramsModel));
  useEffect(() => {
    if (!shouldShow) return;
    // Mark as seen when the dialog is first presented, not only after a button
    // click, so a force-close while it is open cannot make it recur forever.
    localStorage.setItem(V5_MIGRATION_NOTICE_KEY, "seen");
  }, [shouldShow]);
  if (!shouldShow || !settings) return null;
  const text = V5_MIGRATION_NOTICE_TEXT[settings.language ?? "zh-CN"] ?? V5_MIGRATION_NOTICE_TEXT["zh-CN"];
  const dismiss = () => {
    localStorage.setItem(V5_MIGRATION_NOTICE_KEY, "seen");
    setDismissed(true);
  };
  return (
    <AppPortal>
      <div className="modal-backdrop v5-migration-backdrop">
        <section className="modal v5-migration-notice" role="dialog" aria-modal="true" aria-labelledby="v5-migration-title">
          <span className="v5-migration-mark" aria-hidden="true"><Icon name="sparkles" /></span>
          <div className="v5-migration-copy">
            <small>{text.eyebrow}</small>
            <h2 id="v5-migration-title">{text.title}</h2>
            <p>{text.body}</p>
            <p className="v5-migration-risk">{text.risk}</p>
          </div>
          <footer>
            <Button onClick={dismiss}>{text.keep}</Button>
            <Button variant="primary" onClick={() => { dismiss(); setActiveTab("generate"); }}>{text.go}</Button>
          </footer>
        </section>
      </div>
    </AppPortal>
  );
}

function WorkspaceMigrationNotice() {
  const language = useAppStore((s) => s.settings?.language);
  const [location, setLocation] = useState<Awaited<ReturnType<typeof window.naiDesktop.getAgentWorkspaceLocation>> | null>(null);
  useEffect(() => {
    let alive = true;
    void window.naiDesktop.getAgentWorkspaceLocation().then((result) => {
      if (alive && result.migrationId && localStorage.getItem(`workspace-migration:${result.migrationId}`) !== "seen") setLocation(result);
    }).catch((error) => { if (alive) useAppStore.getState().setToast(error instanceof Error ? error.message : String(error)); });
    return () => { alive = false; };
  }, []);
  if (!location) return null;
  const copy = language === "en-US"
    ? ["Tavern data migrated and verified. Conversations and attachments are preserved; an original backup is retained.", "Open data folder", "Got it"]
    : language === "ja-JP"
    ? ["酒場データの移行と検証が完了しました。会話・添付ファイルと元のバックアップを保持しています。", "保存先を開く", "確認"]
    : language === "ko-KR"
    ? ["대화와 첨부 파일의 이전 및 검증을 완료했습니다. 원본 백업도 보관됩니다.", "저장 폴더 열기", "확인"]
    : language === "zh-TW"
    ? ["酒館資料已遷移並校驗，對話與附件已保留，原始備份仍在。", "開啟資料目錄", "知道了"]
    : ["酒馆数据已迁移并校验，对话与附件已保留，原始备份仍在。", "打开数据目录", "知道了"];
  return <div className="update-banner" role="status">
    <span>{copy[0]}</span>
    <div className="update-banner-actions">
      <Button onClick={() => { void window.naiDesktop.openAgentWorkspaceDirectory().then((r) => { if (!r.ok) useAppStore.getState().setToast(r.message ?? "打开目录失败"); }).catch((e) => useAppStore.getState().setToast(String(e))); }}>{copy[1]}</Button>
      <Button onClick={() => { localStorage.setItem(`workspace-migration:${location.migrationId}`, "seen"); setLocation(null); }}>{copy[2]}</Button>
    </div>
  </div>;
}

// ── Main page ─────────────────────────────────────────────────────────────────
// Draggable splitter between workspace rails. Drag = resize; double-click = reset.
// Width changes apply live (store) and persist to localStorage on release.
function ClassicWorkspaceResizer({ edge }: { edge: "left" | "right" }) {
  const width = useAppStore((s) => (edge === "left" ? s.wsLeftWidth : s.wsRightWidth));
  const setWsWidth = useAppStore((s) => s.setWsWidth);
  const saveWsWidths = useAppStore((s) => s.saveWsWidths);
  const resetWsWidths = useAppStore((s) => s.resetWsWidths);
  const language = useAppStore((s) => s.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const drag = useRef<{ startX: number; startW: number } | null>(null);

  return (
    <div
      className={clsx("ws-resizer", edge)}
      role="separator"
      aria-orientation="vertical"
      title={t("workspace.resizeTitle")}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { startX: e.clientX, startW: width };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const dx = e.clientX - drag.current.startX;
        setWsWidth(edge, drag.current.startW + (edge === "left" ? dx : -dx));
      }}
      onPointerUp={(e) => {
        if (!drag.current) return;
        drag.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
        saveWsWidths();
      }}
      onDoubleClick={() => resetWsWidths()}
    >
      <span className="ws-resizer-grip" />
      <button
        type="button"
        className="ws-resizer-reset"
        title={t("workspace.resetTitle")}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          resetWsWidths();
        }}
      >
        <Icon name="refresh" />
      </button>
    </div>
  );
}

function WorkspaceResizer({ edge }: { edge: "left" | "right" }) {
  const defaultWidth = edge === "left" ? 380 : 340;
  const width = useAppStore((s) => (edge === "left" ? s.wsLeftWidth : s.wsRightWidth));
  const setWsWidth = useAppStore((s) => s.setWsWidth);
  const saveWsWidths = useAppStore((s) => s.saveWsWidths);
  const language = useAppStore((s) => s.settings?.language);
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const drag = useRef<{ startX: number; startW: number } | null>(null);
  const resetEdgeWidth = () => {
    setWsWidth(edge, defaultWidth);
    saveWsWidths();
  };

  const setWorkspaceResizing = (active: boolean) => {
    const ws = document.querySelector<HTMLElement>(".studio-shell .workspace");
    if (!ws) return;
    if (active) ws.dataset.leftResizing = "true";
    else delete ws.dataset.leftResizing;
  };

  return (
    <div
      className={clsx("ws-resizer", edge)}
      data-modified={width !== defaultWidth ? "true" : "false"}
      role="separator"
      aria-orientation="vertical"
      title={t("workspace.resizeTitle")}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { startX: e.clientX, startW: width };
        setWorkspaceResizing(true);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const dx = e.clientX - drag.current.startX;
        const raw = drag.current.startW + (edge === "left" ? dx : -dx);
        if (raw >= 145) setWsWidth(edge, raw);
      }}
      onPointerUp={(e) => {
        if (!drag.current) return;
        const dx = e.clientX - drag.current.startX;
        const raw = drag.current.startW + (edge === "left" ? dx : -dx);
        const startW = drag.current.startW;
        drag.current = null;
        setWorkspaceResizing(false);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        if (edge === "left" && raw < 145) {
          setWsWidth("left", startW);
          saveWsWidths();
          useDockStore.getState().setLeftCollapsed(true);
        } else {
          saveWsWidths();
        }
      }}
      onPointerCancel={() => {
        drag.current = null;
        setWorkspaceResizing(false);
      }}
      onDoubleClick={resetEdgeWidth}
    >
      <span className="ws-resizer-grip" />
      <button
        type="button"
        className="ws-resizer-reset"
        title={t("workspace.resetTitle")}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          resetEdgeWidth();
        }}
      >
        <Icon name="refresh" />
      </button>
    </div>
  );
}

function PersistentTabView({
  active,
  children,
  scope,
  className,
  resetKey = active,
}: {
  active: boolean;
  children: React.ReactNode;
  scope: string;
  className?: string;
  resetKey?: unknown;
}) {
  const [hasMounted, setHasMounted] = useState(active);
  const viewMotion=useStudioRegionMotion(resetKey,active,scope === 'tab:works');
  useEffect(() => {
    if (active) setHasMounted(true);
  }, [active]);
  if (!hasMounted && !active) return null;
  return (
    <div
      ref={viewMotion} className={clsx("persistent-tools-view", className, active ? "is-active" : "is-hidden")}
      data-view-scope={scope} tabIndex={active ? -1 : undefined}
      aria-hidden={!active}
    >
      <AppErrorBoundary scope={scope} resetKey={resetKey}>
        {children}
      </AppErrorBoundary>
    </div>
  );
}

function PersistentCanvasSurface({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  const [hasMounted, setHasMounted] = useState(active);
  useEffect(() => {
    if (active) setHasMounted(true);
  }, [active]);
  if (!hasMounted && !active) return null;
  return (
    <div className={clsx("persistent-canvas-surface", active && "is-active")} aria-hidden={!active}>
      {children}
    </div>
  );
}

function MainPage() {
  const isRedesign = useDesktopLayout() === "redesign";
  const [dockHost, setDockHost] = useState<HTMLDivElement | null>(null);
  const { collapsed: railCollapsed } = useRailCollapsed();
  const showSettings = useAppStore((state) => state.showSettings);
  const setShowSettings = useAppStore((state) => state.setShowSettings);
  const showOnboarding = useAppStore((state) => state.showOnboarding);
  const statusText = useAppStore((state) => state.statusText);
  const toast = useAppStore((state) => state.toast);
  const clearToast = useAppStore((state) => state.clearToast);
  const currentImage = useAppStore((state) => state.currentImage);
  const activeTab = useAppStore((state) => state.activeTab);
  const settings = useAppStore((state) => state.settings);
  const language = settings?.language;
  const t = useCallback((key: string) => desktopUiText(language, key), [language]);
  const wsLeftWidth = useAppStore((state) => state.wsLeftWidth);
  const wsHistoryDragWidth = useAppStore((state) => state.wsHistoryDragWidth);
  const leftCollapsed = useDockStore((state) => state.leftCollapsed);
  const classicRightWidth = useAppStore((state) => state.wsRightWidth);
  const rightCollapsed = useAppStore((state) => state.wsHistoryCollapsed);
  const displayedLeftWidth = isRedesign && leftCollapsed ? 36 : wsLeftWidth;
  // Right history always opens as a floating popover over the canvas edge (never squeezes baseline canvas)
  const displayedHistoryWidth = isRedesign ? 0 : wsHistoryDragWidth ?? (rightCollapsed ? 0 : classicRightWidth);
  const uiCaptureParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const uiCaptureTheme = uiCaptureParams.get("uiTheme");
  // Capture eligibility at boot: a first-run onboarding completion is not an upgrade.
  const [existingLayoutUser] = useState(() => settings?.hasOnboarded === true && !showOnboarding);
  const [layoutPromptSettled, setLayoutPromptSettled] = useState(false);
  const [releaseNotesOpen, setReleaseNotesOpen] = useState(false);
  const releaseNotesAutoCheckedRef = useRef(false);
  const currentReleaseNotes = useMemo(() => getCurrentReleaseNotes(), []);
  const handleLayoutPromptSettled = useCallback(() => setLayoutPromptSettled(true), []);
  const acknowledgeReleaseNotes = useCallback(() => {
    setReleaseNotesOpen(false);
    const seen = saveLastSeenReleaseVersion(APP_VERSION);
    if (!seen) return;
    useAppStore.setState((state) => ({
      settings: state.settings ? { ...state.settings, lastSeenReleaseVersion: seen } : state.settings,
    }));
    void window.naiDesktop?.setSetting?.("lastSeenReleaseVersion", seen)?.catch?.(() => undefined);
  }, []);

  useEffect(() => {
    if (releaseNotesAutoCheckedRef.current || !layoutPromptSettled) return;
    releaseNotesAutoCheckedRef.current = true;
    const seenVersion = loadLastSeenReleaseVersion(settings?.lastSeenReleaseVersion);
    if (
      shouldShowReleaseNotes({
        currentVersion: APP_VERSION,
        lastSeenVersion: seenVersion,
        hasOnboarded: existingLayoutUser && settings?.hasOnboarded === true,
        showOnboarding,
        uiCapture: uiCaptureParams.has("uiCapture"),
        notes: currentReleaseNotes,
      })
    ) {
      setReleaseNotesOpen(true);
    }
  }, [currentReleaseNotes, existingLayoutUser, layoutPromptSettled, settings?.hasOnboarded, settings?.lastSeenReleaseVersion, showOnboarding, uiCaptureParams]);
  // Final render-boundary guard: even if a future IPC path forgets to sanitize
  // an upstream HTML error page, it can never expand across the application.
  const displayStatusText = useMemo(
    () => statusText ? compactRemoteErrorText(localizeStoreMessage(language,statusText), { serviceLabel: "NovelAI API", maxLength: 240 }) : "",
    [statusText,language],
  );
  const displayToast = useMemo(
    () => toast ? compactRemoteErrorText(localizeStoreMessage(language,toast), { serviceLabel: "NovelAI API", maxLength: 360 }) : "",
    [toast,language],
  );
  const workbenchActive = activeTab === "generate"
    || activeTab === "inpaint"
    || activeTab === "postprocess"
    || activeTab === "inspect"
    || activeTab === "convert";

  useEffect(() => {
    const captureSurface = uiCaptureParams.get("uiCapture");
    if (captureSurface) useAppStore.getState().setShowOnboarding(false);
    if (captureSurface === "effort") {
      const store=useAppStore.getState();
      store.setParam("model", "nai-diffusion-5-full"); store.setParam("effort", "high"); store.setParam("steps", 23); store.setParam("sampler", "k_euler"); store.setParam("cfgRescale", .4); store.setParam("negativePrompt", "EFFORT_PRESERVED_HIGH_NEGATIVE");
      store.setBatchCount(3);
      useAppStore.setState({account:{hasToken:true,tierLevel:3,anlasBalance:1000,opusUsage:{percent:50,isNegative:false,timeUntilNextPercent:3600}}});
    }
    if (captureSurface === "opusUsage" || captureSurface === "opusInline") {
      useAppStore.setState({
        account: {
          hasToken: true,
          tierName: "Opus",
          tierLevel: 3,
          anlasBalance: 10_000,
          opusUsage: { percent: 73.4, isNegative: false, timeUntilNextPercent: 6042 },
          opusUsageUpdatedAt: Date.now(),
        },
      });
    }
    if (isActiveTab(captureSurface)) {
      useAppStore.getState().setActiveTab(captureSurface);
    } else if (captureSurface === "aitag") {
      useAppStore.getState().setActiveTab("onlineGallery");
    } else if (captureSurface === "randomArtist" || captureSurface === "v5ArtistRepair" || captureSurface === "artistStringDraw" || captureSurface === "comfyui-local") {
      useAppStore.getState().setActiveTab("tools");
    } else if (captureSurface === "settings") {
      useAppStore.getState().setShowSettings(true);
    }
  }, [uiCaptureParams]);

  useEffect(() => {
    if (isRedesign) ensureBaselineWorkspace((collapsed) => useAppStore.getState().setWsHistoryCollapsed(collapsed));
  }, [isRedesign]);

  useGlobalTypography(settings?.uiTypography);

  // Apply theme class atomically (no mid-transition muddy-grey buttons) & cache hint for next cold start
  useEffect(() => {
    if (!settings) return;
    const applyAtomic = (nextDark: boolean) => {
      const root = document.documentElement;
      if (root.classList.contains("theme-dark") === nextDark) return;
      root.classList.add("theme-switching");
      root.classList.toggle("theme-dark", nextDark);
      void root.offsetHeight;
      window.requestAnimationFrame(() => {
        root.classList.remove("theme-switching");
      });
    };
    if (uiCaptureTheme === "dark" || uiCaptureTheme === "light") {
      applyAtomic(uiCaptureTheme === "dark");
      return;
    }
    const resolved =
      settings.theme === "system"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : settings.theme;
    applyAtomic(resolved === "dark");
    try {
      window.localStorage.setItem("langbai.theme-hint.v1", resolved);
    } catch {
      // Ignore storage failures in restricted contexts.
    }
  }, [settings?.theme, uiCaptureTheme]);

  // Motion is an explicit in-app accessibility choice. Do not inherit Windows'
  // broad "Animation effects" performance flag: on this machine it is off for
  // performance reasons, not as a request to remove product feedback.
  useEffect(() => {
    document.documentElement.classList.toggle("motion-reduced", settings?.reduceMotion === true);
    return () => document.documentElement.classList.remove("motion-reduced");
  }, [settings?.reduceMotion]);

  useEffect(() => {
    document.documentElement.lang = settings?.language ?? "zh-CN";
  }, [settings?.language]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(clearToast, 4500);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  // Esc closes Settings in both Redesign and Classic modes unless a nested
  // dialog, popover or text field currently owns the key.
  useEffect(() => {
    if (!showSettings) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='combobox'], [role='listbox']")) return;
      if (document.querySelector(".modal-backdrop:not(.settings-page-backdrop):not(.settings-modal-backdrop), .app-confirm-backdrop, .select-menu-popover[data-disclosure-open='true'], .shell-palette")) return;
      setShowSettings(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showSettings, setShowSettings]);

  return (
    <div className={clsx("app-shell", isRedesign && "studio-shell")} data-desktop-layout={isRedesign ? "redesign" : "classic"} data-studio-surface={showSettings ? "settings" : activeTab} data-rail={isRedesign ? (railCollapsed ? "collapsed" : "expanded") : undefined}>
      <a className="desktop-workspace-skip" href="#studio-main-workspace"
        onClick={event=>{event.preventDefault();const target=document.querySelector<HTMLElement>(showSettings?".settings-modal":".persistent-tools-view.is-active"); (target??document.getElementById("studio-main-workspace"))?.focus({preventScroll:true});}}>
        {({"zh-CN":"跳到工作区","zh-TW":"跳至工作區","ja-JP":"作業領域へ","ko-KR":"작업 영역으로 이동"} as Record<string,string>)[language??""]??"Skip to workspace"}
      </a>
      {isRedesign ? <StudioTopBar account={<NaiAccountManager />} /> : <AppTitleBar />}
      <div className="app-notice-slot">
        <UpdateBanner />
        <WorkspaceMigrationNotice />
      </div>
      <V5MigrationNotice />
      {!isRedesign && <>
        <AppMenuBar openSettings={() => setShowSettings(true)}><NaiAccountManager /></AppMenuBar>
        <AppTabBar />
      </>}
      <div className={isRedesign ? "shell-body" : "classic-layout-contents"}>
        {isRedesign && <StudioNavRail />}
        <main id="studio-main-workspace" tabIndex={-1} className={isRedesign ? "shell-main" : "classic-layout-contents"}>
          {isRedesign && <LayoutNotice />}
          <div
            className="workspace"
            data-left-collapsed={isRedesign && leftCollapsed}
            data-history-collapsed={isRedesign || rightCollapsed}
            data-history-resizing={wsHistoryDragWidth !== null}
            aria-hidden={showSettings || undefined}
            inert={showSettings || undefined}
            style={{
              "--ws-left": `${displayedLeftWidth}px`,
              "--ws-right": `${displayedHistoryWidth}px`,
              ...(isRedesign ? {
                "--history-drawer-w": `${wsHistoryDragWidth === null ? classicRightWidth : Math.max(HISTORY_MIN_WIDTH, wsHistoryDragWidth)}px`,
              } : {}),
            } as CSSProperties}
          >
            <PersistentTabView
              active={workbenchActive}
              scope={`tab:${activeTab}`}
              resetKey={activeTab}
              className="persistent-workbench-view"
            >
              <WorkbenchDockProvider host={isRedesign ? dockHost : null}>
                {isRedesign ? <LeftPanel openSettings={() => setShowSettings(true)} /> : <ClassicLeftPanel openSettings={() => setShowSettings(true)} />}
                {isRedesign ? <WorkspaceResizer edge="left" /> : <ClassicWorkspaceResizer edge="left" />}
                <div className="persistent-canvas-host">
                  {isRedesign && <WorkbenchDockPane onHost={setDockHost} />}
                  <div className={isRedesign ? "persistent-canvas-stage" : "classic-layout-contents"}>
                    <PersistentCanvasSurface active={activeTab !== "inpaint"}>
                      <ImageCanvas redesign={isRedesign} />
                    </PersistentCanvasSurface>
                    <PersistentCanvasSurface active={activeTab === "inpaint"}>
                      <Suspense fallback={<div className="lazy-tool-loading" role="status" aria-busy="true"><span className="lazy-tool-spinner" aria-hidden="true" />{t("tool.loadingInpaint")}</div>}>
                        <InpaintCanvas active={activeTab === "inpaint" && !showSettings} />
                      </Suspense>
                    </PersistentCanvasSurface>
                  </div>
                </div>
                {isRedesign ? <>
                  <HistoryRailControls />
                  <HistoryRailPane><MemoizedHistoryPanel redesign /></HistoryRailPane>
                </> : <>
                  <ClassicHistoryRailControls />
                  <ClassicHistoryRailPane><MemoizedHistoryPanel redesign={false} /></ClassicHistoryRailPane>
                </>}
              </WorkbenchDockProvider>
            </PersistentTabView>
            <PersistentTabView active={activeTab === "styles"} scope="tab:styles"><StyleLibrary/></PersistentTabView>
            <PersistentTabView active={activeTab === "records"} scope="tab:records">
              <AiLogPanel />
            </PersistentTabView>
            <PersistentTabView active={activeTab === "tools"} scope="tab:tools">
              <Suspense fallback={<div className="lazy-tool-loading" role="status" aria-busy="true"><span className="lazy-tool-spinner" aria-hidden="true" />{t("tool.loadingTools")}</div>}>
                <ToolsHub />
              </Suspense>
            </PersistentTabView>
            <PersistentTabView active={activeTab === "metadata"} scope="tab:metadata">
              <Suspense fallback={<div className="lazy-tool-loading" role="status" aria-busy="true"><span className="lazy-tool-spinner" aria-hidden="true" />{t("tool.loadingTools")}</div>}>
                <MetadataInspector onBack={() => useAppStore.getState().setActiveTab("generate")} />
              </Suspense>
            </PersistentTabView>
            <PersistentTabView active={activeTab === "works"} scope="tab:works"><WorksLibrary active={activeTab === "works"} /></PersistentTabView>
            <PersistentTabView active={activeTab === "favorites"} scope="tab:favorites"><GalleryFavoritesLibrary embedded onClose={()=>useAppStore.getState().setActiveTab("generate")} /></PersistentTabView>
            <PersistentTabView active={activeTab === "onlineGallery"} scope="tab:onlineGallery">
              <Suspense fallback={<div className="lazy-tool-loading" role="status" aria-busy="true"><span className="lazy-tool-spinner" aria-hidden="true" />{t("tool.loadingTools")}</div>}>
                <OnlineGalleryPage />
              </Suspense>
            </PersistentTabView>
            <PersistentTabView active={activeTab === "agent"} scope="tab:agent">
              <Suspense fallback={<div className="lazy-tool-loading" role="status" aria-busy="true"><span className="lazy-tool-spinner" aria-hidden="true" />{t("tool.loadingTools")}</div>}>
                <AgentPage active={activeTab === "agent"} />
              </Suspense>
            </PersistentTabView>
            <PersistentTabView active={activeTab === "referencePresets"} scope="tab:referencePresets">
              <ReferencePresetManager onBack={() => useAppStore.getState().setActiveTab("tools")} />
            </PersistentTabView>
          </div>
          {showSettings && (
            <div className={isRedesign ? "shell-page-layer" : "classic-layout-contents"}>
              <SettingsModal
                variant={isRedesign ? "page" : "modal"}
                onClose={() => setShowSettings(false)}
                onOpenReleaseNotes={() => setReleaseNotesOpen(true)}
              />
            </div>
          )}
        </main>
      </div>
      <footer className="status-bar">
        <span className="status-bar-message" title={displayStatusText}>{displayStatusText}</span>
        {currentImage && (
          <span>{format(new Date(currentImage.createdAt), "yyyy-MM-dd HH:mm:ss")}</span>
        )}
      </footer>
      {showOnboarding && <OnboardingWizard />}
      <InsufficientBalanceModal openSettings={() => setShowSettings(true)} />
      <DesktopLayoutUpdatePrompt
        enabled={existingLayoutUser && !showOnboarding && !uiCaptureParams.has("uiCapture")}
        language={language}
        onSettled={handleLayoutPromptSettled}
      />
      {releaseNotesOpen && (
        <ReleaseNotesModal
          notes={currentReleaseNotes}
          language={language}
          onAcknowledge={acknowledgeReleaseNotes}
        />
      )}
      <ImageSaveFeedback language={language} />
      {isRedesign && <CommandPalette />}
      {displayToast && (
        <AppPortal><div className="toast" role="alert">
          <span>{displayToast}</span>
          <button type="button" aria-label={t("common.close")} title={t("common.close")} onClick={clearToast}>
            <Icon name="close" />
          </button>
        </div></AppPortal>
      )}
    </div>
  );
}

// ── Root ──
import {applyWorkbenchReference} from './mcp-workbench-references';
export default function App() {
  useEffect(()=>window.naiDesktop.onMcpHistoryCatalogChanged?.(()=>{void useAppStore.getState().refreshHistory();}),[]);
  useEffect(()=>window.naiDesktop.onMcpStyleCatalogChanged?.(()=>{void useAppStore.getState().refreshSettings();}),[]);
  useEffect(()=>window.naiDesktop.onMcpWorkbenchReference?.(c=>applyWorkbenchReference(useAppStore.getState(),c)),[]);
  const SPLASH_MIN_VISIBLE_MS = 700;
  const [splash, setSplash] = useState(true);
  const bootDone = useAppStore((state) => state.bootDone);
  const load = useAppStore((state) => state.load);
  const checkUpdate = useAppStore((state) => state.checkUpdate);

  useEffect(() => {
    let cancelled = false;
    // Inpaint is the only lazy screen needed on the startup critical path.
    // The other top-level routes warm after first paint so the splash never
    // waits for screens the user may not open in this session.
    const warmCriticalScreen = loadInpaintCanvas();
    const minimumSplash = new Promise<void>((resolve) => {
      window.setTimeout(resolve, SPLASH_MIN_VISIBLE_MS);
    });
    void Promise.allSettled([warmCriticalScreen, minimumSplash]).then(() => {
      if (!cancelled) setSplash(false);
    });
    const warmDeferredScreens = async () => {
      if (cancelled) return;
      const [tools] = await Promise.allSettled([
        loadToolsHub(),
        loadOnlineGalleryPage(),
        loadAgentPage(),
        loadMetadataInspector(),
      ]);
      if (!cancelled && tools.status === "fulfilled") tools.value.preloadToolScreens();
    };
    let deferredWarmTimer: number | undefined;
    let deferredWarmIdleId: number | undefined;
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      deferredWarmIdleId = idleWindow.requestIdleCallback(
        () => void warmDeferredScreens(),
        { timeout: 2_500 },
      );
    } else {
      deferredWarmTimer = window.setTimeout(() => void warmDeferredScreens(), 600);
    }
    void load();
    void checkUpdate();
    // Favorites are mirrored to a filesystem sidecar and random-gacha history.
    // Merge every available source at boot before a profile rename can make a
    // still-existing collection appear empty.
    void hydrateArtistFavoriteLibrary();
    // Full archive work must not compete with scrolling, generation or initial
    // route setup. Track real interaction and wait for a quiet window; the
    // service performs the due check and defaults migrated users to metadata-
    // only automatic archives.
    const BACKUP_IDLE_MS = 45_000;
    let lastInteractionAt = Date.now();
    let automaticBackupTimer: number | undefined;
    let automaticBackupStarted = false;
    const warnSkipped=(e:Event)=>useAppStore.getState().setToast('备份中跳过 '+(e as CustomEvent<number>).detail+' 张无效快捷卡；本地原卡未修改。');
    window.addEventListener('studio:quick-backup-warning',warnSkipped);
    const markInteraction = () => { lastInteractionAt = Date.now(); };
    const attemptAutomaticBackup = () => {
      if (cancelled || automaticBackupStarted) return;
      const idleFor = Date.now() - lastInteractionAt;
      const activelyGenerating = useAppStore.getState().isGenerating;
      if (
        activelyGenerating ||
        (document.visibilityState === "visible" && idleFor < BACKUP_IDLE_MS)
      ) {
        automaticBackupTimer = window.setTimeout(
          attemptAutomaticBackup,
          activelyGenerating ? 30_000 : Math.max(10_000, BACKUP_IDLE_MS - idleFor),
        );
        return;
      }
      automaticBackupStarted = true;
      void checkAutomaticBackup().finally(() => {
        automaticBackupStarted = false;
        if (!cancelled) automaticBackupTimer = window.setTimeout(attemptAutomaticBackup, 300_000);
      });
    };
    window.addEventListener("pointerdown", markInteraction, { passive: true });
    window.addEventListener("keydown", markInteraction);
    window.addEventListener("wheel", markInteraction, { passive: true });
    automaticBackupTimer = window.setTimeout(attemptAutomaticBackup, 60_000);
    // A release may appear while the app is already open, and a transient
    // network/proxy failure at boot should not suppress updates for the whole
    // session. Retry once shortly after launch, then poll at a low frequency.
    const updateRetryTimer = window.setTimeout(() => void checkUpdate(), 30_000);
    const updatePollTimer = window.setInterval(() => void checkUpdate(), 30 * 60_000);
    return () => {
      cancelled = true;
      if (deferredWarmTimer !== undefined) window.clearTimeout(deferredWarmTimer);
      if (deferredWarmIdleId !== undefined) idleWindow.cancelIdleCallback?.(deferredWarmIdleId);
      window.removeEventListener('studio:quick-backup-warning',warnSkipped);
      if (automaticBackupTimer !== undefined) window.clearTimeout(automaticBackupTimer);
      window.removeEventListener("pointerdown", markInteraction);
      window.removeEventListener("keydown", markInteraction);
      window.removeEventListener("wheel", markInteraction);
      window.clearTimeout(updateRetryTimer);
      window.clearInterval(updatePollTimer);
    };
  }, [load, checkUpdate]);

  const shouldShowSplash = useMemo(() => splash || !bootDone, [splash, bootDone]);
  return shouldShowSplash ? <SplashPage /> : <MainPage />;
}
