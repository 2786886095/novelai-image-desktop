import {withJobOwner} from './ipc/job-registry';
import {browseMultilingualTags,relatedMultilingualTags,installMultilingualTagPack,multilingualTagStatus,searchMultilingualTags,lookupMultilingualTags} from "./ipc/multilingual-tags";
import { windowTrayText } from "../src/window-tray-text";
import {runComicPromptRequest, cancelComicPromptRequest} from './ipc/nai';
import {getPromptTemplateLibrary, mutatePromptTemplateLibrary} from './ipc/template-library';
import { registerComfyIpc, comfyHasActiveJobs, cancelComfyJobs, comfyNeedsQuitCleanup, shutdownOwnedComfy, shutdownOwnedComfySync, resetComfyAfterUpdateFailure } from "./ipc/comfyui-ipc";
import {UiFontRepository} from "./ipc/ui-fonts";
import { fetchOfficialMetadataAsset, cancelOfficialMetadataAssetDownloads } from "./ipc/official-metadata-assets";
import {registerArtistLookupIpc} from "./ipc/artist-lookup";
import crypto from "node:crypto";
import {startMcpServer, type McpServerHandle} from "./ipc/mcp-server";
import { galleryMcpForWindow } from "./ipc/mcp-history-gallery-runtime";
import {readAgentClipboardFiles} from './ipc/agent-clipboard';
import { registerNaiAccountsIpc, ensureNaiAccountsLoaded, importRelayAccount } from './ipc/nai-accounts';
import {createRelayLinkInbox,relayCodeJournal,wireRelayLinkEvents} from './relay-link-inbox';
import {registerRelayProtocol} from './relay-protocol-registration';
import type {RelayImportNotice} from './ipc/relay-account-import';
import os from 'node:os';
import { withNaiAccountOperation, rememberNaiProposal, assertNaiProposalAccount } from './ipc/nai-accounts-runtime';
import {prepareBatchImageService} from './ipc/batch-image-service';
import {cancelBatchRedraw} from './ipc/nai';
import {prepareComicImageService} from './ipc/comic-image-service';
import {cancelTagComicGeneration} from './ipc/nai';
import { registerCompatibleImageIpc } from "./ipc/compatible-settings-ipc";
import { openAIInpaintWorkbench } from "./ipc/openai-image-edit-workbench";
import {registerImageFavoritesIpc,favoriteContextMenuItem,imageParametersContextMenuItem} from "./ipc/image-favorites-ipc";
import { openFileLocationContextMenuItem } from "./ipc/image-file-location";
import {portableRecoveryPath, activatePortableRecovery, listPortableRecoveries} from './ipc/portable-projects';
import {registerHarnessLauncher, harnessNeedsExitConfirmation, confirmHarnessExit, stopHarnessForUpdate,resetHarnessExitAfterUpdateFailure} from "./ipc/harness-launcher";
import { detectiveStatus, detectiveConfigure, detectiveStart, detectiveResume, detectiveStop, detectiveOpenResults, detectiveOpenSavedImages, detectiveOutputDirectory, detectiveClearResults, detectiveVerifyRuntime, detectiveSelectModel } from "./ipc/artist-detective";
import { desktopWorkersBusy, shutdownDesktopWorkers, resetDesktopWorkers, preventDesktopWorkerStarts } from "./ipc/desktop-worker-lifetime";
import { detectiveDownloadStatus, detectiveDownloadStart, detectiveDownloadCancel, detectiveDownloadDirectory, detectiveDownloadVariant } from "./ipc/detective-download";
import { recoverLegacyCredentials } from "./ipc/credential-recovery";
import { copyImageWithMetadata, preparePngForClipboard, readClipboardImageFiles, savePastedImageFiles } from "./ipc/image-clipboard";
import { normalizePickerDirectories, pickImageWithMemory } from "./ipc/picker-memory";
import {
  app,
  dialog,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  Tray,
  session,
  shell,
} from "electron";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import {
  LEGACY_USER_DATA_DIRS,
  migrateLegacyUserDataStore,
  STABLE_USER_DATA_DIR,
  STORE_FILE_NAME,
} from "./user-data-migration";
import {
  installLocalMediaProtocol,
  localMediaUrlToPath,
  registerLocalMediaScheme,
} from "./ipc/local-media-protocol";
import {
  augmentImg,
  cancelGeneration,
  checkComicConsistency,
  clearAiCallLog,
  clearWorkbenchImage,
  getAiCallLog,
  convertComicPanels,
  convertPromptText,
  exportTagComicSelectedZip,
  generateComicPanel,
  generateTagComicCandidate,
  importTagComicReference,
  deleteTagComicReference,
  generateArtistLabImage,
  promoteArtistLabFavorite,
  deleteArtistLabTemporary,
  clearArtistLabTemporary,
  generateI2I,
  generateImage,
  redrawImage,
  inpaintImage,
  loadImageFile,
  loadImageFromPath,
  listAiModels,
  quoteAnlasCost,
  releaseVibePins,
  refreshStoredAccount,
  reversePromptImage,
  searchTagServer,
  listConfiguredMcpTools,
  suggestTags,
  testTagServer,
  translateText,
  upscaleImg,
  verifyToken,
} from "./ipc/nai";

registerLocalMediaScheme();
import {
  artistStyleCatalog,
  danbooruStatus,
  downloadDanbooruTags,
  browseDanbooru,
  searchDanbooru,
} from "./ipc/danbooru-tags";
import {
  clearResourceQueryCache,
  closeResourceDatabases,
  downloadResourceDatabase,
  getResourceDatabaseOverview,
  openResourceDatabaseDirectory,
  pauseResourceDatabaseDownload,
  relatedResourceTags,
  restorePreviousResourceDatabase,
} from "./ipc/resource-databases";
import {
  clearAitagDataCache,
  getAitagConfig,
  getAitagSnapshot,
  getAitagWork,
  prewarmAitag,
  searchAitag,
  searchAitagFresh,
} from "./ipc/aitag";
import {
  aitagCacheStats,
  cacheAitagImage,
  clearAitagCache,
  cacheOnlineGalleryImage,
} from "./ipc/aitag-cache";
import { clearOnlineGalleryDataCache, downloadOnlineGalleryImages, getOnlineGalleryDetail, searchOnlineGallery, selectOnlineGalleryDownloadDir, readNaxGallery } from "./ipc/online-gallery";
import {
  artistLabModelStatus,
  artistStylePreview,
  artistStylePreviewPage,
  discoverSimilarArtists,
  clearArtistLabModels,
  loadPopularArtistRanking,
  loadPopularArtistPool,
  pickArtistLabTarget,
  scoreArtistLabImages,
  searchArtistTags,
} from "./ipc/artist-lab";
import { createArtistPoolSyncManager } from "./ipc/artist-pool-sync";
import { createArtistCatalogService } from "./ipc/artist-catalog-service";
import { createSelectedArtistPoolManager, createArtistPoolTotalService } from "./ipc/artist-pool-selected";
import {
  ARTIST_FAVORITE_COLLECTIONS,
  loadArtistFavoriteLibrary,
  saveArtistFavoriteCollection,
  type ArtistFavoriteCollectionName,
} from "./ipc/artist-favorites";
import {
  loadPromptCodexCache,
  loadBundledPromptCodex,
  updatePromptCodex,
} from "./ipc/prompt-codex";
import {
  loadMetadataSnapshotFile,
  readMetadataSnapshotFromPath,
  saveMetadataSnapshotFile,
  saveMetadataSnapshotFromPath,
} from "./ipc/metadata-snapshot";
import {
  createReferencePresetGroup,
  deleteReferencePresetGroup,
  deleteReferencePreset,
  exportReferencePresets,
  importReferencePresets,
  listReferencePresets,
  moveReferencePresetToGroup,
  readReferencePreset,
  saveReferencePreset,
} from "./ipc/reference-presets";
import {
  deleteStylePromptPresetImage,
  deleteStylePromptPresetImages,
  copyStylePromptPreviewImages,
  importStylePromptPresetImages,
  reconcileStylePromptPreviewImages,
} from "./ipc/style-preset-images";
import {
  exportDataBackup,
  getDataBackupStatus,
  importDataBackup,
  inspectDataBackup,
  openBackupDirectory,
  runAutomaticBackup,
  selectBackupDirectory,
} from "./ipc/data-backup";
import type {
  AnlasQuoteRequest,
  AugmentOptions,
  BatchExportFile,
  BatchRedrawRequest,
  ComicConsistencyRequest,
  ComicConvertRequest,
  ComicGeneratePanelRequest,
  TagComicExportZipRequest,
  TagComicGenerateRequest,
  TagComicReferenceImportRequest,
  DirectorTool,
  DataBackupExportRequest,
  DataBackupImportRequest,
  GenerationPreviewEvent,
  GenerateExtras,
  I2IParams,
  MetadataSnapshotPayload,
  NAIInpaintModel,
  StylePromptPreviewImage,
  UpscaleScale,
  TextToolHistoryItem,
  ResourceDatabaseId,
} from "../src/types";
import {
  addTextToolHistoryItem,
  clearToken,
  clearTextToolHistory,
  completeSetup,
  flushPendingStoreWrites,
  getAccountSummary,
  getReversePromptTemplateDefaults,
  getSetting,
  getSettings,
  getTextToolHistory,
  pruneMissingHistoryItem,
  recoverMissingHistoryItem,
  restoreConvertedWebpHistory,
  pruneMissingReverseHistoryItem,
  readStore,
  removeTextToolHistoryItem,
  setSetting,
} from "./ipc/store";
import {
  assignHistoryGroup,
  createGroup,
  deleteHistoryItem,
  deleteHistoryItems,
  exportFiles,
  exportGroup,
  listHistory,
  listHistoryDates,
  listHistoryGroups,
  openTarget,
  removeGroup,
  renameGroup,
  renameHistoryItem,
  selectOutputDir,
} from "./ipc/storage";
import { checkUpdate } from "./ipc/update";
import {
  downloadUpdate,
  installUpdate,
  wireAutoUpdater,
} from "./ipc/auto-update";
import { isPortableBuild } from "./ipc/app-mode";
import {
  configureSystemProxyResolver,
  refreshSystemProxy,
} from "./ipc/proxy";
import {
  installGlobalLogging,
  getLogInfo,
  selectLogDir,
  openLogFile,
  openLogDir,
  readRecentLog,
} from "./ipc/logger";
import {
  createAgentConversation,
  setAgentConversationArchived,
  setStudioConversationOptions,
  deleteAgentAttachment,
  deleteAgentConversation,
  deleteAgentMemory,
  deleteAgentSkill,
  importAgentFiles,
  importAgentFileData,
  importStudioPresetFiles,
  exportAgentAttachment,
  readAgentWorkspace,
  renameAgentConversation,
  saveTavernWorkspace,
  selectAgentConversation,
  upsertAgentMemory,
  upsertAgentSkill,
} from "./ipc/agent-store";
import {
  abortAgentMessage,
  compactAgentConversation,
  getAgentPendingQuestions,
  respondAgentQuestion,
  getAgentPendingPermissions,
  getAgentRuntimeStatus,
  hasActiveAgentRequests,
  respondAgentPermission,
  restartAgentRuntime,
  sendAgentMessage,
  setAgentEventSink,
  stopAgentRuntime,
  generateTavernImage,
} from "./ipc/agent-runtime";
import { discoverAgentModels } from "./ipc/agent-model-discovery";
import { getAgentWorkspaceLocation, openAgentWorkspaceDirectory } from "./ipc/agent-workspace-location";
import { exportTavernCard, importTavernCards, importTavernVisualAsset } from "./ipc/tavern-card";
import type {
  AgentMemory,
  AgentProviderProbe,
  AgentSendRequest,
  AgentSkill,
  AgentWorkspaceData,
  TavernCardExportRequest,
  TavernImageRequest,
} from "../src/agent/types";

// Launching the app while it's already running should focus the existing
// window, not spawn a second process fighting over the same userData store.
const uiCapturePath = process.env.NAI_UI_CAPTURE_PATH?.trim();
const uiCaptureUserData = process.env.NAI_UI_CAPTURE_USER_DATA?.trim();
const normalizedUiCapturePath = uiCapturePath?.replaceAll("\\", "/").toLowerCase() ?? "";
if (uiCaptureUserData) {
  // Isolated QA profile: keep every default user-data destination (output,
  // backups, favorites, downloads) inside the sandbox so acceptance runs can
  // never touch the real Pictures/Documents libraries.
  const sandboxRoot = path.resolve(uiCaptureUserData);
  app.setPath("userData", sandboxRoot);
  for (const name of ["pictures", "documents", "desktop", "downloads"] as const) {
    const target = path.join(sandboxRoot, "sandbox-home", name);
    try { fs.mkdirSync(target, { recursive: true }); app.setPath(name, target); } catch { /* keep isolated userData */ }
  }
}
else pinUserDataAndMigrate();
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let mainWindow: BrowserWindow | null = null;
let acceptCloseChoice: ((requestId: unknown) => boolean) | undefined;
let windowTray: Tray | null = null;
let quittingMainWindow = false;
let windowTrayForSession = false;

function disposeWindowTray() {
  const tray = windowTray;
  windowTray = null;
  if (tray && !tray.isDestroyed()) tray.destroy();
}

function revealMainWindow() {
  const win = mainWindow;
  if (!win || win.isDestroyed() || quittingMainWindow) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function mainWindowIconPath() {
  return path.join(__dirname, isDev ? "../../public/icon.png" : "../../dist/icon.png");
}

function syncWindowTray(refreshMenu = false, showForThisClose = false): boolean {
  if (process.platform !== "win32" || uiCapturePath || quittingMainWindow || !mainWindow || mainWindow.isDestroyed()) return false;
  try {
    const closeToTray = getSetting("closeToTray");
    if (closeToTray !== true && !showForThisClose && !(closeToTray == null && windowTrayForSession)) {
      // A preference change must not leave a hidden window without a way back.
      if (windowTray && !mainWindow.isVisible()) revealMainWindow();
      disposeWindowTray();
      return false;
    }
    if (!windowTray || windowTray.isDestroyed()) {
      const icon = nativeImage.createFromPath(mainWindowIconPath());
      if (icon.isEmpty()) return false;
      windowTray = new Tray(icon);
      windowTray.setToolTip("Langbai NovelAI Studio");
      windowTray.on("click", revealMainWindow);
      refreshMenu = true;
    }
    if (refreshMenu) {
      const text = windowTrayText(getSetting("language"));
      windowTray.setContextMenu(Menu.buildFromTemplate([
        { label: text.open, click: revealMainWindow },
        { label: text.quit, click: () => app.quit() },
      ]));
    }
    return true;
  } catch (error) {
    if (windowTray && !mainWindow.isVisible()) revealMainWindow();
    disposeWindowTray();
    console.warn("[window-tray] Unable to display tray icon; using normal close.", error);
    return false;
  }
}

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

let relayImportNotice:RelayImportNotice|undefined;
const relayLinks=createRelayLinkInbox({
  markSeen:digest=>relayCodeJournal(path.join(app.getPath('userData'),'relay-import-seen-v1.json'))(digest),
  save:input=>importRelayAccount(input,()=>hasActiveAgentRequests()||comfyHasActiveJobs()||harnessNeedsExitConfirmation()||detectiveStatus().running,refreshStoredAccount),
  notify:notice=>{relayImportNotice=notice;if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('naiAccounts:relayImportNotice',notice);},
});
wireRelayLinkEvents(app,process.argv,url=>relayLinks.receive(url),revealMainWindow);

/**
 * Right-click context menu for text fields: 剪切 / 复制 / 粘贴 / 全选. Electron
 * ships no default editing menu, so we build one per right-click based on what's
 * available (editable field, current selection, clipboard text).
 */
function attachEditContextMenu(win: BrowserWindow) {
  win.webContents.on("context-menu", (_event, params) => {
    const { isEditable, editFlags } = params;
    const hasSelection = params.selectionText.trim().length > 0;
    const location = params.mediaType === "image" ? openFileLocationContextMenuItem(params.srcURL, win) : null;
    if (location && params.hasImageContents) {
      const language = getSettings().language;
      const labels: Record<string, string> = {"zh-CN":"复制图片", "zh-TW":"複製圖片", "ja-JP":"画像をコピー", "ko-KR":"이미지 복사"};
      Menu.buildFromTemplate([{label: labels[language] ?? "Copy image",
        click: () => {
          if(win.isDestroyed())return;
          if(!getSettings().copyImageMetadata){
            void copyImageWithMetadata(params.srcURL,false).then(result=>{
              if(win.isDestroyed())return;
              const notices:Record<string,string[]>={
                'zh-CN':['已复制图片（已强力清除原数据）','复制图片失败；未写入未经清理的原图'],
                'zh-TW':['已複製圖片（已強力清除原資料）','複製圖片失敗；未寫入未清理的原圖'],
                'ja-JP':['画像をコピーしました（元データを強力に除去）','画像をコピーできませんでした。未処理の元画像はコピーしていません'],
                'ko-KR':['이미지 복사 완료 (원본 데이터 강력 제거)','이미지 복사 실패; 정리되지 않은 원본은 복사하지 않았습니다'],
              };
              const text=notices[language]??['Image copied (embedded data strongly removed)','Copy failed; no uncleaned original was copied'];
              win.webContents.send('image-copy:notice',text[result.status==='copied'?0:1]);
            });
            return;
          }
          void copyImageWithMetadata(params.srcURL).then(result=>{
            if(win.isDestroyed())return;
            if(result.status!=='copied')win.webContents.copyImageAt(params.x,params.y);
            const notices:Record<string,string[]>={
              'zh-CN':['已复制原始 PNG（保留原数据）','已复制图片；此来源无法保留原数据'],
              'zh-TW':['已複製原始 PNG（保留原資料）','已複製圖片；此來源無法保留原資料'],
              'ja-JP':['元の PNG をコピーしました（元データを保持）','画像をコピーしました。元データは保持できません'],
              'ko-KR':['원본 PNG 복사 완료 (원본 데이터 유지)','이미지 복사 완료; 원본 데이터는 유지되지 않습니다'],
            };
            const text=notices[language]??['Original PNG copied (metadata preserved)','Image copied; original metadata could not be retained'];
            win.webContents.send('image-copy:notice',text[result.status==='copied'?0:1]);
          });
        },
      }, favoriteContextMenuItem(params.srcURL, win), imageParametersContextMenuItem(params.srcURL, win), location]).popup({window: win});
      return;
    }
    if (!isEditable && !hasSelection) {
      // A moved image may have lost its decoded contents but still have an authorized URL.
      if (location?.enabled) Menu.buildFromTemplate([location]).popup({ window: win });
      return;
    }
    const template: Electron.MenuItemConstructorOptions[] = [];
    if (isEditable) {
      template.push({ label: "剪切", role: "cut", enabled: editFlags.canCut });
    }
    template.push({ label: "复制", role: "copy", enabled: editFlags.canCopy });
    if (isEditable) {
      template.push({
        label: "粘贴",
        role: "paste",
        enabled: editFlags.canPaste,
      });
    }
    template.push({ type: "separator" }, { label: "全选", role: "selectAll" });
    Menu.buildFromTemplate(template).popup({ window: win });
  });
}

function pinUserDataAndMigrate() {
  const appData = app.getPath("appData");
  const stableDir = path.join(appData, STABLE_USER_DATA_DIR);
  try {
    fs.mkdirSync(stableDir, {recursive: true});
    app.setPath("userData", stableDir);
    migrateLegacyUserDataStore({
      appData,
      stableDir,
      legacyDirs: LEGACY_USER_DATA_DIRS,
      storeFile: STORE_FILE_NAME,
    });
  } catch {
    // Non-fatal: fall back to whatever userData Electron resolved.
  }
}

import { wireSystemBack } from "./system-navigation";
import {watchRendererStartup,startupFailureText} from './renderer-startup';

function createWindow() {
  const iconPath = mainWindowIconPath();

  mainWindow = new BrowserWindow({
    width: normalizedUiCapturePath.includes("/compact/") ? 1120 : 1385,
    height: normalizedUiCapturePath.includes("/compact/") ? 760 : 900,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    frame: false,
    backgroundColor: (() => { const t = getSettings().theme; return t === "dark" || (t === "system" && nativeTheme.shouldUseDarkColors) ? "#111212" : "#f3f4f1"; })(),
    title: "Langbai NovelAI Studio",
    icon: iconPath,
    webPreferences: {
      // Capture mode has no visible window: keep rAF/virtualized lists painting.
      // Otherwise screenshots can falsely show an empty conversation mid-transition.
      offscreen: Boolean(uiCapturePath),
      backgroundThrottling: !uiCapturePath,
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      // Disable the native spellchecker so prompts (English Danbooru tags)
      // don't get red squiggly underlines.
      spellcheck: false,
    },
  });

  attachEditContextMenu(mainWindow);
  wireSystemBack(mainWindow);
  const startupWindow=mainWindow;
  let startupPrompt=false;
  const startup=watchRendererStartup({onProblem:reason=>{
    console.warn('[startup] renderer not ready:',reason);
    if(uiCapturePath||startupWindow.isDestroyed()||startupPrompt)return;
    startupPrompt=true;startupWindow.show();
    const text=startupFailureText(getSettings().language);
    void dialog.showMessageBox(startupWindow,{type:'warning',title:text.title,message:text.message,detail:text.detail,
      buttons:[text.retry,text.wait],defaultId:1,cancelId:1,noLink:true}).then(result=>{
      if(result.response===0&&!startupWindow.isDestroyed()&&!startup.isReady()&&startup.retry())startupWindow.webContents.reload();
    }).catch(()=>{/* No forced reload or destructive recovery. */}).finally(()=>{startupPrompt=false;});
  }});
  let closeChoiceRendererReady = false;
  let closeChoiceId = 0;
  type CloseChoiceResult = { response: number; checkboxChecked: boolean };
  acceptCloseChoice = (requestId) => {
    if (requestId !== closeChoiceId || !finishRendererCloseChoice || !closeChoiceAckTimer) return false;
    clearTimeout(closeChoiceAckTimer);
    closeChoiceAckTimer = undefined;
    return true;
  };
  let finishRendererCloseChoice: ((result: CloseChoiceResult) => void) | undefined;
  const cancelRendererCloseChoice = () => finishRendererCloseChoice?.({ response: 2, checkboxChecked: false });
  startupWindow.webContents.on('ipc-message', (event, channel, requestId, action, remember) => {
    if (event.senderFrame !== startupWindow.webContents.mainFrame) return;
    if (channel === 'window:renderer-ready') {
      startup.ready();
      closeChoiceRendererReady = true;
    }
    if (requestId !== closeChoiceId || !finishRendererCloseChoice) return;
    if (channel === 'window:close-choice-result' &&
        (action === 'tray' || action === 'quit' || action === 'cancel') && typeof remember === 'boolean') {
      finishRendererCloseChoice({ response: action === 'tray' ? 0 : action === 'quit' ? 1 : 2, checkboxChecked: remember });
    }
  });
  const startupWebContentsId = startupWindow.webContents.id;
  startupWindow.webContents.on('did-start-loading', () => {
    closeChoiceRendererReady = false;
    cancelRendererCloseChoice();
    releaseVibePins({ senderId: startupWebContentsId });
  });
  startupWindow.webContents.on('render-process-gone', (_event, details) => {
    closeChoiceRendererReady = false;
    cancelRendererCloseChoice();
    releaseVibePins({ senderId: startupWebContentsId });
    startup.fail(details.reason);
  });
  startupWindow.webContents.on('destroyed', () => {
    releaseVibePins({ senderId: startupWebContentsId });
  });
  startupWindow.webContents.on('unresponsive', () => { cancelRendererCloseChoice(); startup.fail('unresponsive'); });
  startupWindow.once('closed', () => { acceptCloseChoice = undefined; cancelRendererCloseChoice(); startup.dispose(); });
  mainWindow.webContents.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    startup.fail('load-failed');
    mainWindow?.show();
  });

  // Defense in depth: the app never needs to navigate this window away from
  // its own bundled UI, or open a second BrowserWindow. External links
  // already go through the dedicated window:openExternal IPC channel (which
  // validates http/https itself) — closing these off means a future XSS or
  // malicious-content bug can't escalate into loading an arbitrary remote
  // page inside the app (with its Electron API surface) or spawning one.
  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    const current = mainWindow?.webContents.getURL();
    if (current && targetUrl !== current) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  mainWindow.once("ready-to-show", () => {
    if (!uiCapturePath) mainWindow?.show();
    syncWindowTray();
  });

  if (uiCapturePath) {
    mainWindow.webContents.once("did-finish-load", () => {
      setTimeout(async () => {
        try {
          await mainWindow?.webContents.executeJavaScript(`(() => {
            const skip = [...document.querySelectorAll('button')].find((button) =>
              (button.textContent || '').includes('跳过向导'));
            if (skip) skip.click();
          })()`);
          await new Promise((resolve) => setTimeout(resolve, 1200));
          await new Promise((resolve) => setTimeout(resolve, 450));
          if (normalizedUiCapturePath.includes("/dark/")) {
            await mainWindow?.webContents.executeJavaScript(
              "document.documentElement.classList.add('theme-dark')",
            );
          }
          if (normalizedUiCapturePath.includes("settings-") && normalizedUiCapturePath.includes("-bottom")) {
            const scrollSettingsBottom = () => mainWindow?.webContents.executeJavaScript(`new Promise((resolve) => {
              const startedAt = Date.now();
              const scrollSettings = () => {
                const content = document.querySelector('.settings-content');
                if (content) {
                  const target = content.querySelector('.settings-form')?.lastElementChild;
                  target?.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'instant' });
                  content.scrollTop = content.scrollHeight;
                  content.getBoundingClientRect();
                  resolve(true);
                  return;
                }
                if (Date.now() - startedAt > 2500) {
                  resolve(false);
                  return;
                }
                setTimeout(scrollSettings, 80);
              };
              scrollSettings();
            })`);
            await scrollSettingsBottom();
            await new Promise((resolve) => setTimeout(resolve, 450));
            await scrollSettingsBottom();
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          if (normalizedUiCapturePath.includes("random-artist-params")) {
            const revealRandomParameters = () => mainWindow?.webContents.executeJavaScript(`(() => {
              const target = document.querySelector('.random-generation-settings');
              const scroller = document.querySelector('.random-artist-lab');
              if (!target || !scroller) return false;
              scroller.scrollTop = Math.max(0, target.offsetTop - 16);
              target.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
              scroller.scrollTop = Math.max(0, scroller.scrollTop - 16);
              return true;
            })()`);
            // The popularity pool resolves asynchronously and can relayout the
            // page once. Reveal twice so the evidence screenshot always shows
            // the actual parameter editor rather than the page header.
            await revealRandomParameters();
            await new Promise((resolve) => setTimeout(resolve, 450));
            await revealRandomParameters();
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          if (normalizedUiCapturePath.includes("agent-reasoning")) {
            await mainWindow?.webContents.executeJavaScript(`(() => {
              const chips = [...document.querySelectorAll('.tavern-tool-chip')];
              const trigger = chips.find((button) =>
                (button.textContent || '').includes('推理强度')) || chips.find((button) =>
                !button.classList.contains('is-command') && !button.classList.contains('is-secondary') &&
                (button.textContent || '').includes('自动'));
              window.__agentReasoningCapture = {
                chipCount: chips.length,
                found: Boolean(trigger),
                disabled: Boolean(trigger?.disabled),
                text: String(trigger?.textContent || '').trim(),
              };
              if (!trigger || trigger.disabled) return false;
              trigger.focus();
              trigger.click();
              return true;
            })()`);
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
          const audit = await mainWindow?.webContents.executeJavaScript(`(() => {
            const visible = (element) => {
              const style = getComputedStyle(element);
              const rect = element.getBoundingClientRect();
              return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0 && rect.width > 0 && rect.height > 0;
            };
            const describe = (element) => ({
              tag: element.tagName.toLowerCase(),
              className: String(element.className || '').slice(0, 180),
              text: String(element.getAttribute('aria-label') || element.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 120),
            });
            const hasHorizontalScroller = (element) => {
              let parent = element.parentElement;
              while (parent) {
                if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) return true;
                parent = parent.parentElement;
              }
              return false;
            };
            const viewportOverflow = [...document.querySelectorAll('button, input, select, textarea, [role="button"]')]
              .filter(visible)
              .filter((element) => {
                const rect = element.getBoundingClientRect();
                if (rect.bottom <= 0 || rect.top >= innerHeight) return false;
                return !hasHorizontalScroller(element) && (rect.left < -1 || rect.right > innerWidth + 1);
              })
              .map(describe);
            const contentOverflow = [...document.querySelectorAll('button, label, .btn, .menu-action, .tab-bar button, .reference-catalog-select')]
              .filter(visible)
              .filter((element) => {
                const style = getComputedStyle(element);
                return element.scrollWidth > element.clientWidth + 2 && !['auto', 'scroll'].includes(style.overflowX);
              })
              .map(describe);
            const iconOverflow = [...document.querySelectorAll('.ui-icon')]
              .filter(visible)
              .flatMap((icon) => {
                const container = icon.closest('.btn-icon, .tab-icon, .reference-catalog-cloud-mark, .reference-catalog-series-icon, button');
                if (!container || !visible(container)) return [];
                const ir = icon.getBoundingClientRect();
                const cr = container.getBoundingClientRect();
                return ir.left < cr.left - 1 || ir.right > cr.right + 1 || ir.top < cr.top - 1 || ir.bottom > cr.bottom + 1
                  ? [{ icon: describe(icon), container: describe(container) }]
                  : [];
              });
            const iconMisalignment = [...document.querySelectorAll('button .ui-icon, .btn .ui-icon')]
              .filter(visible)
              .flatMap((icon) => {
                const container = icon.closest('button, .btn');
                if (!container || !visible(container) || !(container.textContent || '').trim()) return [];
                // Large empty-state/drop-zone buttons deliberately stack an
                // icon above multiple text rows; they are not inline controls.
                if (container.getBoundingClientRect().height > 58) return [];
                const ir = icon.getBoundingClientRect();
                const cr = container.getBoundingClientRect();
                const deltaY = Math.abs((ir.top + ir.height / 2) - (cr.top + cr.height / 2));
                return deltaY > 2.5 ? [{ icon: describe(icon), container: describe(container), deltaY: Number(deltaY.toFixed(2)) }] : [];
              });
            const textMisalignment = [...document.querySelectorAll('button, .btn')]
              .filter(visible)
              .flatMap((element) => {
                if (element.getBoundingClientRect().height > 58) return [];
                const style = getComputedStyle(element);
                // Inspector destinations deliberately stack icon and label.
                // Their text is not expected to share the button's vertical
                // midpoint like an inline action.
                if (style.display === 'grid' || style.flexDirection === 'column') return [];
                const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
                const rects = [];
                let node;
                while ((node = walker.nextNode())) {
                  if (!node.textContent?.trim()) continue;
                  const range = document.createRange();
                  range.selectNodeContents(node);
                  const rect = range.getBoundingClientRect();
                  if (rect.width > 0 && rect.height > 0) rects.push(rect);
                }
                if (!rects.length) return [];
                const top = Math.min(...rects.map((rect) => rect.top));
                const bottom = Math.max(...rects.map((rect) => rect.bottom));
                const cr = element.getBoundingClientRect();
                const deltaY = Math.abs((top + bottom) / 2 - (cr.top + cr.height / 2));
                return deltaY > 3 ? [{ element: describe(element), deltaY: Number(deltaY.toFixed(2)) }] : [];
              });
            const duplicateArrowRisk = [...document.querySelectorAll('select')]
              .filter(visible)
              .filter((element) => getComputedStyle(element).appearance !== 'none' && Boolean(element.closest('.reference-catalog-select')))
              .map(describe);
            const openSelectMenus = [...document.querySelectorAll('.select-menu-popover')]
              .filter(visible)
              .map((element) => ({ ...describe(element), optionCount: element.querySelectorAll('[role="option"]').length }));
            const randomArtistDetails = [...document.querySelectorAll('.random-generation-settings, .artist-weight-tuner')]
              .map((element) => {
                const style = getComputedStyle(element);
                const rect = element.getBoundingClientRect();
                return { ...describe(element), open: Boolean(element.open), scrollHeight: element.scrollHeight, clientHeight: element.clientHeight, rect: { top: rect.top, bottom: rect.bottom, height: rect.height }, display: style.display, height: style.height, maxHeight: style.maxHeight, overflow: style.overflow };
              });
            const settingsScroll = [...document.querySelectorAll('.settings-content')]
              .map((element) => ({ scrollTop: element.scrollTop, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
            const galleryImageStates = [...document.querySelectorAll('.aitag-card-image')]
              .slice(0, 12)
              .map((element) => {
                const image = element.querySelector('img');
                return image
                  ? { hasImage: true, complete: image.complete, naturalWidth: image.naturalWidth, src: image.currentSrc || image.src }
                  : { hasImage: false, text: String(element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80) };
              });
            const composerPopovers = [...document.querySelectorAll('.tavern-composer-popover')]
              .filter(visible)
              .map((element) => {
                const rect = element.getBoundingClientRect();
                const centerX = rect.left + rect.width / 2;
                const centerY = rect.top + rect.height / 2;
                const style = getComputedStyle(element);
                const ancestors = [];
                let parent = element.parentElement;
                while (parent && ancestors.length < 8) {
                  const parentStyle = getComputedStyle(parent);
                  ancestors.push({
                    ...describe(parent),
                    overflow: parentStyle.overflow,
                    overflowX: parentStyle.overflowX,
                    overflowY: parentStyle.overflowY,
                    position: parentStyle.position,
                    zIndex: parentStyle.zIndex,
                  });
                  parent = parent.parentElement;
                }
                return {
                  ...describe(element),
                  rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
                  style: { display: style.display, visibility: style.visibility, opacity: style.opacity, position: style.position, zIndex: style.zIndex, backgroundColor: style.backgroundColor },
                  topAtCenter: document.elementsFromPoint(centerX, centerY).slice(0, 8).map(describe),
                  ancestors,
                };
              });
            return { viewport: { width: innerWidth, height: innerHeight }, viewportOverflow, contentOverflow, iconOverflow, iconMisalignment, textMisalignment, duplicateArrowRisk, openSelectMenus, randomArtistDetails, settingsScroll, galleryImageStates, composerPopovers, agentReasoningCapture: window.__agentReasoningCapture ?? null };
          })()`);
          const image = await mainWindow?.webContents.capturePage();
          if (image) {
            const target = path.resolve(uiCapturePath);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, image.toPNG());
            fs.writeFileSync(`${target}.audit.json`, JSON.stringify(audit, null, 2));
          }
        } finally {
          app.quit();
        }
      }, 5000);
    });
  }

  let choosingCloseAction = false;
  let closeChoiceAckTimer: ReturnType<typeof setTimeout> | undefined;
  function askHowToClose(text: ReturnType<typeof windowTrayText>): Promise<CloseChoiceResult> {
    const nativeFallback = () => dialog.showMessageBox(startupWindow, {
      type: "question", title: text.closeTitle, message: text.closeTitle, detail: text.closeDetail,
      buttons: [text.hide, text.quit, text.cancel], defaultId: 0, cancelId: 2,
      checkboxLabel: text.remember, checkboxChecked: false, noLink: true,
    });
    if (!closeChoiceRendererReady) return nativeFallback();
    return new Promise(resolve => {
      const requestId = ++closeChoiceId;
      finishRendererCloseChoice = (result) => {
        if (closeChoiceAckTimer) clearTimeout(closeChoiceAckTimer);
        closeChoiceAckTimer = undefined;
        finishRendererCloseChoice = undefined;
        resolve(result);
      };
      // Never open a second prompt or quit automatically if the renderer cannot show it.
      closeChoiceAckTimer = setTimeout(() => {
        closeChoiceRendererReady = false;
        cancelRendererCloseChoice();
      }, 2500);
      startupWindow.webContents.send("window:close-choice-request", requestId, getSetting("language"));
    });
  }
  mainWindow.on("close", (event) => {
    if (process.platform === "win32" && !uiCapturePath && !quittingMainWindow) {
      const choice = getSetting("closeToTray");
      if (choice === true && syncWindowTray()) {
        event.preventDefault();
        startupWindow.hide();
        return;
      }
      if (choice == null) {
        event.preventDefault();
        if (choosingCloseAction) return;
        choosingCloseAction = true;
        const text = windowTrayText(getSetting("language"));
        void askHowToClose(text).then(async ({ response, checkboxChecked }) => {
          if (quittingMainWindow || startupWindow.isDestroyed() || (response !== 0 && response !== 1)) return;
          if (response === 0 && !syncWindowTray(false, true)) {
            if (closeChoiceRendererReady) startupWindow.webContents.send("window:close-tray-unavailable", text.trayUnavailable);
            else await dialog.showMessageBox(startupWindow, { type: "warning", title: text.closeTitle, message: text.trayUnavailable });
            return;
          }
          if (checkboxChecked) {
            try { setSetting("closeToTray", response === 0); }
            catch (error) { console.warn("[window-tray] Unable to remember close action.", error); }
          }
          if (response === 0) {
            windowTrayForSession = true;
            startupWindow.hide();
          } else {
            app.quit();
          }
        }).catch(error => console.warn("[window-tray] Unable to ask how to close.", error))
          .finally(() => { choosingCloseAction = false; });
        return;
      }
    }
    if (!harnessNeedsExitConfirmation()) return;
    event.preventDefault();
    void confirmHarnessExit(mainWindow).then(confirmed => { if (confirmed) mainWindow?.close(); });
  });

  mainWindow.on("closed", () => {
    windowTrayForSession = false;
    disposeWindowTray();
    mainWindow = null;
  });

  if (isDev) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL!);
  } else {
    const captureTheme = normalizedUiCapturePath.includes("/dark/")
      ? "dark"
      : "light";
    const captureTab = [
      ["01-generate", "generate"],
      ["02-inpaint", "inpaint"],
      ["03-upscale", "upscale"],
      ["04-postprocess", "postprocess"],
      ["05-inspect", "inspect"],
      ["05-reverse", "inspect"],
      ["06-convert", "convert"],
      ["07-metadata", "metadata"],
      ["08-tools", "tools"],
      ["09-reference-presets", "referencePresets"],
      ["10-online-gallery", "onlineGallery"],
      ["11-agent", "agent"],
      ["12-records", "records"],
      ["11-records", "records"],
      ["09-records", "records"],
      ["10-records", "records"],
    ].find(([needle]) => normalizedUiCapturePath.includes(needle))?.[1];
    const captureSurface = normalizedUiCapturePath.includes("comfyui-local")
      ? "comfyui-local"
      : normalizedUiCapturePath.includes("v5-artist-repair")
      ? "v5ArtistRepair"
      : normalizedUiCapturePath.includes("artist-string-draw")
      ? "artistStringDraw"
      : normalizedUiCapturePath.includes("random-artist")
      ? "randomArtist"
      : normalizedUiCapturePath.includes("opus-inline")
      ? "opusInline"
      : normalizedUiCapturePath.includes("opus-usage")
      ? "opusUsage"
      : normalizedUiCapturePath.includes("reference-modal")
      ? "referenceModal"
      : normalizedUiCapturePath.includes("settings")
        ? "settings"
        : captureTab ?? "referencePresets";
    const captureSettingsSection = [
      "api",
      "storage",
      "ai-reverse",
      "convert-api",
      "templates",
      "prompt",
      "language",
      "appearance",
      "performance",
      "mcp",
      "about",
    ].find((section) => normalizedUiCapturePath.includes(`settings-${section}`));
    const captureCatalogState = normalizedUiCapturePath.includes("series-confirm")
      ? "confirm"
      : normalizedUiCapturePath.includes("series-progress")
        ? "progress"
        : normalizedUiCapturePath.includes("series-failed")
          ? "failed"
          : normalizedUiCapturePath.includes("series-complete")
            ? "complete"
            : normalizedUiCapturePath.includes("catalog-preview")
              ? "preview"
              : normalizedUiCapturePath.includes("series-selected")
                ? "selected"
                : "empty";
    const capturePresetSection = normalizedUiCapturePath.includes("local-presets") ? "local" : "online";
    void mainWindow.loadFile(
      path.join(__dirname, "../../dist/index.html"),
      uiCapturePath
        ? { query: { uiCapture: captureSurface, uiTheme: captureTheme, uiSettingsSection: captureSettingsSection ?? "", uiCatalogState: captureCatalogState, uiPresetSection: capturePresetSection, uiSelectOpen: normalizedUiCapturePath.includes("select-open") ? "1" : "0", uiPresetPicker: normalizedUiCapturePath.includes("preset-picker") ? "1" : "0", uiPresetCreate: normalizedUiCapturePath.includes("preset-create") ? "1" : "0", uiStylePresetOpen: normalizedUiCapturePath.includes("style-preset-menu") || normalizedUiCapturePath.includes("style-preset-images") ? "1" : "0", uiStylePresetActions: normalizedUiCapturePath.includes("style-preset-actions") ? "1" : "0", uiStylePresetImages: normalizedUiCapturePath.includes("style-preset-images") ? "1" : "0" } }
        : undefined,
    );
  }
}

function accountBoundHandle(channel: string, listener: Parameters<typeof ipcMain.handle>[1]) {
  ipcMain.handle(channel, (event, ...args) => {
    ensureNaiAccountsLoaded();
    if (channel !== 'nai:clearToken' && /^(nai:|agent:|tagComic:|comic:|batch)/.test(channel)) return withNaiAccountOperation(async () => {
      if(channel==='agent:generateImage') assertNaiProposalAccount(args[0]?.conversationId,args[0]?.messageId);
      const priorMessageIds=channel==='agent:send' ? new Set(readAgentWorkspace().conversations.find(c=>c.id===args[0]?.conversationId)?.messages.map(m=>m.id) ?? []) : undefined;
      const result=await listener(event,...args);
      if(channel==='agent:send') {
        const conversation=readAgentWorkspace().conversations.find(c=>c.id===args[0]?.conversationId);
        for(const message of conversation?.messages ?? []) if(message.imageProposal?.status==='pending' && !priorMessageIds?.has(message.id)) rememberNaiProposal(conversation!.id,message.id);
      }
      return result;
    });
    return listener(event, ...args);
  });
}
function registerIpc() {
  ipcMain.handle("metadata:officialAsset", (_event, assetId: unknown) => fetchOfficialMetadataAsset(assetId));
  ipcMain.handle("metadata:cancelOfficialAssets", () => cancelOfficialMetadataAssetDownloads());
  registerNaiAccountsIpc();
  ipcMain.handle('naiAccounts:relayImportStatus',()=>relayImportNotice);
  registerImageFavoritesIpc();
  registerCompatibleImageIpc(() => mainWindow);
  registerComfyIpc(() => mainWindow, () => getSettings().outputDir);
  // OpenAI Images edits: billed by the provider, independent of the NovelAI account binding.
  ipcMain.handle("openai:inpaint", (_event, request: import("../src/types").OpenAIInpaintRequest) => openAIInpaintWorkbench(request));
  accountBoundHandle("agent:getWorkspace", () => readAgentWorkspace());
  accountBoundHandle("agent:saveWorkspace", (_event, workspace: AgentWorkspaceData) => saveTavernWorkspace(workspace));
  accountBoundHandle('agent:setStudioOptions',(_event,id:string,patch:Partial<import('../src/agent/workspace-controls').StudioConversationOptions>)=>{
    if(hasActiveAgentRequests())return {ok:false,message:'请先停止智能体任务再修改对话选项。',workspace:readAgentWorkspace()};
    return setStudioConversationOptions(id,patch);
  });
  accountBoundHandle('agent:importStudioResources',(_event,kind:'presets'|'worldbooks'|'characters')=>{
    if(hasActiveAgentRequests())return {ok:false,message:'请先停止智能体任务再导入资源。',workspace:readAgentWorkspace()};
    if(kind==='presets')return importStudioPresetFiles();
    if(kind==='worldbooks'||kind==='characters')return importTavernCards();
    return {ok:false,message:'无效的资源类别。',workspace:readAgentWorkspace()};
  });
  accountBoundHandle("agent:createConversation", (_event, title?: string) => createAgentConversation(title));
  accountBoundHandle("agent:selectConversation", (_event, conversationId: string) => selectAgentConversation(conversationId));
  accountBoundHandle("agent:renameConversation", (_event, conversationId: string, title: string) => renameAgentConversation(conversationId, title));
  accountBoundHandle("agent:setConversationArchived", (_event, conversationId: string, archived: boolean) => {
    if (hasActiveAgentRequests()) return { ok: false, message: "请等待智能体任务结束后再归档或恢复。", workspace: readAgentWorkspace() };
    return setAgentConversationArchived(conversationId, archived);
  });
  accountBoundHandle("agent:deleteConversation", (_event, conversationId: string) => deleteAgentConversation(conversationId));
  accountBoundHandle("agent:importFileData", (_event, conversationId:string,files:unknown) => importAgentFileData(conversationId,files));
  accountBoundHandle("agent:importFiles", (_event, conversationId: string, sourcePaths?: string[]) => importAgentFiles(conversationId, sourcePaths));
  accountBoundHandle("agent:deleteAttachment", (_event, conversationId: string, attachmentId: string) => deleteAgentAttachment(conversationId, attachmentId));
  accountBoundHandle("agent:exportAttachment", (_event, conversationId: string, messageId: string, attachmentId: string) => exportAgentAttachment(conversationId, messageId, attachmentId));
  accountBoundHandle("agent:send", (_event, request: AgentSendRequest) => sendAgentMessage(request));
  accountBoundHandle("agent:generateImage", (_event, request: TavernImageRequest) => generateTavernImage(request));
  accountBoundHandle("agent:importCards", (_event, sourcePaths?: string[]) => importTavernCards(sourcePaths));
  accountBoundHandle("agent:exportCard", (_event, request: TavernCardExportRequest) => exportTavernCard(request));
  accountBoundHandle("agent:importVisual", (_event, kind: "avatar" | "background", sourcePath?: string) => importTavernVisualAsset(kind, sourcePath));
  accountBoundHandle("agent:abort", (_event, conversationId: string) => abortAgentMessage(conversationId));
  accountBoundHandle("agent:compact", (_event, conversationId: string) => compactAgentConversation(conversationId));
  ipcMain.handle("agent:pendingQuestions",()=>getAgentPendingQuestions());
  ipcMain.handle("agent:respondQuestion",(_event,response:import("../src/agent/types").AgentQuestionResponse)=>respondAgentQuestion(response));
  accountBoundHandle("agent:respondPermission", (_event, permissionId: string, response: "once" | "always" | "reject") => respondAgentPermission(permissionId, response));
  accountBoundHandle("agent:upsertSkill", (_event, skill: Partial<AgentSkill> & Pick<AgentSkill, "name" | "instructions">) => upsertAgentSkill(skill));
  accountBoundHandle("agent:deleteSkill", (_event, skillId: string) => deleteAgentSkill(skillId));
  accountBoundHandle("agent:upsertMemory", (_event, memory: Partial<AgentMemory> & Pick<AgentMemory, "title" | "content" | "scope">) => upsertAgentMemory(memory));
  accountBoundHandle("agent:deleteMemory", (_event, memoryId: string) => deleteAgentMemory(memoryId));
  accountBoundHandle("agent:runtimeStatus", () => getAgentRuntimeStatus());
  accountBoundHandle("agent:pendingPermissions", () => getAgentPendingPermissions());
  accountBoundHandle("agent:restartRuntime", () => restartAgentRuntime());
  accountBoundHandle("agent:discoverModels", (_event, probe: AgentProviderProbe) => discoverAgentModels(probe));
  accountBoundHandle("agent:workspaceLocation", () => getAgentWorkspaceLocation());
  accountBoundHandle("agent:openWorkspace", () => openAgentWorkspaceDirectory());
  ipcMain.handle("promptCodex:cache", () => loadPromptCodexCache());
  ipcMain.handle("promptCodex:bundled", () => loadBundledPromptCodex());
  ipcMain.handle("promptCodex:update", () => updatePromptCodex());
  registerArtistLookupIpc();
  ipcMain.handle("artistLab:pickTarget", (_event, sourcePath?: string) => pickArtistLabTarget(sourcePath));
  ipcMain.handle("artistDetective:status", () => detectiveStatus());
ipcMain.handle("artistDetective:downloadStatus", () => detectiveDownloadStatus());
ipcMain.handle("artistDetective:downloadStart", () => detectiveDownloadStart());
ipcMain.handle("artistDetective:downloadVariant", (_event, value) => detectiveDownloadVariant(value));
ipcMain.handle("artistDetective:downloadCancel", () => detectiveDownloadCancel());
ipcMain.handle("artistDetective:downloadDirectory", () => detectiveDownloadDirectory());
  ipcMain.handle("artistDetective:configure", (_event, kind) => detectiveConfigure(kind));
  ipcMain.handle("artistDetective:start", (_event, request) => detectiveStart(request));
  ipcMain.handle("artistDetective:resume", (_event, request) => detectiveResume(request));
  ipcMain.handle("artistDetective:stop", () => detectiveStop());
  ipcMain.handle("artistDetective:openResults", () => detectiveOpenResults());
  ipcMain.handle("artistDetective:outputDirectory", (_event, action) => detectiveOutputDirectory(action));
  ipcMain.handle("artistDetective:openSavedImages", () => detectiveOpenSavedImages());
  ipcMain.handle("artistDetective:verifyRuntime", () => detectiveVerifyRuntime());
  ipcMain.handle("artistDetective:selectModel", (_event, value) => detectiveSelectModel(value));
  ipcMain.handle("artistDetective:clearResults", (_event, request) => detectiveClearResults(request));
  ipcMain.handle(
    "artistLab:searchArtists",
    (_event, query: unknown, limit: unknown) => searchArtistTags(query, limit),
  );
  ipcMain.handle(
    "artistLab:popularArtists",
    async (_event, limit: unknown) =>
      (await loadPopularArtistPool(limit)).items,
  );
  ipcMain.handle(
    "artistLab:popularArtistPool",
    (_event, limit: unknown) => loadPopularArtistPool(limit),
  );
  const artistPoolSync = createArtistPoolSyncManager();
  ipcMain.handle("artistLab:allArtists", async (event, requestId: string) => {
    const owner = event.sender.id;
    const destroyed = () => artistPoolSync.dispose(owner);
    event.sender.once("destroyed", destroyed);
    try {
      return await artistPoolSync.start(owner, requestId, progress => {
        if (!event.sender.isDestroyed()) event.sender.send("artistLab:syncProgress", progress);
      });
    } finally { event.sender.removeListener("destroyed", destroyed); }
  });
  const catalogAppRoot = path.resolve(__dirname,"../..");
  const catalogRoot = catalogAppRoot.endsWith(".asar") ? catalogAppRoot+".unpacked" : catalogAppRoot;
  const catalogService = createArtistCatalogService({
    workerPath:path.join(catalogRoot,"dist-electron/electron/ipc/artist-catalog-worker.js"),
    bundled:path.join(catalogRoot,"dist/artist-catalog/danbooru.bin.gz"),
    current:path.join(app.getPath("userData"),"artist-catalog/current.bin.gz"),
  });
  app.once("before-quit",()=>catalogService.dispose());
  ipcMain.handle("artistLab:catalogSelect",(event,count:unknown,mode:unknown,seed:unknown)=>catalogService.select(event.sender.id,count,mode,seed));
  ipcMain.handle("artistLab:catalogUpdate",async(event,id:string)=>{
    const owner=event.sender.id, destroyed=()=>catalogService.disposeOwner(owner);
    event.sender.once("destroyed",destroyed);
    try{return await catalogService.update(owner,id,progress=>{if(!event.sender.isDestroyed())event.sender.send("artistLab:syncProgress",progress);});}
    finally{event.sender.removeListener("destroyed",destroyed);}
  });
  ipcMain.handle("artistLab:catalogCancel",(event,id:string)=>catalogService.cancel(event.sender.id,id));
  const selectedArtistPool = createSelectedArtistPoolManager();
  const artistPoolTotal = createArtistPoolTotalService();
  ipcMain.handle("artistLab:selectedArtists", async (event, requestId: string, count: unknown) => {
    const owner = event.sender.id;
    const destroyed = () => selectedArtistPool.dispose(owner);
    event.sender.once("destroyed", destroyed);
    try {
      return await selectedArtistPool.start(owner, requestId, count, progress => {
        if (!event.sender.isDestroyed()) event.sender.send("artistLab:syncProgress", progress);
      });
    } finally { event.sender.removeListener("destroyed", destroyed); }
  });
  ipcMain.handle("artistLab:artistTotal", (_event, force: unknown) => artistPoolTotal(force === true));
  ipcMain.handle("artistLab:cancelSync", (event, requestId: string) =>
    selectedArtistPool.cancel(event.sender.id, requestId) || artistPoolSync.cancel(event.sender.id, requestId));
  ipcMain.handle(
    "artistLab:artistRanking",
    (_event, page: unknown, pageSize: unknown, query: unknown, force: unknown) =>
      loadPopularArtistRanking(page, pageSize, query, force),
  );
  ipcMain.handle(
    "artistLab:scoreImages",
    (_event, mode: unknown, targetPath: unknown, candidatePath: unknown) =>
      scoreArtistLabImages(mode, targetPath, candidatePath),
  );
  ipcMain.handle("artistLab:modelStatus", (_event, mode: unknown) =>
    artistLabModelStatus(mode),
  );
  ipcMain.handle(
    "artistLab:discoverSimilar",
    (_event, mode: unknown, targetPath: unknown, offset: unknown, scanCount: unknown, shortlist: unknown, force: unknown) =>
      discoverSimilarArtists(mode, targetPath, offset, scanCount, shortlist, force),
  );
  ipcMain.handle("artistLab:clearModels", () => clearArtistLabModels());
  ipcMain.handle("artistLab:stylePreview", (_event, tag: unknown) =>
    artistStylePreview(tag),
  );
  ipcMain.handle(
    "artistLab:stylePreviewPage",
    (_event, tag: unknown, page: unknown, pageSize: unknown) =>
      artistStylePreviewPage(tag, page, pageSize),
  );
  ipcMain.handle("aitag:config", () => getAitagConfig());
  ipcMain.handle("aitag:search", (_event, request: unknown) =>
    searchAitag(request),
  );
  ipcMain.handle("aitag:search-fresh", (_event, request: unknown) =>
    searchAitagFresh(request),
  );
  ipcMain.handle("aitag:snapshot", () => getAitagSnapshot());
  ipcMain.handle("aitag:work", (_event, id: unknown) => getAitagWork(id));
  ipcMain.handle("aitag:prewarm", (_event, days: unknown) =>
    prewarmAitag(days),
  );
  ipcMain.handle("aitag:clear-data-cache", () => clearAitagDataCache());
  ipcMain.handle("aitag:cache-image", (_event, url: unknown, days: unknown, force: unknown) =>
    cacheAitagImage(url, days, force),
  );
  ipcMain.handle("aitag:cache-stats", () => aitagCacheStats());
  ipcMain.handle("aitag:clear-cache", () => clearAitagCache());
  ipcMain.handle("online-gallery:nax-page", (_event, collection:unknown,page:unknown) => readNaxGallery(collection,page));
  ipcMain.handle("online-gallery:search", (_event, request: unknown) => searchOnlineGallery(request));
  ipcMain.handle("online-gallery:detail", (_event, request: unknown) => getOnlineGalleryDetail(request));
  ipcMain.handle("online-gallery:download-images", (_event, request: unknown) => downloadOnlineGalleryImages(request));
  ipcMain.handle("online-gallery:select-download-dir", () => selectOnlineGalleryDownloadDir());
  ipcMain.handle("online-gallery:clear-data-cache", () => clearOnlineGalleryDataCache());
  ipcMain.handle("online-gallery:cache-image", (_event, source: unknown, url: unknown, days: unknown, force: unknown) =>
    cacheOnlineGalleryImage(source, url, days, force),
  );
  accountBoundHandle("nai:hasToken", async () => {
    const summary = getAccountSummary();
    if (!summary.hasToken) return summary;
    return refreshStoredAccount();
  });
  // Local-only summary (token presence + last cached balance), no network. Used
  // at boot so a slow/blocked NovelAI connection can't delay app startup; the
  // renderer refreshes the live balance via nai:hasToken after the first frame.
  accountBoundHandle("nai:accountCached", () => getAccountSummary());
  accountBoundHandle("nai:verify", (_event, token: string) => verifyToken(token));
  accountBoundHandle("nai:clearToken", () => {
    clearToken();
    return { ok: true };
  });
  accountBoundHandle("nai:quoteAnlas", (event, request: AnlasQuoteRequest) =>
    quoteAnlasCost(request, "display", event.sender.id),
  );
  ipcMain.handle("nai:releaseVibePins", (_event, filter?: { ownerId?: string; runId?: string }) => {
    releaseVibePins(filter);
  });

  accountBoundHandle("nai:generate", (event, params, extras, previewRequestId?: string) => {
    const onPreview = typeof previewRequestId === "string" && previewRequestId
      ? (preview: Omit<GenerationPreviewEvent, "requestId">) => {
          if (event.sender.isDestroyed()) return;
          event.sender.send("nai:generationPreview", {
            ...preview,
            requestId: previewRequestId,
          } satisfies GenerationPreviewEvent);
        }
      : undefined;
    return generateImage(params, extras, { onPreview });
  });
  accountBoundHandle("nai:generateArtistLab", (_event, params, extras, mode) =>
    generateArtistLabImage(params, extras, mode),
  );
  ipcMain.handle("artistLab:promoteFavorite", (_event, item) =>
    promoteArtistLabFavorite(item),
  );
  ipcMain.handle("artistLab:listPromotedFavorites", () =>
    listHistory().filter((item) => (
      item.feature === "artist-lab"
      && typeof item.filePath === "string"
      && path.basename(item.filePath).toLowerCase().startsWith("artist-lab-random")
    )),
  );
  ipcMain.handle("artistLab:loadFavoriteLibrary", () =>
    loadArtistFavoriteLibrary(app.getPath("userData")),
  );
  ipcMain.handle(
    "artistLab:saveFavoriteCollection",
    (_event, collection: unknown, favorites: unknown) => {
      if (!ARTIST_FAVORITE_COLLECTIONS.some((value) => value === collection)) {
        throw new TypeError("Unknown artist favorite collection.");
      }
      return saveArtistFavoriteCollection(
        app.getPath("userData"),
        collection as ArtistFavoriteCollectionName,
        favorites,
      ).then(() => ({ ok: true }));
    },
  );
  ipcMain.handle("artistLab:deleteTemporary", (_event, filePath) =>
    deleteArtistLabTemporary(filePath),
  );
  ipcMain.handle("artistLab:clearTemporary", () => clearArtistLabTemporary());
  accountBoundHandle("nai:generateI2I", (_event, params, i2i: I2IParams, extras, sourcePath?: string) =>
    generateI2I(params, i2i, extras, sourcePath),
  );
  accountBoundHandle("nai:batchRedrawPrepare", (_event, requests: BatchRedrawRequest[]) => prepareBatchImageService(requests));
  accountBoundHandle("nai:batchRedrawCancel", (_event, runId: string) => cancelBatchRedraw(runId));
  accountBoundHandle("nai:redrawImage", (_event, request: BatchRedrawRequest) =>
    withJobOwner('batch',()=>redrawImage(request)),
  );
  accountBoundHandle(
    "nai:inpaint",
    (
      _event,
      params,
      inpaintModel: NAIInpaintModel,
      maskBase64: string,
      strength: number,
      noise: number,
      region?: import('../src/focused-inpaint').InpaintRegion,
      extras?: GenerateExtras, sourceFilePath?:string,
    ) => inpaintImage(params, inpaintModel, maskBase64, strength, noise, region, extras,...(sourceFilePath===undefined?[]:[sourceFilePath])),
  );
    accountBoundHandle("nai:upscale", (_event, scale: UpscaleScale, model: string,sourceFilePath?:string) =>
      upscaleImg(scale, model,sourceFilePath),
    );
  accountBoundHandle(
    "nai:augment",
    (_event, tool: DirectorTool, options: AugmentOptions,sourceFilePath?:string) =>
      augmentImg(tool, options,sourceFilePath),
  );
  accountBoundHandle("agent:readClipboardFiles", () => readAgentClipboardFiles());
  ipcMain.handle("imageInput:readClipboard", () => readClipboardImageFiles());
  ipcMain.handle('image:copyMetadata',(_event,srcURL:string)=>getSettings().copyImageMetadata===true?copyImageWithMetadata(srcURL):{status:'unsupported'});
  ipcMain.handle('image:prepareClipboardPng',(_event,bytes:unknown)=>preparePngForClipboard(bytes));
  ipcMain.handle("imageInput:save", (_event, images: unknown) => savePastedImageFiles(images));
  accountBoundHandle("nai:loadImage", () => loadImageFile());
  accountBoundHandle("nai:loadImageFromPath", (_event, filePath: string) =>
    loadImageFromPath(filePath),
  );
  ipcMain.handle(
    "dialog:pickImageWithMemory",
    (_event, options: import("../src/types").MemoryImagePickerOptions) =>
      pickImageWithMemory({
        slot: options?.slot,
        title: options?.title,
        extensions: options?.extensions,
        owner: mainWindow,
        getSavedDirs: () => getSettings().pickerDirectories,
        saveDir: (slot, dir) => {
          const current = normalizePickerDirectories(getSettings().pickerDirectories);
          if (current[slot] !== dir) setSetting("pickerDirectories", { ...current, [slot]: dir });
        },
      }),
  );
  ipcMain.handle("metadata:saveSnapshot", (_event, payload: MetadataSnapshotPayload) =>
    saveMetadataSnapshotFile(app.getPath("userData"), payload),
  );
  ipcMain.handle("metadata:saveSnapshotFromPath", (_event, filePath: string) =>
    saveMetadataSnapshotFromPath(app.getPath("userData"), filePath),
  );
  ipcMain.handle("metadata:readSnapshotFromPath", (_event, filePath: string) =>
    readMetadataSnapshotFromPath(app.getPath("userData"), filePath),
  );
  ipcMain.handle("metadata:loadSnapshot", () =>
    loadMetadataSnapshotFile(app.getPath("userData")),
  );
  accountBoundHandle("nai:clearWorkbenchImage", () => clearWorkbenchImage());
  accountBoundHandle(
    "nai:reversePrompt",
    (
      _event,
      imageBase64: string,
      mode: string,
      scope?: string,
      hint?: string,
      knownCharacter?: boolean,
      templateVersion?: string,
      skillVersion?: import("../src/types").PromptSkillVersion,
    ) =>
      reversePromptImage(
        imageBase64,
        (mode as "tags" | "natural" | "mixed") ?? "tags",
        scope,
        hint,
        knownCharacter,
        templateVersion === "v4.5" || templateVersion === "v5" ? templateVersion : undefined,
        skillVersion,
      ),
  );
  accountBoundHandle(
    "nai:convertPrompt",
    (_event, text: string, mode: string, knownCharacter?: boolean, templateVersion?: string, assistant?: import("../src/prompt-assistant").PromptEditRequest, skillVersion?: import("../src/types").PromptSkillVersion) =>
      convertPromptText(
        text,
        (mode as "tags" | "natural" | "mixed") ?? "tags",
        knownCharacter,
        templateVersion === "v4.5" || templateVersion === "v5" ? templateVersion : undefined,
        assistant,
        skillVersion,
      ),
  );
  // Text/template operations are independent of the selected NovelAI account.
  ipcMain.handle("comicPrompt:run", (event, request: import("../src/comic/comic-prompt").ComicPromptRequest) => runComicPromptRequest(request,event.sender.id));
  ipcMain.handle("comicPrompt:cancel", (event, requestId:string) => cancelComicPromptRequest(requestId,event.sender.id));
  ipcMain.handle("templateLibrary:get", () => getPromptTemplateLibrary());
  ipcMain.handle("templateLibrary:mutate", (_event, request:import("../shared/template-library").TemplateLibraryMutation) => {const result=mutatePromptTemplateLibrary(request);if(result.ok)setSetting("templateLibraryRevision",result.state.revision);return result;});
  accountBoundHandle(
    "comic:convertPanels",
    (_event, request: ComicConvertRequest) => convertComicPanels(request),
  );
  accountBoundHandle(
    "comic:checkConsistency",
    (_event, request: ComicConsistencyRequest) =>
      checkComicConsistency(request),
  );
  accountBoundHandle(
    "comic:reverseAsset",
    (
      _event,
      imageBase64: string,
      mode: string,
      scope?: string,
      hint?: string,
      knownCharacter?: boolean,
      templateVersion?: import("../src/types").ReversePromptTemplateVersion,
      skillVersion?: import("../src/types").PromptSkillVersion,
    ) =>
      reversePromptImage(
        imageBase64,
        (mode as "tags" | "natural" | "mixed") ?? "tags",
        scope,
        hint,
        knownCharacter,
        templateVersion,
        skillVersion,
      ),
  );
  accountBoundHandle(
    "comic:generatePanel",
    (_event, request: ComicGeneratePanelRequest) => withJobOwner('comic',()=>generateComicPanel(request)),
  );
  accountBoundHandle("tagComic:prepareImageService", (_event, requests: import("../src/types").TagComicGenerateRequest[]) => prepareComicImageService(requests));
  accountBoundHandle("tagComic:cancelGeneration", (_event, runId: string) => cancelTagComicGeneration(runId));
  accountBoundHandle(
    "tagComic:generateCandidate",
    (_event, request: TagComicGenerateRequest) =>
      withJobOwner('comic',()=>generateTagComicCandidate(request)),
  );
  accountBoundHandle(
    "tagComic:importReference",
    (_event, request: TagComicReferenceImportRequest) =>
      importTagComicReference(request),
  );
  accountBoundHandle(
    "tagComic:deleteReference",
    (_event, projectId: string, referenceId: string) =>
      deleteTagComicReference(projectId, referenceId),
  );
  accountBoundHandle(
    "tagComic:exportSelectedZip",
    (_event, request: TagComicExportZipRequest) =>
      exportTagComicSelectedZip(request),
  );
  ipcMain.handle("ai:getLog", () => getAiCallLog());
  ipcMain.handle("ai:clearLog", () => clearAiCallLog());
  accountBoundHandle("nai:listModels", (_event, kind: "reverse" | "convert" | "translate") =>
    listAiModels(kind),
  );
  ipcMain.handle("nai:listMcpTools", () => listConfiguredMcpTools());
  accountBoundHandle("nai:testTagServer", (_event, query: string) =>
    testTagServer(query),
  );
  accountBoundHandle("nai:suggestTags", (_event, model: string, prompt: string) =>
    suggestTags(model, prompt),
  );
  accountBoundHandle(
    "nai:searchTagServer",
    (_event, query: string, limit?: number) => searchTagServer(query, limit),
  );
  accountBoundHandle("nai:danbooruStatus", () => danbooruStatus());
  accountBoundHandle("nai:downloadDanbooru", () => downloadDanbooruTags());
  accountBoundHandle(
    "nai:danbooruBrowse",
    (_event, category: number, offset: number, limit: number) =>
      browseDanbooru(category, offset, limit),
  );
  accountBoundHandle("nai:danbooruSearch", (_event, query: string, limit: number) =>
    searchDanbooru(query, limit),
  );
  accountBoundHandle(
    "nai:artistStyleCatalog",
    (_event, scope: import("../src/types").ArtistStyleCatalogScope, query: string, offset: number, limit: number) =>
      artistStyleCatalog(scope, query, offset, limit),
  );
  ipcMain.handle("tag-pack:browse", (_event, group:unknown,query:unknown,page:unknown,sort?:unknown) => browseMultilingualTags(group,query,page,sort));
  ipcMain.handle("tag-pack:related", (_event, tags:unknown, limit?:unknown) => relatedMultilingualTags(tags,limit) ?? []);
  ipcMain.handle("tag-pack:search", (_event, query: unknown, limit?: number) => typeof query === "string" ? searchMultilingualTags(query,limit) ?? [] : []);
  ipcMain.handle("tag-pack:lookup", (_event, tags: unknown) => Array.isArray(tags) ? lookupMultilingualTags(tags).map(({query: _query, ...row}) => row) : []);
  ipcMain.handle("tag-pack:status", () => multilingualTagStatus());
  ipcMain.handle("tag-pack:install", (_event,lang:unknown,source:unknown) => installMultilingualTagPack(lang,source));
  ipcMain.handle("resource-database:overview", () => getResourceDatabaseOverview());
  ipcMain.handle("resource-database:download", (_event, id: ResourceDatabaseId, confirmReplace?: boolean) =>
    downloadResourceDatabase(id, confirmReplace),
  );
  ipcMain.handle("resource-database:pause", (_event, id: ResourceDatabaseId) =>
    pauseResourceDatabaseDownload(id),
  );
  ipcMain.handle("resource-database:restore-previous", (_event, id: ResourceDatabaseId, confirmed?: boolean) =>
    restorePreviousResourceDatabase(id, confirmed),
  );
  ipcMain.handle("resource-database:open-directory", () => openResourceDatabaseDirectory());
  ipcMain.handle("resource-database:clear-cache", () => clearResourceQueryCache());
  ipcMain.handle("resource-database:related-tags", (_event, tags: string[], limit?: number) =>
    relatedResourceTags(Array.isArray(tags) ? tags : [], limit),
  );
  accountBoundHandle("nai:translate", (_event, text: string, target?: string, sourceLanguage?: string) =>
    translateText(text, target, sourceLanguage),
  );
  accountBoundHandle("nai:cancel", () => cancelGeneration());

  ipcMain.handle(
    "storage:getHistory",
    (_event, date?: string, groupId?: string, forceReconcile?: boolean) => listHistory(date, groupId, forceReconcile === true),
  );
  ipcMain.handle("storage:getHistoryDates", () => listHistoryDates());
  ipcMain.handle("storage:getHistoryGroups", () => listHistoryGroups());
  ipcMain.handle("storage:createGroup", (_event, name: string) =>
    createGroup(name),
  );
  ipcMain.handle("storage:renameGroup", (_event, id: string, name: string) =>
    renameGroup(id, name),
  );
  ipcMain.handle("storage:deleteGroup", (_event, id: string) =>
    removeGroup(id),
  );
  ipcMain.handle("storage:exportGroup", (_event, groupId: string) =>
    exportGroup(groupId),
  );
  ipcMain.handle(
    "storage:exportFiles",
    (_event, files: BatchExportFile[], defaultName?: string) =>
      exportFiles(files, defaultName),
  );
  ipcMain.handle(
    "storage:setHistoryGroup",
    (_event, id: string | string[], groupId?: string) => assignHistoryGroup(id, groupId),
  );
  ipcMain.handle("storage:delete", async (_event, id: string | string[]) => {
    const result = Array.isArray(id) ? await deleteHistoryItems(id) : await deleteHistoryItem(id);
    if (!mainWindow?.isDestroyed()) mainWindow?.webContents.send("agent:event", { kind: "workspace", workspace: readAgentWorkspace() });
    return result;
  });
  ipcMain.handle("storage:pruneMissing", (_event, id: string) =>
    pruneMissingHistoryItem(id),
  );
  ipcMain.handle("storage:recoverMissing", (_event, id: string) =>
    typeof id === "string" && id.length <= 256
      ? recoverMissingHistoryItem(id)
      : { status: "unavailable" },
  );
  ipcMain.handle("storage:restoreConvertedWebp", () => restoreConvertedWebpHistory());
  ipcMain.handle("storage:renameItem", (_event, id: string, name: string) =>
    renameHistoryItem(id, name),
  );
  ipcMain.handle("storage:open", (_event, targetPath: string) =>
    openTarget(targetPath),
  );

  ipcMain.handle("texttool:getConvertHistory", () =>
    getTextToolHistory("convert"),
  );
  ipcMain.handle(
    "texttool:addConvertHistoryItem",
    (_event, item: TextToolHistoryItem) => {
      addTextToolHistoryItem("convert", item);
      return { ok: true };
    },
  );
  ipcMain.handle("texttool:deleteConvertHistoryItem", (_event, id: string) => {
    removeTextToolHistoryItem("convert", id);
    return { ok: true };
  });
  ipcMain.handle("texttool:clearConvertHistory", () => {
    clearTextToolHistory("convert");
    return { ok: true };
  });
  ipcMain.handle("texttool:getReverseHistory", () =>
    getTextToolHistory("reverse"),
  );
  ipcMain.handle(
    "texttool:addReverseHistoryItem",
    (_event, item: TextToolHistoryItem) => {
      addTextToolHistoryItem("reverse", item);
      return { ok: true };
    },
  );
  ipcMain.handle("texttool:deleteReverseHistoryItem", (_event, id: string) => {
    removeTextToolHistoryItem("reverse", id);
    return { ok: true };
  });
  ipcMain.handle("texttool:clearReverseHistory", () => {
    clearTextToolHistory("reverse");
    return { ok: true };
  });
  ipcMain.handle(
    "texttool:pruneMissingReverseHistoryItem",
    (_event, id: string) => pruneMissingReverseHistoryItem(id),
  );
  ipcMain.handle("storage:selectDir", () => selectOutputDir());

  // Native drag-out: drag a generated/history image straight to the desktop,
  // Explorer, Photoshop, a chat window, etc. as a real PNG file. Uses the saved
  // file on disk. Some Windows chat clients reject a drag source whose original
  // file is still being indexed/written or whose path has non-shell-friendly
  // segments, so expose a stable ASCII-named temp copy for the OLE drag session.
  ipcMain.on("image:startDrag", (event, filePathOrUrl: string) => {
    try {
      if (!filePathOrUrl) return;
      const sourcePath = localMediaUrlToPath(filePathOrUrl)
        ?? (filePathOrUrl.startsWith("file://") ? fileURLToPath(filePathOrUrl) : filePathOrUrl);
      const resolvedSource = path.resolve(sourcePath);
      if (!fs.existsSync(resolvedSource) || !fs.statSync(resolvedSource).isFile()) return;
      const dragDirectory = path.join(app.getPath("temp"), "langbai-nai-drag");
      fs.mkdirSync(dragDirectory, { recursive: true });
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      for (const name of fs.readdirSync(dragDirectory)) {
        const candidate = path.join(dragDirectory, name);
        try { if (fs.statSync(candidate).mtimeMs < cutoff) fs.rmSync(candidate, { force: true }); } catch { /* best effort */ }
      }
      const extension = path.extname(resolvedSource).toLowerCase() || ".png";
      const dragPath = path.join(dragDirectory, `langbai-image-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${extension}`);
      fs.copyFileSync(resolvedSource, dragPath);
      const icon = nativeImage.createFromPath(dragPath);
      if (icon.isEmpty()) return; // startDrag throws on an empty icon
      event.sender.startDrag({
        file: dragPath,
        icon: icon.resize({ height: 96 }),
      });
    } catch (error) {
      console.warn("[image:startDrag] failed", error);
    }
  });

  ipcMain.handle("log:getInfo", () => getLogInfo());
  ipcMain.handle("log:selectDir", () => selectLogDir());
  ipcMain.handle("log:openFile", () => openLogFile());
  ipcMain.handle("log:openDir", () => openLogDir());
  ipcMain.handle("log:read", () => readRecentLog());

  ipcMain.handle("settings:get", (_event, key) => getSetting(key));
  ipcMain.handle("settings:set", async (_event, key, value) => {
    const saved = setSetting(key, value);
    if (key === "theme" && mainWindow && !mainWindow.isDestroyed()) {
      const dark = saved === "dark" || (saved === "system" && nativeTheme.shouldUseDarkColors);
      mainWindow.setBackgroundColor(dark ? "#111212" : "#f3f4f1");
    }
    if (key === "closeToTray") windowTrayForSession = false;
    if (key === "closeToTray" || key === "language") syncWindowTray(key === "language");
    if ([
      "proxyMode",
      "proxyUrl",
      "apiBaseUrl",
      "visionApiUrl",
      "convertApiUrl",
      "tagServerUrl",
    ].includes(String(key))) {
      await refreshSystemProxy();
    }
    if (String(key).startsWith("agent")) await stopAgentRuntime(key);
    if (String(key).startsWith("mcpServer")) await syncMcpServer();
    return saved;
  });
  ipcMain.handle("mcp:status", () => mcpStatus);
  ipcMain.handle("mcp:regenerateToken", async () => {
    setSetting("mcpServerToken", crypto.randomBytes(24).toString("hex"));
    await syncMcpServer();
    return mcpStatus;
  });
  ipcMain.handle("settings:getAll", () => getSettings());
  const uiFonts=new UiFontRepository(path.join(app.getPath('userData'),'ui-fonts'));
  const assertFontSender=(event:Electron.IpcMainInvokeEvent)=>{
    if(!mainWindow || event.sender!==mainWindow.webContents || event.senderFrame!==mainWindow.webContents.mainFrame)throw Error('FONT_SENDER');
  };
  ipcMain.handle('uiFonts:list',event=>{assertFontSender(event);return uiFonts.list();});
  ipcMain.handle('uiFonts:read',(event,id:string)=>{assertFontSender(event);return uiFonts.read(id).toString('base64');});
  ipcMain.handle('uiFonts:import',async event=>{
    assertFontSender(event);
    const picked=await dialog.showOpenDialog(mainWindow!,{properties:['openFile'],filters:[{name:'Fonts (TTF / OTF)',extensions:['ttf','otf']}]});
    if(picked.canceled||!picked.filePaths[0])return null;
    assertFontSender(event);return uiFonts.importFile(picked.filePaths[0]);
  });
  ipcMain.handle('uiFonts:remove',(event,id:string)=>{
    assertFontSender(event);
    if(getSettings().uiTypography?.font===id)setSetting('uiTypography',{...getSettings().uiTypography!,font:'default'});
    uiFonts.remove(id);
  });
  ipcMain.handle(
    "stylePreset:importImages",
    (_event, presetId: string, availableSlots: number, dialogTitle?: string) =>
      importStylePromptPresetImages(presetId, availableSlots, dialogTitle),
  );
  ipcMain.handle(
    "stylePreset:deleteImage",
    (_event, presetId: string, imageId: string) =>
      deleteStylePromptPresetImage(presetId, imageId),
  );
  ipcMain.handle("stylePreset:deleteImages", (_event, presetId: string) =>
    deleteStylePromptPresetImages(presetId),
  );
  ipcMain.handle(
    "stylePreset:importImagePaths",
    (_event, sourcePaths: string[], presetId: string, availableSlots: number) =>
      copyStylePromptPreviewImages(sourcePaths, presetId, availableSlots),
  );
  ipcMain.handle(
    "stylePreset:reconcileImages",
    (_event, presetId: string, knownImages: StylePromptPreviewImage[]) =>
      reconcileStylePromptPreviewImages(presetId, knownImages),
  );
  ipcMain.handle("referencePreset:list", () => listReferencePresets());
  ipcMain.handle("referencePreset:save", (_event, request) =>
    saveReferencePreset(request),
  );
  ipcMain.handle("referencePreset:read", (_event, presetId: string) =>
    readReferencePreset(presetId),
  );
  ipcMain.handle("referencePreset:delete", (_event, presetId: string) =>
    deleteReferencePreset(presetId),
  );
  ipcMain.handle("referencePreset:createGroup", (_event, name: string) =>
    createReferencePresetGroup(name),
  );
  ipcMain.handle("referencePreset:deleteGroup", (_event, name: string) =>
    deleteReferencePresetGroup(name),
  );
  ipcMain.handle(
    "referencePreset:moveToGroup",
    (_event, presetId: string, group: string) =>
      moveReferencePresetToGroup(presetId, group),
  );
  ipcMain.handle("referencePreset:import", () => importReferencePresets());
  ipcMain.handle("referencePreset:export", (_event, request) =>
    exportReferencePresets(request),
  );
  ipcMain.handle(
    "referenceCatalog:download",
    async (event, request: { id?: string; urls?: string[] }) => {
      const id = String(request?.id ?? "");
      const allowedHosts = new Set([
        "media.githubusercontent.com",
        "raw.githubusercontent.com",
      ]);
      const urls = [...new Set((request?.urls ?? []).filter((value) => {
        try {
          const parsed = new URL(value);
          return parsed.protocol === "https:" && allowedHosts.has(parsed.hostname);
        } catch {
          return false;
        }
      }))];
      let lastError: unknown;
      for (const url of urls) {
        try {
          const response = await fetch(url, { redirect: "follow" });
          if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
          const total = Number(response.headers.get("content-length")) || 0;
          const reader = response.body.getReader();
          const chunks: Uint8Array[] = [];
          let loaded = 0;
          while (true) {
            const next = await reader.read();
            if (next.done) break;
            if (!next.value) continue;
            chunks.push(next.value);
            loaded += next.value.byteLength;
            if (!event.sender.isDestroyed()) {
              event.sender.send("referenceCatalog:downloadProgress", { id, loaded, total: total || loaded });
            }
          }
          const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
          return { ok: true, base64: bytes.toString("base64"), bytes: bytes.byteLength };
        } catch (error) {
          lastError = error;
        }
      }
      return { ok: false, message: lastError instanceof Error ? lastError.message : "Reference asset unavailable" };
    },
  );
  ipcMain.handle("settings:getReverseDefaults", () =>
    getReversePromptTemplateDefaults(),
  );
  ipcMain.handle("dataBackup:export", (_event, request: DataBackupExportRequest) =>
    exportDataBackup(request),
  );
  ipcMain.handle("dataBackup:listRecoveries", async event => {
    if(event.sender!==mainWindow?.webContents)throw new Error("Unknown backup sender");
    return listPortableRecoveries(app.getPath("userData"));
  });
  ipcMain.handle("dataBackup:openRecovery", async (event,kind,id) => {
    if(event.sender!==mainWindow?.webContents)throw new Error("Unknown backup sender");
    const {directory}=await portableRecoveryPath(app.getPath("userData"),kind,id);
    const error=await shell.openPath(directory);if(error)throw new Error(error);
  });
  ipcMain.handle("dataBackup:activateRecovery", async (event,kind,id) => {
    if(event.sender!==mainWindow?.webContents)throw new Error("Unknown backup sender");
    return activatePortableRecovery(app.getPath("userData"),kind,id);
  });
  ipcMain.handle("dataBackup:inspect", () => inspectDataBackup());
  ipcMain.handle("dataBackup:import", (_event, request: DataBackupImportRequest) =>
    importDataBackup(request),
  );
  ipcMain.handle("dataBackup:status", () => getDataBackupStatus());
  ipcMain.handle("dataBackup:runAutomatic", (_event, workspaceData?: Record<string, string>) =>
    runAutomaticBackup(workspaceData),
  );
  ipcMain.handle("dataBackup:selectDirectory", () => selectBackupDirectory());
  ipcMain.handle("dataBackup:openDirectory", () => openBackupDirectory());
  ipcMain.handle("settings:isFirstRun", () => !getSettings().hasOnboarded);
  ipcMain.handle("settings:completeSetup", () => {
    completeSetup();
    return { ok: true };
  });

  ipcMain.handle("window:minimize", () => mainWindow?.minimize());
  ipcMain.handle("window:maximize", () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle("window:close", () => mainWindow?.close());
  ipcMain.handle("window:close-choice-shown", (event, requestId) => {
    const contents = mainWindow?.webContents;
    return !!contents && event.sender === contents && event.senderFrame === contents.mainFrame &&
      (acceptCloseChoice?.(requestId) ?? false);
  });
  ipcMain.handle("window:openExternal", (_event, url: string) => {
    // Only ever hand http(s) URLs to the OS — never file:, javascript:, or other
    // schemes that a crafted link in the renderer could abuse.
    let parsed: URL;
    try {
      parsed = new URL(String(url));
    } catch {
      return { ok: false };
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:")
      return { ok: false };
    void shell.openExternal(parsed.toString());
    return { ok: true };
  });
  ipcMain.handle("app:checkUpdate", async () => {
    const current = getSettings().updateSource;
    const info = await checkUpdate(current);
    if (!info.error && info.source && info.source !== current) {
      try { setSetting("updateSource", info.source); } catch { /* keep non-fatal */ }
    }
    return info;
  });
  ipcMain.handle("app:isPortable", () => isPortableBuild());
  ipcMain.handle("app:downloadUpdate", async () => {
    const current = getSettings().updateSource;
    const result = await downloadUpdate(current);
    if (result.ok && result.source && result.source !== current) {
      try { setSetting("updateSource", result.source); } catch { /* keep non-fatal */ }
    }
    return result;
  });
  ipcMain.handle("app:installUpdate", () => installUpdate());
}

// ── Local MCP server ─────────────────────────────────────────────────────────
let mcpServer: McpServerHandle | null = null;
let mcpStatus: { running: boolean; port: number; url: string; error: string } = { running: false, port: 0, url: "", error: "" };
let mcpChain: Promise<unknown> = Promise.resolve();
function syncMcpServer() {
  const run = async () => {
    const current = mcpServer;
    mcpServer = null;
    await current?.close().catch(() => undefined);
    const settings = getSettings();
    const port = Math.trunc(Number(settings.mcpServerPort) || 39280);
    if (settings.mcpServerEnabled !== true) { mcpStatus = { running: false, port, url: "", error: "" }; return; }
    try {
      if (settings.credentialIssues?.includes("mcpServerToken")) throw new Error("MCP token is locked; recover local credential encryption or explicitly regenerate the token.");
      let token = settings.mcpServerToken ?? "";
      if (!token) { token = crypto.randomBytes(24).toString("hex"); setSetting("mcpServerToken", token); }
      mcpServer = await startMcpServer({ port, token, window: () => mainWindow, galleryTools: galleryMcpForWindow(() => mainWindow) });
      mcpStatus = { running: true, port: mcpServer.port, url: `http://127.0.0.1:${mcpServer.port}/mcp`, error: "" };
    } catch (error) {
      mcpStatus = { running: false, port, url: "", error: error instanceof Error ? error.message : String(error) };
      console.warn("[mcp] failed to start", error);
    }
  };
  const next = mcpChain.then(run, run);
  mcpChain = next.catch(() => undefined);
  return next;
}

let proxyRefreshTimer: NodeJS.Timeout | null = null;

app.whenReady().then(async () => {
  await installLocalMediaProtocol();
  if (!uiCaptureUserData) {
    try { await recoverLegacyCredentials(); }
    catch { console.warn("[credentials] Recovery incomplete; original encrypted credentials preserved."); }
  }
  readStore();
  // Materialize/repair the built-in Character Tavern workspace before the
  // renderer opens. This prevents an unreleased broken workspace from
  // lingering until the user happens to visit the Tavern page.
  readAgentWorkspace();
  installGlobalLogging();
  configureSystemProxyResolver((url) => session.defaultSession.resolveProxy(url));
  void refreshSystemProxy().catch(error => console.warn("[startup] proxy refresh failed", error));
  setAgentEventSink((event) => {
    if (!mainWindow?.isDestroyed()) mainWindow?.webContents.send("agent:event", event);
  });
  proxyRefreshTimer = setInterval(() => {
    void refreshSystemProxy();
  }, 30_000);
  proxyRefreshTimer.unref();
  registerIpc();
  registerHarnessLauncher(() => mainWindow,{isBusy:() => hasActiveAgentRequests() || comfyHasActiveJobs(),stop:async () => { await cancelComfyJobs(); await stopAgentRuntime(); }});
  wireAutoUpdater(() => mainWindow, async () => {
    await shutdownDesktopWorkers();
    await shutdownOwnedComfy("update");
    await stopHarnessForUpdate();
    await stopAgentRuntime();
  },() => { resetDesktopWorkers(); resetHarnessExitAfterUpdateFailure(); resetComfyAfterUpdateFailure(); });
  createWindow();
  if(!uiCapturePath&&!uiCaptureUserData){try{registerRelayProtocol(app,process.platform,process.execPath,process.env.PORTABLE_EXECUTABLE_FILE??process.env.APPIMAGE,os.tmpdir());}catch{/* Registration failure is handled by OS setup instructions; never log a launch URL. */}}
  relayLinks.ready();
  void syncMcpServer();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch((error: unknown) => {
  dialog.showErrorBox("启动失败 / Startup failed", String(error));
  app.quit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

let comfyQuitCleanupStarted = false;
let comfyQuitCleanupFinished = false;
app.on("before-quit", (event) => {
  if (harnessNeedsExitConfirmation()) {
    event.preventDefault();
    if (windowTray) revealMainWindow();
    void confirmHarnessExit(mainWindow).then(confirmed => { if (confirmed) app.quit(); });
    return;
  }
  if (!comfyQuitCleanupFinished && (comfyQuitCleanupStarted || comfyNeedsQuitCleanup() || desktopWorkersBusy())) {
    event.preventDefault();
    if (!comfyQuitCleanupStarted) {
      comfyQuitCleanupStarted = true;
      void Promise.allSettled([shutdownDesktopWorkers(), shutdownOwnedComfy("quit")]).then(results => {
        for (const r of results) if (r.status === "rejected") console.warn("[quit] worker cleanup failed", r.reason);
      }).finally(() => {
        comfyQuitCleanupFinished = true;
        app.quit();
      });
    }
    return;
  }
  quittingMainWindow = true;
  preventDesktopWorkerStarts();
  try { flushPendingStoreWrites(); }
  catch (error) { console.warn("[store] flush before quit failed", error); }
  void stopAgentRuntime();
  void mcpServer?.close();
});

app.on("will-quit", () => {
  if (proxyRefreshTimer) {
    clearInterval(proxyRefreshTimer);
    proxyRefreshTimer = null;
  }
  try { closeResourceDatabases(); }
  catch (error) { console.warn("[resource-databases] close on quit failed", error); }
  try { flushPendingStoreWrites(); }
  catch (error) { console.warn("[store] final flush failed", error); }
  disposeWindowTray();
  try { shutdownOwnedComfySync(); }
  catch (error) { console.warn("[comfyui] final owned-process cleanup failed", error); }
});
