import '../agent/style_draw.dart' show appendStylePrompt;
import 'package:http/http.dart' as http;
import '../prompts/template_library.dart';
import '../images/image_file_access.dart';
import '../images/coordinated_file_image.dart';
import '../agent/external_mcp_runtime.dart';
import '../services/works_batch.dart';
import '../services/openai_image_edit.dart';
import '../i18n/platform_feature_text.dart';
import '../models/ui_typography.dart';
import '../prompts/negative_prompt_library.dart';
import '../models/automatic_comparison.dart';
import '../services/ui_fonts.dart';
import '../services/novelai_image_envelope.dart';
import '../services/balance_error.dart';
import '../services/novelai_accounts.dart';
import '../services/novelai_account_api.dart';
import '../services/relay_account_import.dart';
import '../services/relay_link_inbox.dart';
import '../services/station_pricing.dart';
import '../services/novelai_official_auth.dart';
import '../batch/batch_redraw_controller.dart';
import '../batch/batch_redraw_models.dart';
import '../services/comic_image_service.dart';
import '../comic/comic_controller.dart';
import '../services/generation_scope.dart';
import '../i18n/parity_text.dart';
import '../i18n/compatible_image_text.dart';
import '../services/openai_images.dart';
import '../services/apk_update.dart';
import '../services/completion_sound.dart';
import '../images/style_prompt_restore.dart';
import '../images/upscale_plan.dart';
import '../inpaint/inpaint_size.dart';
import '../inpaint/inpaint_mask.dart';
import '../inpaint/inpaint_edit_session.dart';
import '../i18n/inpaint_parity_text.dart';
import '../services/vibe_file.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../billing/anlas.dart';
import '../i18n/runtime_text.dart';
import '../images/file_image_preloader.dart';
import '../images/image_processing.dart';
import '../images/png_metadata.dart';
import '../models/nai_models.dart';
import '../prompts/capsule_data.dart';
import '../prompts/prompt_mode.dart';
import '../prompts/prompt_templates.dart';
import '../prompts/prompt_skill_selection.dart';
import '../prompts/prompt_tools.dart';
import '../prompts/positive_prompt_presets.dart';
import '../references/reference_presets.dart';
import '../services/nai_api.dart';
import '../services/nai_stream.dart';
import '../services/proxy_http_client.dart';
import '../services/storage.dart';
import '../services/unified_storage.dart';
import '../services/update_service.dart';
import '../services/background_queue_service.dart';
import '../services/data_backup_service.dart';
import '../services/resource_database_service.dart';
import '../tags/offline_tag_store.dart';
import '../tags/multilingual_tag_packs.dart';

enum ImageImportUse { image, vibe, precise, parameters }

class PendingImageImport {
  final String path;
  final Uint8List bytes;
  final (int, int) size;
  final ImageMetadataReport metadata;
  final int revision;
  final Set<String> remembered;
  final bool explicitApply;
  PendingImageImport._(this.path, this.bytes, this.size, this.metadata, this.revision, this.remembered, this.explicitApply);

  Map<String, Object> get fields => {
    ...metadata.imported.compatibleValuesByKey,
    if (metadata.characterCaptions.isNotEmpty)
      'characters': metadata.characterCaptions.map((c) => c.prompt).join('; '),
  };
}

// A finished convert/reverse job is already reflected in the result box and
// history — leaving it in the tracker list just forces a manual ✕ tap.
const _textToolDoneAutoDismiss = Duration(milliseconds: 1500);

@visibleForTesting
int normalizeBatchIntervalSeconds(Object? value) {
  final parsed = value is num ? value.toDouble() : double.tryParse('$value');
  if (parsed == null || !parsed.isFinite) return 0;
  return parsed.round().clamp(0, 3600).toInt();
}

@visibleForTesting
Future<bool> waitForBatchInterval(
  int seconds,
  bool Function() shouldContinue, {
  Future<void> Function(Duration duration)? delay,
}) async {
  var remaining = normalizeBatchIntervalSeconds(seconds) * 1000;
  final wait = delay ?? Future<void>.delayed;
  while (remaining > 0) {
    final slice = min(250, remaining);
    await wait(Duration(milliseconds: slice));
    if (!shouldContinue()) return false;
    remaining -= slice;
  }
  return shouldContinue();
}

@visibleForTesting
bool looksLikeReferenceGenerationError(Object error) {
  final message = error.toString().toLowerCase();
  return message.contains('reference') ||
      message.contains('director') ||
      message.contains('vibe') ||
      message.contains('encode-vibe') ||
      message.contains('information_extracted') ||
      message.contains('controlnet');
}

class CompatibleGenerationOutcome {
  final bool ok;
  final List<HistoryItem> items;
  final String message;
  CompatibleGenerationOutcome(this.ok, List<HistoryItem> items, this.message)
      : items = List.unmodifiable(items);
}

class AppState extends ChangeNotifier {
  NovelAiAccounts get naiAccounts => storage is NovelAiAccountStorage
      ? (storage as NovelAiAccountStorage).accounts : NovelAiAccounts.shared;
  int _naiOperationCount = 0;
  bool _naiChanging = false;
  bool get naiAccountLocked => _naiChanging || _naiOperationCount > 0 || busy ||
      generationQueueRunning || queueAdding || naiAccounts.locked ||
      (api is NovelAiAccountApi && (api as NovelAiAccountApi).inFlight);
  bool get updateTaskBusy => naiAccountLocked || postprocessRunning ||
      (_comic?.queueRunning ?? false) || (_japaneseComic?.queueRunning ?? false) ||
      (_batchRedraw?.queueRunning ?? false);
  int _agentActiveCount = 0;
  bool get agentBusy => _agentActiveCount > 0;
  bool get relayImportBusy => updateTaskBusy || agentBusy;
  void beginAgentActivity() {
    _agentActiveCount++;
  }
  void endAgentActivity() {
    if (_agentActiveCount > 0) _agentActiveCount--;
  }
  RelayImportNotice? lastRelayImportNotice;
  void recordRelayImportNotice(RelayImportNotice notice) {
    if (_compatibleDisposed) return;
    lastRelayImportNotice = notice;
    notifyListeners();
  }
  Future<RelayExchangeAccount> exchangeRelayImportCode(String code) =>
      exchangeRelayCode(
        code,
        openClient: (uri) => createProxyHttpClientForUri(
          settings,
          uri,
          scope: ProxyScope.nai,
          routeTimeout: const Duration(seconds: 3),
        ),
      );
  Future<RelayImportNotice> importRelayAccount(
    RelayExchangeAccount input,
  ) async {
    if (storage is NovelAiAccountStorage) {
      await (storage as NovelAiAccountStorage).ready();
    }
    return naiAccounts.saveRelayAccount(
      input,
      extraBusy: () => relayImportBusy,
      refreshBalance: () async {
        await refreshAnlas();
        return !account.stale;
      },
    );
  }
  static const _relayImportChannel =
      MethodChannel('langbai.novelai/relay_import');
  static AppState? _relayChannelOwner;
  late final RelayLinkInbox _relayInbox;
  final Completer<void> _relayBootReady = Completer<void>();
  final Future<List<String>> Function()? _takeInitialRelayLinksOverride;
  final bool _attachRelayChannel;
  void receiveRelayImportLink(Object? url) => _relayInbox.receive(url);
  Future<void> waitForRelayImportSettled() async {
    if (booted && !_relayBootReady.isCompleted) {
      await _relayBootReady.future;
    }
    await _relayInbox.settled();
  }
  void _applyNaiAccount() {
    final active = naiAccounts.active;
    settings.relayImageProtocol = active?.profile.relayProtocol;
    settings.relayImageConfig = active?.profile.openAiRelay == true ? {
      'baseUrl': active!.profile.apiBaseUrl,
      'model': active.profile.relayModel!,
      'size': 'auto',
      'responseFormat': 'auto',
      'credentialId': 'account:${active.profile.id}',
    } : null;
    if (active == null) return;
    settings
      ..apiBaseUrl = active.profile.apiBaseUrl
      ..imageBaseUrl = active.profile.imageBaseUrl
      ..allowCustomEndpoint = active.profile.relay;
  }
  Future<void> _changeNaiAccount(Future<void> Function() action) async {
    if (naiAccountLocked) throw StateError('任务进行中，禁止切换、删除或替换账号');
    _naiChanging = true;
    notifyListeners();
    try {
      if (storage is NovelAiAccountStorage) await (storage as NovelAiAccountStorage).ready();
      await action();
      _applyNaiAccount();
      account = naiAccounts.cachedSummary(naiAccounts.active?.profile.id);
      _opusUsageTimer?.cancel();
      _quoteTimer?.cancel();
      _quoteVersion++;
      generationQuote = null;
      stationPerImage=null;_stationKey=null;
      lastAnlasSpent = null;
      insufficientBalanceAlert = null;
    } finally { _naiChanging = false; notifyListeners(); }
  }
  Future<void> activateNaiAccount(String? id) async {
    await _changeNaiAccount(() => naiAccounts.activate(id));
    if(id!=null) unawaited(refreshAnlas());
  }
  Future<AccountSummary> verifyNaiAccount(String id) async {
    if(naiAccountLocked) throw StateError('任务进行中，未提交验证');
    _naiChanging=true; notifyListeners();
    try {
      final summary=await naiAccounts.operation((snapshot) {
        if(snapshot.profile.id!=id) throw StateError('账号已变化');
        final transport=api is NovelAiAccountApi ? api as NovelAiAccountApi : NovelAiAccountApi(naiAccounts);
        return transport.verifyCandidate(snapshot,settings);
      },profileId:id);
      await naiAccounts.rememberSummary(id,summary);
      if(naiAccounts.active?.profile.id==id) account=summary; return summary;
    } finally { _naiChanging=false; notifyListeners(); }
  }
  Future<void> removeNaiAccount(String id) => _changeNaiAccount(() => naiAccounts.remove(id));
  Future<void> addNaiAccount({required String label, required String method, String token = '',
      String email = '', String password = '', String apiBaseUrl = 'https://api.novelai.net',
      String imageBaseUrl = 'https://image.novelai.net', String? relayProtocol, String? relayModel}) async {
    await _changeNaiAccount(() async {
    final secret = method == 'official-login' ? await NovelAiOfficialAuth(settingsProvider: () => settings).login(email, password) : token;
    final transport=api is NovelAiAccountApi ? api as NovelAiAccountApi : NovelAiAccountApi(naiAccounts);
    await naiAccounts.addVerified(label: label, method: method, token: secret,
      verify:(snapshot)=>transport.verifyCandidate(snapshot,settings),
      relayProtocol:relayProtocol, relayModel:relayModel,
      apiBaseUrl: method == 'relay' ? apiBaseUrl : 'https://api.novelai.net',
      imageBaseUrl: method == 'relay' ? imageBaseUrl : 'https://image.novelai.net');
    });
    account=naiAccounts.cachedSummary(naiAccounts.active?.profile.id,stale:false);
    notifyListeners();
  }


  BatchRedrawController? _batchRedraw;
  BatchRedrawController get batchRedraw {
    if (_batchRedraw == null) {
      _batchRedraw = BatchRedrawController(this);
      unawaited(_batchRedraw!.load());
    }
    return _batchRedraw!;
  }

  final MobileTemplateLibrary templateLibrary;
  void _templateLibraryChanged() { if (!_compatibleDisposed) notifyListeners(); }
  ComicController? _japaneseComic;
  ComicController get japaneseComic {
    if (_japaneseComic == null) { _japaneseComic = ComicController(this, workspace: 'japanese'); unawaited(_japaneseComic!.load()); }
    return _japaneseComic!;
  }

  ComicController? _comic;
  ComicController get comic {
    if(_comic==null){_comic=ComicController(this);unawaited(_comic!.load());}
    return _comic!;
  }
  @override void notifyListeners(){if(!_compatibleDisposed)super.notifyListeners();}
  CompatibleImageCancellation? _compatibleCancellation;
  bool _compatibleDisposed = false;

  Future<void> saveCompatibleSettings(Map<String, dynamic> config, String key,
      {String? expectedCredentialId}) async {
    final expected=expectedCredentialId ?? settings.compatibleImage['credentialId'] as String? ?? '';
    final snapshot=Map<String,dynamic>.from(config);
    await api.verifyCompatibleNovelAi(AppSettings.fromJson(settings.toJson()),snapshot,key);
    if((settings.compatibleImage['credentialId'] as String? ?? '')!=expected) throw StateError('图片服务配置已变化，未保存。');
    final next = AppSettings.fromJson(settings.toJson())
      ..compatibleImage = snapshot
      ..imageProvider = 'openai-images';
    await storage.saveCompatibleConfiguration(next, key,
      expectedCredentialId: expected);
    // Unrelated in-memory edits made while secure storage was writing are retained.
    settings.compatibleImage = next.compatibleImage;
    settings.imageProvider = next.imageProvider;
    generationQuote = null;
    notifyListeners();
  }

  Future<void> switchToNativeImages() async {
    final before = await storage.readCompatibleApiState();
    final next = await storage.writeCompatibleApiState(before,
      {...Map<String, dynamic>.from(before['config'] as Map), 'enabled': false}, before['secret'] as String);
    settings.imageProvider = next.imageProvider;
    settings.compatibleImage = next.compatibleImage;
    notifyListeners();
    _scheduleGenerationQuote();
  }

  Future<String?> compatibleImageCredential(String id) async {
    final account = naiAccounts.active;
    if (id.startsWith('account:')) {
      return account?.profile.openAiRelay == true && id == 'account:${account!.profile.id}'
          ? account.token : null;
    }
    return storage.getCompatibleImageKey(id);
  }

  /// Agent inputs never overwrite the user's current prompt, batch or workbench.
  Future<CompatibleGenerationOutcome> generateCompatibleForAgent({required String prompt,
      required int count, required VoidCallback ensureCurrent}) async {
    ensureCurrent();
    if (busy) throw StateError('另一个图像任务正在运行，请稍后重试。');
    if (_naiChanging || settings.imageProvider != 'openai-images') throw StateError('图片服务配置已变化，未提交生图。');
    return _generateCompatible(promptOverride: prompt, countOverride: count, ensureCurrent: ensureCurrent);
  }

  Future<CompatibleGenerationOutcome> _generateCompatible({String? promptOverride, int? countOverride, VoidCallback? ensureCurrent}) async {
    final snapshot = AppSettings.fromJson(jsonDecode(jsonEncode(settings.toJson())) as Map<String, dynamic>);
    final relay = naiAccounts.active?.profile.openAiRelay == true ? naiAccounts.active : null;
    final c = Map<String, dynamic>.from(settings.compatibleImage);
    final boundCredential = c['credentialId'];
    if(relay == null && !novelAiEnvelopeModels.contains(c['model'])) throw StateError('仅兼容 NovelAI 模型，未提交生成。');
    final prompt = promptOverride ?? params.positivePrompt, count = countOverride ?? batchCount, group = generationGroupId;
    final text = compatibleImageText(snapshot.language);
    final cancel = CompatibleImageCancellation();
    _compatibleCancellation = cancel;
    busy = true; generationQueueRunning = false; lastAnlasSpent = null;
    generationNotice = null;
    _clearGenerationPreview(notify: false); status = text['requesting']!; notifyListeners();
    final items = <HistoryItem>[];
    var complete = false;
    try {
      final key = await compatibleImageCredential(c['credentialId'] as String? ?? '');
      if (cancel.cancelled) { status = text['stopped']!; return CompatibleGenerationOutcome(false, items, status); }
      ensureCurrent?.call();
      final config = CompatibleImageConfig(baseUrl: c['baseUrl'] as String? ?? '', model: c['model'] as String? ?? '',
        apiKey: key ?? '', responseFormat: c['responseFormat'] as String? ?? 'auto');
      final body = compatibleImageBody(config, prompt: prompt, size: c['size'] as String? ?? 'auto', n: count,
        extensions: Map<String, Object?>.from(c['extensions'] as Map? ?? {}));
      try { await BackgroundQueueService.start('compatible-generation', title:text['panel']!,text:text['requesting']!); } catch (_) { /* Foreground generation still works. */ }
      final batch = await generateCompatibleImages(config, prompt: prompt, size: c['size'] as String? ?? 'auto', n: count,
        extensions: Map<String, Object?>.from(c['extensions'] as Map? ?? {}), cancellation: cancel,
        beforeSubmit: () {
          ensureCurrent?.call();
          if (settings.imageProvider != 'openai-images' || settings.compatibleImage['credentialId'] != boundCredential) {
            throw StateError('图片服务已切换，本次未提交。');
          }
        },
        clientForUri: (uri) {
          final scope = relay == null ? ProxyScope.ai : ProxyScope.nai;
          return compatibleClientFactory?.call(snapshot, uri, scope) ??
              createProxyHttpClientForUri(snapshot, uri, scope: scope);
        });
      for (final bytes in batch.images) {
        try { items.add(await storage.saveCompatibleImage(bytes, body, snapshot, groupId: group.ifEmptyNull)); }
        on SavedImageHistoryException catch (error) { items.add(error.item); rethrow; }
      }
      if (!_compatibleDisposed && items.isNotEmpty) await _commitCompletedHistory(items);
      complete = batch.complete;
      status = batch.complete ? '${text['done']} ${items.length}' : '${batch.cancelled ? text['stopped'] : text['failed']}  ${batch.error?.phase == 'generate' ? 'POST ${compatibleImageEndpoint(config.baseUrl).path} ' : ''}${batch.error?.message ?? ''} · ${text['savedCount']} ${items.length}';
      if (!batch.complete && !batch.cancelled) _reportGenerationNotice(status);
    } on SavedImageHistoryException {
      if (!_compatibleDisposed && items.isNotEmpty) await _commitCompletedHistory(items);
      status = '${text['historyFailed']} ${items.length}';
      _reportGenerationNotice(status);
    } catch (_) {
      if (!_compatibleDisposed && items.isNotEmpty) await _commitCompletedHistory(items);
      status = '${text['failed']} · ${text['savedCount']} ${items.length}';
      _reportGenerationNotice(status);
    } finally {
      try { await BackgroundQueueService.stop('compatible-generation'); } catch (_) { /* Notification cleanup is best effort. */ }
      if (_compatibleCancellation == cancel) { _compatibleCancellation = null; busy = false; }
      if (!_compatibleDisposed) notifyListeners();
    }
    return CompatibleGenerationOutcome(complete, items, status);
  }
  final NaiApi api;
  final Storage storage;
  final OfflineTagStore offlineTags;
  final MultilingualTagPacks multilingualTags;
  final CompletedImagePreloader _preloadCompletedImage;
  final Future<http.Client> Function(AppSettings, Uri, ProxyScope)? compatibleClientFactory;

  AppState({
    NaiApi? api,
    Storage? storage,
    MobileTemplateLibrary? templateLibrary,
    OfflineTagStore? offlineTags,
    MultilingualTagPacks? multilingualTags,
    CompletedImagePreloader? preloadCompletedImage,
    this.compatibleClientFactory,
    FutureOr<bool> Function(String digest)? relayMarkSeen,
    Future<RelayExchangeAccount> Function(String code)? relayExchange,
    Future<List<String>> Function()? takeInitialRelayLinks,
    bool? attachRelayChannel,
  })  : api = api ?? NovelAiAccountApi(NovelAiAccounts.shared),
        storage = storage ?? NovelAiAccountStorage(NovelAiAccounts.shared),
        templateLibrary = templateLibrary ?? MobileTemplateLibrary(),
        offlineTags = offlineTags ?? OfflineTagStore(),
        multilingualTags = multilingualTags ?? MultilingualTagPacks(),
        _preloadCompletedImage =
            preloadCompletedImage ?? preloadCompletedFileImage,
        _takeInitialRelayLinksOverride = takeInitialRelayLinks,
        _attachRelayChannel =
            attachRelayChannel ?? (Platform.isAndroid || Platform.isIOS) {
    this.api.multilingualTagPacks = this.multilingualTags;
    if (this.storage is NovelAiAccountStorage) {
      naiAccounts.hostBusy = () => busy || _naiOperationCount > 0 || generationQueueRunning || queueAdding ||
          (this.api is NovelAiAccountApi && (this.api as NovelAiAccountApi).inFlight);
      naiAccounts.onCommitted = () {
        if (_compatibleDisposed) return;
        _applyNaiAccount();
        account = naiAccounts.cachedSummary(naiAccounts.active?.profile.id);
        _quoteVersion++;
        generationQuote = null;
        stationPerImage=null;_stationKey=null;
        if (stationBilling) _scheduleGenerationQuote();
        lastAnlasSpent = null;
        notifyListeners();
      };
      naiAccounts.onAccountsChanged = () {
        if (_compatibleDisposed) return;
        notifyListeners();
      };
    }
    _relayInbox = RelayLinkInbox(
      markSeen: relayMarkSeen ?? createRelayCodeJournal(),
      save: importRelayAccount,
      notify: recordRelayImportNotice,
      exchange: relayExchange ?? exchangeRelayImportCode,
    );
    if (_attachRelayChannel) {
      _relayChannelOwner = this;
      _relayImportChannel.setMethodCallHandler((call) async {
        if (call.method == 'relayLinkReceived') {
          _relayInbox.receive(call.arguments);
          return true;
        }
        return null;
      });
    }
    this.templateLibrary.addListener(_templateLibraryChanged);
    BackgroundQueueService.addCancelHandler(cancelGeneration);
  }

  GenerateParams params = GenerateParams();
  GenerateExtras extras = GenerateExtras();
  I2IParams i2i = I2IParams();
  String i2iSizeMode = 'adaptive';
  AugmentOptions augmentOptions = AugmentOptions();
  GenerationScope? _directorScope;
  bool get postprocessRunning => _directorScope != null;
  void cancelPostprocess() {
    final scope=_directorScope;
    if(scope==null)return;
    scope.cancel();status=scope.cancellationMessage;notifyListeners();
  }

  AppSettings settings = AppSettings();
  PromptTemplateLibrary promptTemplates = const PromptTemplateLibrary();
  AccountSummary account = const AccountSummary(hasToken: false);
  List<HistoryItem> history = [];
  List<HistoryGroup> groups = [];
  List<String> referencePresetGroups =
      referencePresetGroupsWithDefaults(const <String>[]);
  List<ReferencePreset> referencePresets = [];
  HistoryItem? current;
  WorkingImage? workbenchImage;
  // The displayed result and the input for the next request are independent.
  bool _showResultInPreview = false;
  WorkingImage? get previewInput =>
      _showResultInPreview && current != null ? null : i2iInputImage;
  void previewHistoryResult(HistoryItem item) {
    if (_showResultInPreview && identical(current, item)) return;
    current = item;
    _showResultInPreview = true;
    notifyListeners();
  }
  WorkingImage? i2iOriginalImage;
  WorkingImage? _latestI2IResult;
  String i2iSourceMode = 'original';

  WorkingImage? get i2iInputImage {
    if (workbenchImage == null) return null;
    return i2iSourceMode == 'original'
        ? i2iOriginalImage ?? workbenchImage
        : _latestI2IResult ?? workbenchImage;
  }

  WorkingImage? get inpaintInputImage => inpaintSourceMode == 'original'
      ? i2iOriginalImage ?? workbenchImage : workbenchImage;
  String inpaintSourceMode = 'original';
  String inpaintEngine = 'novelai';
  InpaintRegion? inpaintRegion;
  List<InpaintStroke> inpaintEditorStrokes=[];
  bool inpaintEditorInverted=false;
  int inpaintEditRevision=0;
  bool isRestoringInpaintEditSession=false;
  InpaintEditSession? inpaintEditSession;
  void setInpaintEditorData(List<InpaintStroke> strokes,bool inverted){inpaintEditorStrokes=copyInpaintStrokes(strokes);inpaintEditorInverted=inverted;}
  void setInpaintRegion(InpaintRegion? value){
    if(busy||isRestoringInpaintEditSession)return;
    final source=inpaintInputImage;
    inpaintRegion=value==null||source==null?null:inpaintEngine=='novelai'?clampFocusedInpaintRegion(value,source.width,source.height):clipInpaintRegion(value,source.width,source.height);notifyListeners();
  }
  InpaintEditSession _captureInpaintEdit(WorkingImage source,Uint8List mask)=>InpaintEditSession(source:source,original:i2iOriginalImage,sourceMode:inpaintSourceMode,engine:inpaintEngine,sizeMode:inpaintSizeMode,customSize:inpaintCustomSize,region:inpaintRegion,maskBytes:mask,strokes:inpaintEditorStrokes,inverted:inpaintEditorInverted);
  void _completeInpaintEdit(InpaintEditSession session){inpaintEditSession=session;inpaintRegion=null;inpaintEditorStrokes=[];inpaintEditorInverted=false;inpaintEditRevision++;}
  Future<bool> restoreInpaintEditSession() async {
    final session=inpaintEditSession;
    if(session==null||busy||isRestoringInpaintEditSession)return false;
    isRestoringInpaintEditSession=true;notifyListeners();
    try{
      final bytes=await storage.readImage(session.source.filePath);
      await validateNovelAiNativeImage(bytes);await validateNovelAiNativeImage(session.maskBytes);
      if(decodeImageDimensions(bytes)!=(session.source.width,session.source.height)||decodeImageDimensions(session.maskBytes)!=(session.source.width,session.source.height))throw const FormatException('Original image or mask dimensions changed.');
      if(inpaintEditSession!=session||busy)return false;
      _showResultInPreview=false;
      _latestI2IResult=null;
      workbenchImage=session.source;i2iOriginalImage=session.original;inpaintSourceMode=session.sourceMode;inpaintEngine=session.engine;
      inpaintSizeMode=session.sizeMode;inpaintCustomSize=session.customSize;inpaintRegion=session.region;
      setInpaintEditorData(session.strokes,session.inverted);inpaintEditRevision++;
      comparisonBefore=null;comparisonAfter=null;comparisonSurface=null;comparisonAutoOpenPending=false;
      return true;
    }catch(_){status=inpaintParityText(settings.language,'restoreError');return false;}
    finally{isRestoringInpaintEditSession=false;notifyListeners();}
  }
  bool get openAIEditReady => (settings.openAIEdit['credentialId'] as String? ?? '').isNotEmpty;
  void setInpaintEngine(String value) {if(busy||isRestoringInpaintEditSession)return;inpaintEngine=value=='openai'?'openai':'novelai';final r=inpaintRegion;if(r!=null)setInpaintRegion(r);markChanged();}
  Future<void> saveOpenAIEditSettings(Map<String,dynamic> value,String key,String expectedId) async {
    if(busy)throw StateError('Image operation is running');
    final next=await storage.saveOpenAIEditConfiguration(value,key,expectedId:expectedId);
    settings.openAIEdit=next;notifyListeners();
  }
  ImportedGenerateParams? workbenchImportedParams;
  List<CharCaptionItem> workbenchCharacterCaptions = const [];
  Set<String> aitagCompatibleParams = {...importedGenerateParamKeys};
  WorkingImage? comparisonBefore;
  WorkingImage? comparisonAfter;
  String? comparisonSurface;
  bool comparisonAutoOpenPending=false;
  Future<void> _negativeSave=Future.value();
  Future<void> mutateNegativePresets(List<Map<String,String>> Function(List<Map<String,String>>) update){
    final operation=_negativeSave.catchError((Object _){}).then((_)async{
      final next=normalizeNegativePromptPresets(update(settings.negativePromptPresets));
      final saved=AppSettings.fromJson({...settings.toJson(),"negativePromptPresets":next});
      await storage.setSettings(saved);settings.negativePromptPresets=next;notifyListeners();
    });_negativeSave=operation;return operation;
  }
  Future<void> _customSizePresetSave = Future.value();
  Future<UpsertCustomSizePresetResult> saveCustomSizePreset({
    String? editId,
    String name = '',
    required int width,
    required int height,
  }) {
    final operation = _customSizePresetSave.catchError((Object _) {}).then((_) async {
      final result = upsertCustomSizePreset(
        settings.customSizePresets,
        editId: editId,
        name: name,
        width: width,
        height: height,
      );
      if (result.status == UpsertCustomSizePresetStatus.added ||
          result.status == UpsertCustomSizePresetStatus.updated) {
        final saved = AppSettings.fromJson({
          ...settings.toJson(),
          'customSizePresets':
              result.presets.map((item) => item.toJson()).toList(),
        });
        await storage.setSettings(saved);
        settings.customSizePresets = result.presets;
        notifyListeners();
      }
      return result;
    });
    _customSizePresetSave = operation.then((_) {});
    return operation;
  }

  Future<void> deleteCustomSizePreset(String id) {
    final operation = _customSizePresetSave.catchError((Object _) {}).then((_) async {
      final next = removeCustomSizePreset(settings.customSizePresets, id);
      final saved = AppSettings.fromJson({
        ...settings.toJson(),
        'customSizePresets': next.map((item) => item.toJson()).toList(),
      });
      await storage.setSettings(saved);
      settings.customSizePresets = next;
      notifyListeners();
    });
    _customSizePresetSave = operation;
    return operation;
  }
  Future<void> _comparisonSave=Future.value();
  Future<void> setAutomaticComparison(String surface,bool enabled) {
    final operation=_comparisonSave.catchError((Object _){}).then((_)async{
      if(!settings.automaticComparison.containsKey(surface))throw ArgumentError(surface);
      final next=normalizeAutomaticComparison({...settings.automaticComparison,surface:enabled});
      final saved=AppSettings.fromJson({...settings.toJson(),'automaticComparison':next});
      await storage.setSettings(saved);settings.automaticComparison=next;notifyListeners();
    });
    _comparisonSave=operation;return operation;
  }
  void renameCharacter(int index,String name){
    extras.charCaptions[index].name=name;
    unawaited(storage.setCharacterPrompts(extras.charCaptions).catchError((Object e){status='$e';notifyListeners();}));
    notifyListeners();
  }

  bool booted = false;
  bool bootReadFailed = false;
  String? bootReadError;
  bool needsNetworkOnboarding = false;

  Future<Map<String, dynamic>?> readAndroidStorageDiagnostics() async {
    if (!Platform.isAndroid) return null;
    try {
      final info = await UnifiedStorage.channel
          .invokeMapMethod<String, dynamic>('storageDiagnostics');
      return info;
    } catch (_) {
      return null;
    }
  }
  int _workbenchLoadRevision = 0;
  int _reuseHistoryRevision = 0;
  bool _busy = false;
  bool get busy => _busy;
  set busy(bool value) {
    // Even a generation that starts and finishes during a read cancels that
    // pending explicit restore. Preserve the existing busy notifications.
    if (value && !_busy) _workbenchLoadRevision++;
    _busy = value;
  }
  Uint8List? generationPreview;
  double generationPreviewProgress = 0;
  int generationPreviewStep = 0;
  int generationPreviewTotalSteps = 0;
  String status = runtimeTextFor('zh-CN', 'common.ready');
  String? generationNotice;
  int generationNoticeSequence = 0;
  InsufficientBalanceAlert? insufficientBalanceAlert;
  int insufficientBalanceAlertSequence = 0;
  int _claimedInsufficientBalanceSequence = 0;

  void _reportGenerationNotice(String message) {
    final trimmed = message.trim();
    if (trimmed.isEmpty) return;
    generationNotice = trimmed;
    generationNoticeSequence++;
  }

  void clearGenerationNotice() {
    if (generationNotice == null) return;
    generationNotice = null;
    notifyListeners();
  }

  bool claimInsufficientBalanceDialog(int sequence) {
    if (sequence <= _claimedInsufficientBalanceSequence) return false;
    _claimedInsufficientBalanceSequence = sequence;
    return true;
  }

  void clearInsufficientBalanceAlert() {
    if (insufficientBalanceAlert == null) return;
    insufficientBalanceAlert = null;
    notifyListeners();
  }

  static bool isInsufficientBalanceError(Object error) =>
      error is NaiHttpException &&
      (error.insufficientBalance || error.statusCode == 402);

  int? get _currentSingleRequestQuote {
    if (stationBilling) return stationPerImage;
    final quote = generationQuote;
    if (quote == null || !quote.ok || quote.referenceOnly || quote.amount == null) {
      return null;
    }
    return (quote.amount! / max(1, batchCount)).ceil();
  }

  /// Known low/zero balance warning for the Create screen (shown prominently
  /// before submission when balance is known to be 0 or below single quote).
  ({
    bool isRelay,
    int balance,
    int? required,
    String? relayRechargeUrl,
  })? get createPageLowBalanceWarning {
    if (!account.hasToken || settings.imageProvider == 'openai-images') {
      return null;
    }
    final bal = account.anlasBalance;
    if (bal == null) return null;
    final profile = naiAccounts.active?.profile;
    final isRelay = profile?.relay == true;
    final singleQuote = _currentSingleRequestQuote;
    final hasFreeOpus = !isRelay &&
        account.hasActiveSubscription == true &&
        (account.tierLevel ?? 0) >= 3 &&
        (!params.isV5 ||
            (account.opusUsage?.isNegative != true &&
                (account.opusUsage?.percent ?? 100) > 0));
    final isLow = singleQuote != null
        ? (singleQuote > 0 && bal < singleQuote) ||
            (isRelay && bal <= 0 && singleQuote != 0)
        : (bal <= 0 && (isRelay || !hasFreeOpus));
    if (!isLow) return null;
    return (
      isRelay: isRelay,
      balance: bal,
      required: singleQuote,
      relayRechargeUrl: safeRelayRechargeUrl(profile),
    );
  }

  InsufficientBalanceAlert _buildInsufficientBalanceAlert(Object error) {
    final profile = naiAccounts.active?.profile;
    final detail =
        error is NaiHttpException ? error.balanceDetail : null;
    final isRelay = detail?.isRelay ?? (profile?.relay == true);
    final statusCode = error is NaiHttpException
        ? error.statusCode
        : detail?.statusCode;
    final remaining = account.anlasBalance ?? detail?.remaining;
    final requiredPoints = detail?.required ?? _currentSingleRequestQuote;
    final rawMessage = error.toString().replaceFirst('Exception: ', '').trim();
    final message = detail?.message ??
        (rawMessage.isNotEmpty
            ? rawMessage
            : formatInsufficientBalanceMessage(
                isRelay: isRelay,
                remaining: remaining,
                required: requiredPoints,
              ));
    return InsufficientBalanceAlert(
      isRelay: isRelay,
      statusCode: statusCode,
      message: message,
      remainingBalance: remaining,
      requiredPoints: requiredPoints,
      relayRechargeUrl: safeRelayRechargeUrl(profile),
      accountLabel: profile?.label,
    );
  }

  void _emitInsufficientBalanceAlert(Object error) {
    insufficientBalanceAlert = _buildInsufficientBalanceAlert(error);
    insufficientBalanceAlertSequence++;
    _reportGenerationNotice(insufficientBalanceAlert!.message);
    notifyListeners();
  }

  Future<void> handleInsufficientBalanceError(
    Object error, {
    String? token,
    bool refreshBalance = true,
  }) async {
    if (!isInsufficientBalanceError(error)) return;
    if (refreshBalance) {
      try {
        final effectiveToken = token ?? await storage.getToken();
        if (effectiveToken != null && effectiveToken.isNotEmpty) {
          account = await _fetchAccountPreservingLast(effectiveToken);
        }
      } catch (_) {
        // Keep the balance alert even if balance refresh fails.
      }
    }
    _emitInsufficientBalanceAlert(error);
  }
  int batchCount = 1;
  int batchIntervalSeconds = 0;
  String selectedGroupId = '';
  String generationGroupId = '';
  String inpaintSizeMode = 'original';
  InpaintSize inpaintCustomSize = (width: 1024, height: 1024);
  String inpaintModel = 'nai-diffusion-5-full-inpainting';
  double inpaintStrength = 1;
  double inpaintNoise = 0;
  // Independent from params.positivePrompt — inpaint must not inherit the
  // main generate/i2i prompt automatically.
  String inpaintPositivePrompt = '';
  int upscaleScale = 2;
  int enhanceMagnitude = 2;
  int enhanceScale = 1;
  String directorTool = 'bg-removal';
  ReversePromptMode reverseMode = ReversePromptMode.tags;
  ReversePromptMode convertMode = ReversePromptMode.natural;
  ReversePromptScope reverseScope = ReversePromptScope.full;
  String reverseHint = '';
  bool reverseKnownCharacter = false;
  bool convertKnownCharacter = false;
  String reverseResult = '';
  String reverseResultWarning = '';
  PromptVariants? reversePromptVariants;
  List<PromptCodexMatch> reverseCodexMatches = [];
  // Concurrent job tracker for reverse requests — every submission fires
  // immediately and updates its own entry in place; not a serial queue.
  List<TextToolJob> reverseJobs = [];
  bool reverseQueueCollapsed = true;
  List<TextToolHistoryItem> reverseHistory = [];
  String convertInput = '';
  String convertResult = '';
  String convertResultWarning = '';
  PromptVariants? convertResultVariants;
  List<TextToolJob> convertJobs = [];
  bool convertQueueCollapsed = true;
  List<TextToolHistoryItem> convertHistory = [];
  List<PromptCodexMatch> convertCodexMatches = [];
  bool get stationBilling => naiAccounts.active?.profile.stationPoints==true && settings.imageProvider!='openai-images';
  int? stationPerImage;
  String? _stationKey;
  int get stationCount => generationQueueRunning && workbenchImage==null ? 1 : batchCount.clamp(1,999);
  GenerateParams get stationParams {
    final p=params.copy();
    if(workbenchImage!=null && i2iSizeMode=='adaptive'){
      final size=i2iOutputSize;p.width=size.$1;p.height=size.$2;
    }
    return p.normalized().effectiveEffort();
  }
  Map<String,dynamic> _stationPayload()=>stationPricePayload(stationParams,extras,image:workbenchImage==null?null:i2i);
  String _stationPriceKey(){
    try{return jsonEncode([naiAccounts.active?.profile.id,_stationPayload()]);}
    catch(_){return 'unavailable';}
  }

  StationRejection? stationWait;
  DateTime? _stationUntil;
  Completer<bool>? _stationChoice;
  int get stationSeconds => max(0,((_stationUntil?.difference(DateTime.now()).inMilliseconds ?? 0)/1000).ceil());
  void retryStationManually(){
    if(stationSeconds==0 && !queuePaused && !_cancelGenerationRequested && _stationChoice?.isCompleted==false) _stationChoice!.complete(true);
  }
  GenerationScope? _queueSubmission;
  Future<T> _queueRequest<T>(int epoch, Future<T> Function() send) async {
    final parent = GenerationScope.current;
    final cancelled = _rt('status.cancellingQueue');
    final scope = GenerationScope(cancellationMessage: cancelled,
      beforeSubmit: () {
        parent?.check();
        if (epoch != _stopEpoch || _compatibleDisposed) throw StateError(cancelled);
      },
      assertCredentials: parent?.credentials,
    );
    final detach = parent?.attach(scope.cancel);
    _queueSubmission = scope;
    try {
      return await scope.run(() => _manualStationRun(() {
        scope.check();
        return send();
      }));
    } finally {
      detach?.call();
      if (identical(_queueSubmission, scope)) _queueSubmission = null;
    }
  }
  Future<T> _manualStationRun<T>(Future<T> Function() send){
    if(!stationBilling || _externalAnlasLimit!=null) return send();
    return withManualStationRetry((refusal) async {
      if(_cancelGenerationRequested || _compatibleDisposed) return false;
      stationWait=refusal;_stationUntil=DateTime.now().add(Duration(seconds:refusal.seconds));
      final choice=_stationChoice=Completer<bool>();notifyListeners();
      final ticker=Timer.periodic(const Duration(seconds:1),(t){if(stationSeconds==0)t.cancel();notifyListeners();});
      try{return await choice.future;}finally{ticker.cancel();stationWait=null;_stationUntil=null;_stationChoice=null;notifyListeners();}
    },send);
  }

  AnlasQuote? generationQuote;
  bool quoteLoading = false;
  bool generationQueueRunning = false;
  bool queuePaused = false;
  bool queueCollapsed = true;
  bool queueAdding = false;
  bool clearQueueRequested = false;
  List<GenerationQueueJob> generationQueue = [];
  GenerationQueueProgress? queueProgress;
  int queueReservedAnlas = 0;
  int? lastAnlasSpent;
  OfflineTagStatus offlineTagStatus = const OfflineTagStatus();
  bool offlineTagBusy = false;
  final _textJobTimers=<Timer>{};
  UpdateInfo? updateInfo;
  bool updateInstalling=false;
  double updateProgress=0;
  bool updateChecking = false;

  Timer? _quoteTimer;
  Timer? _toolPersistTimer;
  Timer? _opusUsageTimer;
  Timer? _proxyRefreshTimer;
  bool _opusUsageRefreshRunning = false;
  int _quoteVersion = 0;
  bool _cancelGenerationRequested = false;
  int _stopEpoch = 0;
  int _preparingGeneration = 0;
  bool get preparingGeneration => _preparingGeneration > 0 && !generationQueueRunning && busy;
  final _artistScopes = <GenerationScope>{};
  bool _activeGenerationItem = false;
  int _activeTaskQuote = 0;
  int? _pendingAuthorizedBalance;
  Timer? _automaticBackupTimer;

  String _rt(String key) => runtimeTextFor(settings.language, key);
  String _rf(String key, Map<String, Object?> values) =>
      runtimeFormatFor(settings.language, key, values);
  String _unknown() => _rt('common.unknown');
  String _spentText(int? amount) => stationBilling ? _rt('station.settlement') : amount == null
      ? _rt('status.actualSpentUnknown')
      : _rf('status.actualSpent', {'amount': amount});
  String get displayStatus =>
      status == runtimeTextFor('zh-CN', 'common.ready') ||
              status == runtimeTextFor('en-US', 'common.ready')
          ? _rt('common.ready')
          : status;

  Future<void> load() async {
    bootReadFailed = false;
    bootReadError = null;
    storage.protectExistingDataOnBootFailure = false;
    try {
      promptTemplates = await PromptTemplateLibrary.load();
      settings = await storage.getSettings();
      await templateLibrary.load();
    try { await ensureUiFont(settings.uiTypography.font); } catch (_) { /* Missing fonts use system fallback without destroying the saved choice. */ }
      if (storage is NovelAiAccountStorage) {
        await (storage as NovelAiAccountStorage).ready();
        _applyNaiAccount();
      }
      if (settings.relayImageProtocol == null && settings.imageProvider != 'novelai' && (settings.imageProvider != 'openai-images' || !novelAiEnvelopeModels.contains(settings.compatibleImage['model']))) {
        // Preserve only an explicitly configured supported NovelAI envelope.
        // Unsupported archived models keep their metadata, but stay inactive.
        settings.imageProvider = 'novelai';
        await storage.setSettings(settings);
      }
      try {
        final savedAitagParams = await storage.getAitagCompatibleParams();
        if (savedAitagParams != null) {
          aitagCompatibleParams = savedAitagParams
              .where(importedGenerateParamKeys.contains)
              .toSet();
        }
      } catch (_) {
        // Older/test platform shells may not expose SharedPreferences yet.
      }
      status = _rt('common.ready');
      // Per-tool persistence opt-out: when a toggle is off, that tool keeps
      // its hardcoded defaults instead of restoring the last-used values.
      final savedParams = await storage.getParams();
      if (settings.persistGenerateParams) {
        params = savedParams;
        final savedBatch=settings.lastGenerationState['batchCount'];
        if(savedBatch is num && savedBatch.isFinite)batchCount=savedBatch.toInt().clamp(1,999);
        extras.charCaptions = await storage.getCharacterPrompts();
        batchIntervalSeconds =
            normalizeBatchIntervalSeconds(settings.batchIntervalSeconds);
      }
      // Startup only repairs misplaced official hosts. An inactive relay is
      // saved configuration, not permission to use (or replace) its endpoint.
      String repairOfficial(String saved, String fallback) {
        final uri = Uri.tryParse(saved.trim());
        if (uri == null || uri.scheme != 'https' ||
            !(uri.host == 'novelai.net' || uri.host.endsWith('.novelai.net'))) {
          return saved;
        }
        return resolveNovelAiBaseUrl(saved, fallback, settings);
      }
      final repairedApiBase = repairOfficial(settings.apiBaseUrl, 'https://api.novelai.net');
      final repairedImageBase = repairOfficial(settings.imageBaseUrl, 'https://image.novelai.net');
      if (repairedApiBase != settings.apiBaseUrl ||
          repairedImageBase != settings.imageBaseUrl) {
        settings
          ..apiBaseUrl = repairedApiBase
          ..imageBaseUrl = repairedImageBase;
        await storage.setSettings(settings);
      }
      final expectedModelMode = params.model == 'nai-diffusion-furry-3'
          ? 'furry'
          : settings.modelMode == 'furry'
              ? 'furry'
              : 'anime';
      if (settings.modelMode != expectedModelMode) {
        settings.modelMode = expectedModelMode;
        await storage.setSettings(settings);
      }
      // Follow the phone's current system proxy when one is published; an
      // empty result stays direct so Android/iOS VPN and TUN adapters can route
      // the socket without any app-side localhost port.
      // AppSettings supplies auto only when no mode is saved. Never overwrite
      // an explicit direct/manual selection or its address during startup.
      await refreshSystemProxyRoute(settings.apiBaseUrl);
      _proxyRefreshTimer?.cancel();
      _proxyRefreshTimer = Timer.periodic(
        const Duration(seconds: 30),
        (_) => unawaited(refreshSystemProxyRoute(settings.apiBaseUrl)),
      );
      // Restore the last-used tool selections (desktop "last generation state").
      // reverseMode/convertMode aren't part of the per-tool persistence
      // toggles below — those only cover generate/inpaint/upscale/director.
      reverseMode =
          _modeFromSetting(settings.reversePromptMode, ReversePromptMode.tags);
      convertMode = _modeFromSetting(
          settings.convertPromptMode, ReversePromptMode.natural);
      restoreI2IState();
      if (settings.persistInpaintParams) {
        final size = restoreInpaintSizeState(settings.lastGenerationState);
        inpaintSizeMode = size.mode; inpaintCustomSize = size.custom;
        inpaintEngine=settings.lastGenerationState['inpaintEngine']=='openai'?'openai':'novelai';
        inpaintModel = settings.inpaintModel;
        inpaintStrength = settings.inpaintStrength;
        inpaintNoise = settings.inpaintNoise;
        inpaintPositivePrompt = settings.inpaintPositivePrompt;
      }
      if (settings.persistUpscaleParams) {
        upscaleScale = settings.upscaleScale;
      }
      if (settings.persistDirectorParams) {
        directorTool = settings.directorTool;
        augmentOptions = AugmentOptions(
          defry: settings.augmentDefry,
          colorizePrompt: settings.augmentColorizePrompt,
          emotion: settings.augmentEmotion,
          emotionLevel: settings.augmentEmotionLevel,
        );
      }
      history = await storage.getHistory();
      convertHistory = await storage.getConvertHistory();
      reverseHistory = await storage.getReverseHistory();
      unawaited(pruneMissingReverseHistory());
      groups = await storage.getGroups();
      try {
        final referenceLibrary = await storage.getReferencePresetLibrary();
        referencePresets = List.of(referenceLibrary.presets);
        referencePresetGroups = referencePresetGroupsWithDefaults(
          referenceLibrary.groups.where((group) =>
              referenceLibrary.version >= 2 ||
              !legacyReferencePresetGroups.contains(group) ||
              referencePresets.any((preset) => preset.group == group)),
        );
      } catch (error) {
        if (error is OutOfMemoryError ||
            error is FileSystemException ||
            error is PlatformException) rethrow;
        // Reference presets are optional user data. A damaged legacy entry
        // must never prevent the generator from reaching its first frame.
        referencePresetGroups =
            referencePresetGroupsWithDefaults(const <String>[]);
        referencePresets = [];
      }
      selectedGroupId = groups.any(
        (group) => group.id == settings.activeHistoryGroupId,
      )
          ? settings.activeHistoryGroupId
          : '';
      generationGroupId = groups.any(
        (group) => group.id == settings.generationGroupId,
      )
          ? settings.generationGroupId
          : '';
      // Always retain edited prompt text, even when numeric persistence is off.
      params.stylePrompt = savedParams.stylePrompt;
      params.negativePrompt = savedParams.negativePrompt;
      try {
        offlineTagStatus = await offlineTags.status();
      } catch (_) {
        offlineTagStatus = const OfflineTagStatus();
      }
      needsNetworkOnboarding = !await storage.hasSeenNetworkOnboarding();
      current = history.isNotEmpty ? history.first : null;
      final token = await storage.getToken();
      if (token != null && token.isNotEmpty) {
        // Show a token-present placeholder immediately. The real account fetch
        // is a NovelAI network call — awaiting it here would stall startup (and
        // hang indefinitely when there's no proxy), so it runs off the boot
        // path in the finally block and refreshes the UI when it lands.
        account = storage is NovelAiAccountStorage
            ? naiAccounts.cachedSummary(naiAccounts.active?.profile.id)
            : const AccountSummary(hasToken: true);
      }
    } catch (error) {
      bootReadFailed = true;
      bootReadError = _cleanError(error);
      storage.protectExistingDataOnBootFailure = true;
      status = _rf('status.bootReadFailed', {'error': bootReadError!});
    } finally {
      booted = true;
      notifyListeners();
      _scheduleGenerationQuote();
      unawaited(checkUpdate());
      unawaited(_finishBootAccountAndRelayImport());
      if (!bootReadFailed) {
        _scheduleAutomaticBackup();
      }
    }
  }

  Future<List<String>> _takeInitialRelayLinks() async {
    final override = _takeInitialRelayLinksOverride;
    if (override != null) {
      try {
        return await override();
      } catch (_) {
        return const <String>[];
      }
    }
    if (!_attachRelayChannel) return const <String>[];
    try {
      final raw = await _relayImportChannel
          .invokeMethod<List<Object?>>('takeInitialRelayLinks');
      if (raw == null) return const <String>[];
      return raw.whereType<String>().toList();
    } on MissingPluginException {
      return const <String>[];
    } on PlatformException {
      return const <String>[];
    }
  }

  Future<void> _finishBootAccountAndRelayImport() async {
    final initialLinks = await _takeInitialRelayLinks();
    if (_compatibleDisposed) {
      if (!_relayBootReady.isCompleted) _relayBootReady.complete();
      return;
    }
    if (initialLinks.isNotEmpty || _relayInbox.hasPending) {
      for (final link in initialLinks) {
        _relayInbox.receive(link);
      }
      final beforeNoticeId = lastRelayImportNotice?.id;
      _relayInbox.ready();
      if (!_relayBootReady.isCompleted) _relayBootReady.complete();
      await _relayInbox.settled();
      if (_compatibleDisposed) return;
      final latest = lastRelayImportNotice;
      final selectedNewAccount = latest != null &&
          latest.id != beforeNoticeId &&
          latest.selected;
      if (!selectedNewAccount) {
        await _refreshAccountAtBoot();
      }
      return;
    }
    _relayInbox.ready();
    if (!_relayBootReady.isCompleted) _relayBootReady.complete();
    await _refreshAccountAtBoot();
  }

  void _scheduleAutomaticBackup({
    Duration delay = const Duration(minutes: 2),
  }) {
    if (_automaticBackupTimer?.isActive ?? false) return;
    _automaticBackupTimer = Timer(delay, () async {
      _automaticBackupTimer = null;
      // Never compete with generation/queue work. If the user is actively
      // producing images, wait for another quiet window instead.
      if (busy || generationQueueRunning || queueAdding) {
        _scheduleAutomaticBackup(delay: const Duration(minutes: 1));
        return;
      }
      try {
        await DataBackupService(storage,templateLibrary:templateLibrary).runAutomaticBackup();
      } catch (_) {
        // Automatic backup is best-effort; manual export and import remain
        // available even when the platform file system is temporarily busy.
      }
    });
  }

  // Fetch the account after boot so a slow or blocked network never delays the
  // first frame. Mirrors the old inline fetch: placeholder + status note on
  // failure, no success toast.
  Future<AccountSummary> _fetchAccountPreservingLast(String token) async {
    final id=naiAccounts.active?.profile.id;
    final fresh = await api.fetchAccount(token, settings);
    if (!fresh.stale) {
      if(storage is NovelAiAccountStorage && id!=null && naiAccounts.active?.profile.id==id) {
        await naiAccounts.rememberSummary(id,fresh);
      }
      return fresh;
    }
    // A failed official /user/data refresh must never replace the last real
    // allowance with a fabricated zero/placeholder. Keep the last successful
    // values, but mark them stale so the UI cannot claim a live sync.
    return account.hasToken ? account.copyWith(stale: true) : fresh;
  }

  Future<void> _refreshAccountAtBoot() async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    try {
    final token = await storage.getToken();
    if (token == null || token.isEmpty) return;
    try {
      account = await _fetchAccountPreservingLast(token);
      if (insufficientBalanceAlert != null && account.anlasBalance != null) {
        insufficientBalanceAlert = insufficientBalanceAlert!
            .copyWith(remainingBalance: account.anlasBalance);
      }
      if (account.stale) {
        status = _rt('status.accountSyncStale');
      }
      _scheduleOpusUsageRefresh();
    } catch (error) {
      account = account.hasToken ? account.copyWith(stale:true) : const AccountSummary(hasToken:true,stale:true);
      status = _rf('status.accountReadFailed', {'error': _cleanError(error)});
    }
    notifyListeners();
    _scheduleGenerationQuote();
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  Future<void> dismissNetworkOnboarding() async {
    needsNetworkOnboarding = false;
    await storage.markNetworkOnboardingSeen();
    notifyListeners();
  }

  Timer? _promptTypingTimer;
  Timer? _paramPersistTimer;
  Timer? _previewNotifyTimer;
  DateTime? _lastPreviewNotifyAt;
  bool _pendingPreviewNotify = false;

  // Keep the model synchronous for generation, tools and input method editors.
  // Only the expensive observers, storage write and quote refresh wait for idle.
  void setTypingParam(void Function(GenerateParams p) update) {
    update(params);
    _promptTypingTimer?.cancel();
    _promptTypingTimer = Timer(const Duration(milliseconds: 400), flushPromptTyping);
  }

  /// Updates parameters and UI immediately during continuous slider drags while
  /// debouncing preference serialization and quote requests until drag end.
  void setParamTransient(void Function(GenerateParams p) update) {
    _promptTypingTimer?.cancel();
    _promptTypingTimer = null;
    update(params);
    notifyListeners();
    _paramPersistTimer?.cancel();
    _paramPersistTimer = Timer(
      const Duration(milliseconds: 250),
      flushParamPersistence,
    );
  }

  void flushParamPersistence() {
    if (_paramPersistTimer == null) return;
    _paramPersistTimer!.cancel();
    _paramPersistTimer = null;
    if (_compatibleDisposed) return;
    if (!bootReadFailed) {
      storage.setParams(params);
    }
    _scheduleGenerationQuote();
  }

  void flushPromptTyping() {
    if (_promptTypingTimer == null) return;
    _promptTypingTimer!.cancel();
    _promptTypingTimer = null;
    if (_compatibleDisposed) return;
    notifyListeners();
    if (!bootReadFailed) {
      storage.setParams(params);
    }
    _scheduleGenerationQuote();
  }

  void setParam(void Function(GenerateParams p) update) {
    _promptTypingTimer?.cancel();
    _promptTypingTimer = null;
    _paramPersistTimer?.cancel();
    _paramPersistTimer = null;
    final previousQualityPreset = params.qualityPreset;
    final previousQualityToggle = params.qualityToggle;
    update(params);
    if (params.qualityPreset != previousQualityPreset) {
      params.qualityToggle = params.qualityPreset != 'none';
    } else if (params.qualityToggle != previousQualityToggle) {
      params.qualityPreset = params.qualityToggle ? 'standard' : 'none';
    }
    if (!params.isV5) {
      if (params.qualityPreset == 'light') params.qualityPreset = 'standard';
      params.qualityToggle = params.qualityPreset != 'none';
      params.transparentBackground = false;
    }
    notifyListeners();
    if (!bootReadFailed) {
      storage.setParams(params);
    }
    _scheduleGenerationQuote();
  }

  UiTypography? _uiTypographyPreview;
  UiTypography get effectiveUiTypography=>_uiTypographyPreview??settings.uiTypography;
  void previewUiTypography(UiTypography? value){_uiTypographyPreview=value;notifyListeners();}
  // Typography is local UI state; never schedules a generation quote or a model call.
  Future<void> setUiTypography(UiTypography value) async {
    final next=UiTypography.fromJson(value.toJson());
    try{
      await ensureUiFont(next.font);
      final saved=AppSettings.fromJson({...settings.toJson(),'uiTypography':next.toJson()});
      await storage.setSettings(saved);settings.uiTypography=next;
    }finally{_uiTypographyPreview=null;notifyListeners();}
  }

  Future<void> setSettings(void Function(AppSettings s) update) async {
    update(settings);
    if (!bootReadFailed) {
      await storage.setSettings(settings);
    }
    notifyListeners();
    _scheduleGenerationQuote();
  }

  void markCharacterChanged() {
    if (!bootReadFailed) {
      unawaited(storage
          .setCharacterPrompts(extras.charCaptions)
          .catchError((Object error) {
        status = '$error';
        notifyListeners();
      }));
    }
    markChanged();
  }

  void markChanged() {
    notifyListeners();
    _scheduleGenerationQuote();
    _scheduleToolStatePersist();
  }

  void setI2ISizeMode(String value) {
    i2iSizeMode = value == 'custom' ? 'custom' : 'adaptive';
    _scheduleToolStatePersist();
    notifyListeners();
    _scheduleGenerationQuote();
  }

  void setI2ISourceMode(String value) {
    i2iSourceMode = value == 'latest' ? 'latest' : 'original';
    _showResultInPreview = false;
    _scheduleGenerationQuote();
    _scheduleToolStatePersist();
    notifyListeners();
  }

  void setInpaintSourceMode(String value) {
    if(busy) return;
    final next = value == 'latest' ? 'latest' : 'original';
    final target = next == 'latest'
        ? (comparisonAfter ?? workbenchImage)
        : (i2iOriginalImage ?? workbenchImage);
    final changed = target?.filePath != inpaintInputImage?.filePath;
    inpaintSourceMode = next;
    if (target != null && target.filePath != workbenchImage?.filePath) {
      _showResultInPreview = false;
      workbenchImage = target;
      _latestI2IResult = null;
    }
    if (changed) {inpaintRegion=null;setInpaintEditorData([],false);inpaintEditRevision++;}
    notifyListeners();
  }

  (int, int) get i2iOutputSize {
    final image = i2iInputImage;
    if (image == null || i2iSizeMode == 'custom') {
      return (params.width, params.height);
    }
    return adaptiveNaiImageSize(
      image.width,
      image.height,
      fallbackWidth: params.width,
      fallbackHeight: params.height,
    );
  }

  void setBatchCount(int n) {
    batchCount = n.clamp(1, 999);
    _scheduleToolStatePersist();
    notifyListeners();
    _scheduleGenerationQuote();
  }

  void setBatchIntervalSeconds(int seconds) {
    batchIntervalSeconds = normalizeBatchIntervalSeconds(seconds);
    settings.batchIntervalSeconds = batchIntervalSeconds;
    notifyListeners();
    if (!bootReadFailed) {
      unawaited(storage.setSettings(settings));
    }
  }

  Future<String?> setToken(String token) async {
    try { await addNaiAccount(label: naiAccounts.nextLabel, method: 'token', token: token); return null; }
    catch (_) { return '保存账号失败；请检查输入、系统凭据库和运行中任务'; }
  }
  Future<void> clearToken() => activateNaiAccount(null);

  Future<void> refreshAnlas() async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    try {
    final token = await storage.getToken();
    if (token == null) return;
    try {
      account = await _fetchAccountPreservingLast(token);
      if (insufficientBalanceAlert != null && account.anlasBalance != null) {
        insufficientBalanceAlert = insufficientBalanceAlert!
            .copyWith(remainingBalance: account.anlasBalance);
      }
      if (account.stale) {
        status = _rt('status.accountSyncStale');
      } else {
        status = _rt('status.anlasRefreshed');
      }
      _scheduleOpusUsageRefresh();
    } catch (error) {
      status = _rf('status.anlasRefreshFailed', {'error': _cleanError(error)});
    }
    notifyListeners();
    _scheduleGenerationQuote();
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  void _scheduleOpusUsageRefresh() {
    _opusUsageTimer?.cancel();
    if (!account.hasToken ||
        (account.tierLevel != 3 && account.opusUsage == null && !account.stale)) {
      return;
    }
    _opusUsageTimer = Timer.periodic(
      const Duration(minutes: 1),
      (_) => unawaited(_refreshOpusUsageSilently()),
    );
  }

  Future<void> _refreshOpusUsageSilently() async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    try {
    if (_opusUsageRefreshRunning) return;
    final token = await storage.getToken();
    if (token == null || token.isEmpty) return;
    _opusUsageRefreshRunning = true;
    try {
      final fresh = await _fetchAccountPreservingLast(token);
      // fetchAccount deliberately returns a token-present placeholder on a
      // transient network failure. Keep the last official V5 reading instead
      // of replacing it with that placeholder during the silent minute poll.
      if (fresh.stale) {
        account = fresh;
        notifyListeners();
        return;
      }
      account = fresh;
      notifyListeners();
    } catch (_) {
      // Keep the last successful reading; the visible refresh action reports
      // network errors explicitly.
    } finally {
      _opusUsageRefreshRunning = false;
    }
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  // Preview requests are local drafts; they must not lock the whole workspace.
  Future<AiTextResult> translatePreviewText(String text,
          {String? target, String? sourceLanguage}) async =>
      api.translateText(text, settings,
          target: target,
          sourceLanguage: sourceLanguage,
          baiduSecret: await storage.getBaiduSecret() ?? '');

  Future<String?> translateText(String text, {String? target}) async {
    busy = true;
    status = _rt('status.translating');
    notifyListeners();
    try {
      final result = await api.translateText(
        text,
        settings,
        target: target,
        baiduSecret: await storage.getBaiduSecret() ?? '',
      );
      status = result.message;
      return result.ok ? result.text : null;
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> setSecret(String key, String value) async {
    if (key == 'vision') await storage.setVisionKey(value.trim());
    if (key == 'convert') await storage.setConvertKey(value.trim());
    if (key == 'tag') await storage.setTagKey(value.trim());
    if (key == 'baidu') await storage.setBaiduSecret(value.trim());
  }

  Future<void> setActiveHistoryGroup(String value) async {
    selectedGroupId = groups.any((group) => group.id == value) ? value : '';
    settings.activeHistoryGroupId = selectedGroupId;
    await storage.setSettings(settings);
    notifyListeners();
  }

  Future<void> setGenerationGroup(String value) async {
    generationGroupId = groups.any((group) => group.id == value) ? value : '';
    settings.generationGroupId = generationGroupId;
    await storage.setSettings(settings);
    notifyListeners();
  }

  Future<void> createGenerationGroup(String name) async {
    final trimmed = name.trim();
    if (trimmed.isEmpty) return;
    HistoryGroup? group = groups
        .where((item) => item.name.toLowerCase() == trimmed.toLowerCase())
        .firstOrNull;
    if (group == null) {
      group = HistoryGroup(
        id: DateTime.now().microsecondsSinceEpoch.toString(),
        name: trimmed,
        createdAt: DateTime.now().toIso8601String(),
      );
      groups = [...groups, group];
      await storage.writeGroups(groups);
    }
    generationGroupId = group.id;
    settings.generationGroupId = group.id;
    await storage.setSettings(settings);
    notifyListeners();
  }

  Future<void> addPromptShortcut({
    required String name,
    required String prefix,
    required String suffix,
    required String negativePrompt,
  }) async {
    final cleanName = name.trim();
    if (cleanName.isEmpty) {
      throw Exception(_rt('status.promptTemplateNameRequired'));
    }
    settings.promptShortcuts.add(PromptShortcutTemplate(
      id: '${DateTime.now().microsecondsSinceEpoch}',
      name: cleanName,
      prefix: prefix.trim(),
      suffix: suffix.trim(),
      negativePrompt: negativePrompt.trim(),
    ));
    await storage.setSettings(settings);
    notifyListeners();
  }

  Future<void> removePromptShortcut(String id) async {
    settings.promptShortcuts.removeWhere((item) => item.id == id);
    await storage.setSettings(settings);
    notifyListeners();
  }

  void applyPromptShortcut(PromptShortcutTemplate template) {
    setParam((params) {
      final positive = [
        template.prefix,
        params.positivePrompt,
        template.suffix,
      ].where((value) => value.trim().isNotEmpty).join(', ');
      params.positivePrompt = positive;
      if (template.negativePrompt.trim().isNotEmpty) {
        params.negativePrompt = [
          params.negativePrompt,
          template.negativePrompt,
        ].where((value) => value.trim().isNotEmpty).join(', ');
      }
    });
    status = _rf('status.promptShortcutApplied', {'name': template.name});
  }

  Future<StylePromptPreset> addStylePromptPreset({
    required String name,
    required String prompt,
    String group = 'Default',
  }) async {
    final cleanName = name.trim();
    final cleanPrompt = prompt.trim();
    if (cleanName.isEmpty) {
      throw Exception(_rt('status.promptTemplateNameRequired'));
    }
    final preset = StylePromptPreset(
      id: '${DateTime.now().microsecondsSinceEpoch}',
      name: cleanName,
      prompt: cleanPrompt,
      group: group.trim().isEmpty ? 'Default' : group.trim(),
      createdAt: DateTime.now().toIso8601String(),
      previewImages: [],
    );
    settings.stylePromptPresets.add(preset);
    await storage.setSettings(settings);
    notifyListeners();
    return preset;
  }

  Future<bool> addStylePromptPresetGroup(String rawName) async {
    final name = rawName.trim();
    if (name.isEmpty) return false;
    if (settings.stylePromptPresetGroups
        .any((item) => item.toLowerCase() == name.toLowerCase())) {
      return false;
    }
    settings.stylePromptPresetGroups.add(name);
    await storage.setSettings(settings);
    notifyListeners();
    return true;
  }

  // Stage files first; publish all metadata once, without touching generation inputs.
  Future<void> attachStyleExamplesTogether(Set<String> ids, List<({String path,String name})> files) async {
    final selected=Set<String>.of(ids), sources=List.of(files);
    if(selected.isEmpty || sources.isEmpty) return;
    bool fits(AppSettings s) => selected.every((id){
      final p=s.stylePromptPresets.where((p)=>p.id==id).firstOrNull;
      return p!=null && p.previewImages.length+sources.length<=9;
    });
    if(!fits(settings)) throw StateError('Selection unavailable or preview limit exceeded (9)');
    final staged=<String,List<StylePromptPreviewImage>>{};
    try{
      for(final id in selected){
        final images=staged[id]=[];
        for(final f in sources){
          final image=await storage.copyStylePromptPreviewImage(presetId:id,sourcePath:f.path,sourceName:f.name);
          if(image==null) throw FormatException('Unsupported image: ${f.name}');
          images.add(image);
        }
      }
      await updateStyleLibrary((s){
        if(!fits(s)) throw StateError('Selection changed');
        for(final p in s.stylePromptPresets){
          if(selected.contains(p.id)) p.previewImages=[...p.previewImages,...staged[p.id]!];
        }
      });
    }catch(_){
      for(final entry in staged.entries){
        for(final image in entry.value){await storage.deleteStylePromptPreviewImage(entry.key,image);}
      }
      rethrow;
    }
  }

  Future<void> moveStylePresetsTogether(Set<String> ids, String target) {
    final selected = Set<String>.of(ids);
    if (selected.isEmpty) return Future.value();
    return updateStyleLibrary((s) {
      if (target != 'Default' && !s.stylePromptPresetGroups.contains(target) &&
          !s.stylePromptPresets.any((p) => p.group == target)) throw StateError('Group unavailable');
      if (s.stylePromptPresets.where((p) => selected.contains(p.id)).length != selected.length) {
        throw StateError('Selection changed');
      }
      for (final p in s.stylePromptPresets) {
        if (selected.contains(p.id)) p.group = target;
      }
    });
  }

  Future<void> moveStylePromptPreset(String id, String rawGroup) async {
    final group = rawGroup.trim().isEmpty ? 'Default' : rawGroup.trim();
    final preset =
        settings.stylePromptPresets.where((item) => item.id == id).firstOrNull;
    if (preset == null || preset.group == group) return;
    preset.group = group;
    if (!settings.stylePromptPresetGroups.contains(group)) {
      settings.stylePromptPresetGroups.add(group);
    }
    await storage.setSettings(settings);
    notifyListeners();
  }

  Future<bool> removeStylePromptPresetGroup(String rawGroup) async {
    final group = rawGroup.trim();
    if (group.isEmpty || group == 'Default') return false;
    final removed = settings.stylePromptPresetGroups.remove(group);
    if (!removed) return false;
    for (final preset in settings.stylePromptPresets) {
      if (preset.group == group) preset.group = 'Default';
    }
    await storage.setSettings(settings);
    notifyListeners();
    return true;
  }

  Future<void> addStylePromptPresets(List<StylePromptPreset> presets) async {
    final next = AppSettings.fromJson(settings.toJson());
    next.stylePromptPresets = [...settings.stylePromptPresets, ...presets];
    await storage.setSettings(next);
    settings = next;
    _applyNaiAccount();
    notifyListeners();
  }

  Future<void> renameStylePromptPreset(String id, String rawName) async {
    final name = rawName.trim();
    if (name.isEmpty) return;
    final preset =
        settings.stylePromptPresets.where((p) => p.id == id).firstOrNull;
    if (preset == null) return;
    final previous = preset.name;
    preset.name = name;
    try {
      await storage.setSettings(settings);
    } catch (_) {
      preset.name = previous;
      rethrow;
    }
    notifyListeners();
  }

  Future<void> removeStylePromptPreset(String id) async {
    await storage.deleteStylePromptPreviewImages(id);
    settings.stylePromptPresets.removeWhere((item) => item.id == id);
    await storage.setSettings(settings);
    notifyListeners();
  }

  bool _styleUsageFlushQueued = false;

  void applyStylePromptPreset(StylePromptPreset preset, {bool append = false}) {
    if (append && preset.prompt.trim().isEmpty) return;
    setParam((params) {
      if (!append) {
        params.stylePrompt = preset.prompt;
        return;
      }
      params.stylePrompt = appendStylePrompt(params.stylePrompt, preset.prompt);
    });
    // Increment in-place immediately and persist asynchronously without
    // deep-cloning AppSettings or triggering a second full UI rebuild.
    final live = settings.stylePromptPresets
        .where((p) => p.id == preset.id)
        .firstOrNull;
    if (live != null) live.usageCount++;
    if (_styleUsageFlushQueued || _compatibleDisposed) return;
    _styleUsageFlushQueued = true;
    final next = _styleWrites.catchError((Object _) {}).then((_) async {
      _styleUsageFlushQueued = false;
      if (_compatibleDisposed) return;
      await storage.setSettings(settings);
    }).catchError((Object e) {
      _styleUsageFlushQueued = false;
      if (!_compatibleDisposed) {
        status = '$e';
        notifyListeners();
      }
    });
    _styleWrites = next;
  }

  Future<void> _styleWrites = Future.value();
  Future<void> updateStyleLibrary(void Function(AppSettings) update) {
    final next = _styleWrites.catchError((Object _) {}).then((_) async {
      final copy = AppSettings.fromJson(settings.toJson());
      update(copy);
      await storage.setSettings(copy);
      settings = copy;
      _applyNaiAccount();
      notifyListeners();
    });
    _styleWrites = next;
    return next;
  }

  Future<List<StylePromptPreviewImage>> importStylePromptPreviewImages({
    required StylePromptPreset preset,
    required List<({String path, String name})> sources,
  }) async {
    final available = max(0, 9 - preset.previewImages.length);
    if (available == 0) return const [];
    final imported = <StylePromptPreviewImage>[];
    for (final source in sources.take(available)) {
      final image = await storage.copyStylePromptPreviewImage(
        presetId: preset.id,
        sourcePath: source.path,
        sourceName: source.name,
      );
      if (image != null) imported.add(image);
    }
    if (imported.isEmpty) return const [];
    preset.previewImages =
        [...preset.previewImages, ...imported].take(9).toList();
    await storage.setSettings(settings);
    notifyListeners();
    return imported;
  }

  Future<StylePromptPreviewImage?> replaceStylePromptPreviewImage({
    required StylePromptPreset preset,
    required StylePromptPreviewImage previous,
    required ({String path, String name}) source,
  }) async {
    final imported = await storage.copyStylePromptPreviewImage(
      presetId: preset.id,
      sourcePath: source.path,
      sourceName: source.name,
    );
    if (imported == null) return null;
    await storage.deleteStylePromptPreviewImage(preset.id, previous);
    preset.previewImages = preset.previewImages
        .map((item) => item.id == previous.id ? imported : item)
        .toList();
    await storage.setSettings(settings);
    notifyListeners();
    return imported;
  }

  Future<void> removeStylePromptPreviewImage({
    required StylePromptPreset preset,
    required StylePromptPreviewImage image,
  }) async {
    await storage.deleteStylePromptPreviewImage(preset.id, image);
    preset.previewImages.removeWhere((item) => item.id == image.id);
    await storage.setSettings(settings);
    notifyListeners();
  }

  Future<bool> addPositivePromptPresetGroup(String rawName) async {
    final name = normalizePositivePromptPresetGroup(rawName);
    if (name.isEmpty) return false;
    final groups = collectPositivePromptPresetGroups(
      settings.positivePromptPresetGroups,
      settings.positivePromptPresets,
    );
    if (groups.any((item) => item.toLowerCase() == name.toLowerCase())) {
      return false;
    }
    settings.positivePromptPresetGroups = [...groups, name];
    await storage.setSettings(settings);
    notifyListeners();
    return true;
  }

  Future<bool> renamePositivePromptPresetGroup(
    String oldName,
    String rawNewName,
  ) async {
    final from = normalizePositivePromptPresetGroup(oldName);
    final to = normalizePositivePromptPresetGroup(rawNewName);
    if (from.isEmpty || to.isEmpty || from == to) return false;
    final groups = collectPositivePromptPresetGroups(
      settings.positivePromptPresetGroups,
      settings.positivePromptPresets,
    );
    final fromKey = from.toLowerCase();
    final toKey = to.toLowerCase();
    if (fromKey != toKey &&
        groups.any((item) => item.toLowerCase() == toKey)) {
      return false;
    }
    settings.positivePromptPresetGroups = groups
        .map((item) => item.toLowerCase() == fromKey ? to : item)
        .toList();
    for (final preset in settings.positivePromptPresets) {
      if (normalizePositivePromptPresetGroup(preset.group).toLowerCase() ==
          fromKey) {
        preset.group = to;
      }
    }
    await storage.setSettings(settings);
    notifyListeners();
    return true;
  }

  Future<bool> removePositivePromptPresetGroup(String rawName) async {
    final targetKey = normalizePositivePromptPresetGroup(rawName).toLowerCase();
    if (targetKey.isEmpty) return false;
    final groups = collectPositivePromptPresetGroups(
      settings.positivePromptPresetGroups,
      settings.positivePromptPresets,
    );
    final nextGroups = groups
        .where((item) => item.toLowerCase() != targetKey)
        .toList();
    if (nextGroups.length == groups.length) return false;
    settings.positivePromptPresetGroups = nextGroups;
    for (final preset in settings.positivePromptPresets) {
      if (normalizePositivePromptPresetGroup(preset.group).toLowerCase() ==
          targetKey) {
        preset.group = '';
      }
    }
    await storage.setSettings(settings);
    notifyListeners();
    return true;
  }

  Future<void> movePositivePromptPreset(String id, String rawGroup) async {
    final group = normalizePositivePromptPresetGroup(rawGroup);
    final preset = settings.positivePromptPresets
        .where((item) => item.id == id)
        .firstOrNull;
    if (preset == null ||
        normalizePositivePromptPresetGroup(preset.group) == group) {
      return;
    }
    preset.group = group;
    if (group.isNotEmpty) {
      settings.positivePromptPresetGroups = collectPositivePromptPresetGroups(
        [...settings.positivePromptPresetGroups, group],
        settings.positivePromptPresets,
      );
    }
    await storage.setSettings(settings);
    notifyListeners();
  }

  Future<PositivePromptPreset> savePositivePromptPreset({
    String? id,
    required String name,
    required String prompt,
    String? group,
    List<CharCaptionItem>? captions,
  }) async {
    final cleanPrompt = prompt;
    if (cleanPrompt.trim().isEmpty && (captions?.isEmpty ?? true)) {
      throw ArgumentError('Positive prompt is required.');
    }
    final existingId = id ?? '';
    final cleanGroup =
        group == null ? null : normalizePositivePromptPresetGroup(group);
    final requestedName = name.trim().isEmpty
        ? defaultPositivePromptPresetName(
            cleanPrompt, settings.positivePromptPresets.length + 1)
        : name.trim();
    final cleanName = uniquePositivePromptPresetName(
      settings.positivePromptPresets,
      requestedName,
      excludeId: existingId,
    );
    if (existingId.isNotEmpty) {
      final index = settings.positivePromptPresets
          .indexWhere((preset) => preset.id == existingId);
      if (index >= 0) {
        final preset = settings.positivePromptPresets[index]
          ..name = cleanName
          ..prompt = cleanPrompt;
        if (cleanGroup != null) {
          preset.group = cleanGroup;
        }
        if (captions != null) {
          preset.captions = captions
              .map((c) => CharCaptionItem.fromJson(c.toJson()))
              .toList();
        }
        if (preset.group.isNotEmpty) {
          settings.positivePromptPresetGroups =
              collectPositivePromptPresetGroups(
            [...settings.positivePromptPresetGroups, preset.group],
            settings.positivePromptPresets,
          );
        }
        await storage.setSettings(settings);
        notifyListeners();
        return preset;
      }
    }
    final preset = PositivePromptPreset(
      id: '${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(1 << 20)}',
      name: cleanName,
      group: cleanGroup ?? '',
      prompt: cleanPrompt,
      captions:
          captions?.map((c) => CharCaptionItem.fromJson(c.toJson())).toList(),
      createdAt: DateTime.now().toIso8601String(),
    );
    settings.positivePromptPresets.insert(0, preset);
    if (preset.group.isNotEmpty) {
      settings.positivePromptPresetGroups = collectPositivePromptPresetGroups(
        [...settings.positivePromptPresetGroups, preset.group],
        settings.positivePromptPresets,
      );
    }
    await storage.setSettings(settings);
    notifyListeners();
    return preset;
  }

  Future<void> removePositivePromptPreset(String id) async {
    await storage
        .deleteStylePromptPreviewImages(positivePromptPresetStorageId(id));
    settings.positivePromptPresets.removeWhere((preset) => preset.id == id);
    await storage.setSettings(settings);
    notifyListeners();
  }

  Future<List<StylePromptPreviewImage>> importPositivePromptPresetImages({
    required PositivePromptPreset preset,
    required List<({String path, String name})> sources,
  }) async {
    final available = max(
      0,
      positivePromptPresetImageLimit - preset.previewImages.length,
    );
    if (available == 0) return const [];
    final imported = <StylePromptPreviewImage>[];
    for (final source in sources.take(available)) {
      final image = await storage.copyStylePromptPreviewImage(
        presetId: positivePromptPresetStorageId(preset.id),
        sourcePath: source.path,
        sourceName: source.name,
      );
      if (image != null) imported.add(image);
    }
    if (imported.isEmpty) return const [];
    preset.previewImages = [...preset.previewImages, ...imported]
        .take(positivePromptPresetImageLimit)
        .toList();
    await storage.setSettings(settings);
    notifyListeners();
    return imported;
  }

  Future<void> removePositivePromptPresetImage({
    required PositivePromptPreset preset,
    required StylePromptPreviewImage image,
  }) async {
    await storage.deleteStylePromptPreviewImage(
      positivePromptPresetStorageId(preset.id),
      image,
    );
    preset.previewImages.removeWhere((item) => item.id == image.id);
    await storage.setSettings(settings);
    notifyListeners();
  }

  Future<PendingImageImport> previewImageImport(String path, {bool explicitApply = false}) async {
    if (busy) throw StateError('Cannot import during generation.');
    final revision = ++_workbenchLoadRevision;
    final bytes = await storage.readImage(path);
    final size = readImageDimensions(bytes);
    final report = inspectImageMetadata(await compute(parseImageTextMetadata, bytes));
    final remembered = explicitApply
        ? await storage.selectedMetadataFields({...report.imported.compatibleValuesByKey.keys,
            if (report.characterCaptions.isNotEmpty) 'characters'})
        : await storage.getImageImportFields();
    if (revision != _workbenchLoadRevision || busy) throw StateError('Image selection changed.');
    return PendingImageImport._(path, bytes, size, report, revision, remembered, explicitApply);
  }

  bool canUseImportedImage(PendingImageImport image, ImageImportUse use, Set<String> selected) {
    if (busy || image.revision != _workbenchLoadRevision) return false;
    final keys = selected.intersection(image.fields.keys.toSet());
    final candidate = params.copy();
    image.metadata.imported.selecting(keys).applyTo(candidate);
    final model = candidate.normalized();
    final native = settings.imageProvider != 'openai-images' && settings.relayImageProtocol != 'openai-images';
    return switch(use) {
      ImageImportUse.image => true,
      ImageImportUse.vibe => native && model.supportsVibeTransfer && extras.vibeImages.length < 16,
      ImageImportUse.precise => native && model.supportsPreciseReference,
      ImageImportUse.parameters => keys.isNotEmpty,
    };
  }

  Future<void> confirmImageImport(PendingImageImport image, ImageImportUse use, Set<String> selected) async {
    final available = image.fields.keys.toSet();
    final keys = selected.intersection(available);
    if (!canUseImportedImage(image, use, keys)) throw StateError('Image import is no longer available.');
    final saved = {...image.remembered.difference(available), ...keys};
    // No await between the final capability/revision check and state commit.
    _workbenchLoadRevision++;
    final report = image.metadata;
    switch (use) {
      case ImageImportUse.image:
        workbenchImportedParams = report.imported.isEmpty ? null : report.imported;
        workbenchCharacterCaptions = report.characterCaptions;
        _showResultInPreview = false;
        workbenchImage = WorkingImage(filePath: image.path, width: image.size.$1, height: image.size.$2);
        i2iOriginalImage = workbenchImage;
        _latestI2IResult = null;
        comparisonBefore = comparisonAfter = null;
        comparisonSurface = null;
        comparisonAutoOpenPending = false;
        status = _rt('status.workbenchLoaded');
      case ImageImportUse.vibe:
        extras.vibeImages.add(VibeTransferItem(base64: base64Encode(image.bytes), sourcePath: image.path));
        status = _rt('status.vibeAdded');
      case ImageImportUse.precise:
        extras.preciseReferences.add(PreciseReferenceItem(base64: base64Encode(image.bytes),
          sourcePath: image.path, width: image.size.$1, height: image.size.$2));
        status = _rt('status.preciseAdded');
      case ImageImportUse.parameters:
        break;
    }
    if (keys.isNotEmpty) {
      applyImportedMetadata(report.imported.selecting(keys),
        characterCaptions: keys.contains('characters') ? report.characterCaptions : null,
        exact: true, preserveMissing: true);
    } else {
      notifyListeners();
      _scheduleGenerationQuote();
    }
    if (image.explicitApply) {
      await storage.rememberMetadataFields(available, keys);
    } else if (available.isNotEmpty && !setEquals(saved, image.remembered)) {
      await storage.setImageImportFields(saved);
    }
  }

  Future<void> setWorkbenchPath(
    String filePath, {
    bool applyMetadata = false,
  }) async {
    if (applyMetadata && busy) {
      throw StateError('Cannot restore image parameters during generation.');
    }
    final revision = ++_workbenchLoadRevision;
    final bytes = await storage.readImage(filePath);
    final dims = readImageDimensions(bytes);
    final report =
        inspectImageMetadata(await compute(parseImageTextMetadata, bytes));
    // Stage all decoded data before publishing any state. A later selection,
    // clear, or paid-generation start invalidates only this explicit restore.
    if (applyMetadata && (busy || revision != _workbenchLoadRevision)) {
      throw StateError('Image parameter import cancelled: a newer image or generation started.');
    }
    final imported = report.imported;
    workbenchImportedParams = imported.isEmpty ? null : imported;
    workbenchCharacterCaptions = report.characterCaptions;
    _showResultInPreview = false;
    workbenchImage =
        WorkingImage(filePath: filePath, width: dims.$1, height: dims.$2);
    i2iOriginalImage = workbenchImage;
    _latestI2IResult = null;
    comparisonBefore=null;comparisonAfter=null;comparisonSurface=null;comparisonAutoOpenPending=false;
    if (applyMetadata && !imported.isEmpty) {
      applyImportedMetadata(
        imported,
        characterCaptions: report.characterCaptions,
        exact: true,
        preserveMissing: true,
      );
      return;
    }
    status = _rt('status.workbenchLoaded');
    notifyListeners();
    _scheduleGenerationQuote();
  }

  /// An explicit favorite apply restores parameters. History and
  /// ordinary history selection deliberately retain the current form values.
  Future<void> importGenerationImage(String path) =>
      setWorkbenchPath(path, applyMetadata: true);

  List<HistoryItem>? _previewHistoryCache;
  List<HistoryItem>? _previewHistorySource;
  int _previewHistorySourceLength = -1;
  String? _previewHistoryHeadId;
  String? _previewHistoryGroup;

  // Pure in-memory group filter cached across rebuilds. Never run synchronous
  // File.existsSync() across thousands of history entries on the UI thread;
  // missing files are handled by Image.errorBuilder and bounded reconciliation.
  List<HistoryItem> get generationPreviewHistory {
    final headId = history.isEmpty ? null : history.first.id;
    if (identical(_previewHistorySource, history) &&
        _previewHistorySourceLength == history.length &&
        _previewHistoryHeadId == headId &&
        _previewHistoryGroup == selectedGroupId &&
        _previewHistoryCache != null) {
      return _previewHistoryCache!;
    }
    _previewHistorySource = history;
    _previewHistorySourceLength = history.length;
    _previewHistoryHeadId = headId;
    _previewHistoryGroup = selectedGroupId;
    _previewHistoryCache = selectedGroupId.isEmpty
        ? List<HistoryItem>.unmodifiable(history)
        : List<HistoryItem>.unmodifiable(
            history.where((item) => item.groupId == selectedGroupId),
          );
    return _previewHistoryCache!;
  }

  Future<void> setWorkbenchFromHistory(HistoryItem item) async {
    current = item;
    await setWorkbenchPath(item.filePath);
  }

  void clearWorkbench() {
    _workbenchLoadRevision++;
    workbenchImage = null;
    i2iOriginalImage = null;
    _latestI2IResult = null;
    workbenchImportedParams = null;
    workbenchCharacterCaptions = const [];
    status = _rt('status.workbenchCleared');
    notifyListeners();
    _scheduleGenerationQuote();
  }

  void applyWorkbenchMetadata() {
    final imported = workbenchImportedParams;
    if (imported == null || imported.isEmpty) {
      status = _rt('status.noMetadata');
      notifyListeners();
      return;
    }
    applyImportedMetadata(
      imported,
      characterCaptions: workbenchCharacterCaptions,
      exact: true,
      preserveMissing: true,
    );
  }

  void applyImportedMetadata(
    ImportedGenerateParams imported, {
    List<CharCaptionItem>? characterCaptions,
    bool exact = false,
    bool preserveMissing = false,
  }) {
    _reuseHistoryRevision++;
    if (imported.isEmpty && !(exact && characterCaptions?.isNotEmpty == true)) {
      status = _rt('status.noMetadata');
      notifyListeners();
      return;
    }
    imported.applyTo(params);
    if (imported.stylePrompt == '' && imported.positivePrompt != null) {
      final split = restoreSavedStyle(imported.positivePrompt!, settings.stylePromptPresets.map((p) => p.prompt));
      if (split != null) {
        params.stylePrompt = split.style;
        params.positivePrompt = split.positive;
      }
    }
    if (exact) {
      final restoredCaptions = (characterCaptions ?? const [])
          .take(params.maxCharacterPrompts)
          .map((item) => CharCaptionItem(
                enabled: item.enabled,
                name: item.name,
                prompt: item.prompt,
                negativePrompt: item.negativePrompt,
                useCoords: item.useCoords,
                x: item.x,
                y: item.y,
              ))
          .toList();
      if (!preserveMissing || restoredCaptions.isNotEmpty) {
        extras.charCaptions = restoredCaptions;
      }
      if (!preserveMissing) {
        extras
          ..vibeImages.clear()
          ..preciseReferences.clear();
      }
    }
    params = params.normalized();
    unawaited(storage.setParams(params));
    unawaited(storage.setCharacterPrompts(extras.charCaptions));
    status = _rt('status.metadataRestored');
    notifyListeners();
    _scheduleGenerationQuote();
  }

  static List<CharCaptionItem>? _savedCharCaptions(Map<String, dynamic> raw) {
    final list = raw['charCaptions'];
    if (list is! List) return null;
    final output = <CharCaptionItem>[];
    for (final entry in list) {
      if (entry is Map) {
        output.add(CharCaptionItem.fromJson(Map<String, dynamic>.from(entry)));
      }
    }
    return output;
  }

  static bool _hasNovelAiV4Prompt(Map<String, String> metadata) {
    try {
      final decoded =
          jsonDecode(metadata['Comment'] ?? metadata['comment'] ?? '{}');
      return decoded is Map && decoded['v4_prompt'] is Map;
    } catch (_) {
      return false;
    }
  }

  /// Reuses a history item's generation parameters including character prompts
  /// and coordinates. Newer records restore directly from persisted history
  /// params; older records fall back to reading embedded local image metadata.
  Future<void> reuseHistoryParams(HistoryItem item) async {
    final revision = ++_reuseHistoryRevision;
    final reused = GenerateParams.fromJson(item.params);
    setParam((current) {
      current
        ..model = reused.model
        ..positivePrompt = reused.positivePrompt
        ..width = reused.width
        ..height = reused.height
        ..steps = reused.steps
        ..cfgScale = reused.cfgScale
        ..cfgRescale = reused.cfgRescale
        ..sampler = reused.sampler
        ..noiseSchedule = reused.noiseSchedule
        ..seed = reused.seed
        ..seedMode = reused.seedMode
        ..ucPreset = reused.ucPreset
        ..qualityPreset = reused.qualityPreset
        ..qualityToggle = reused.qualityToggle
        ..transparentBackground = reused.transparentBackground
        ..smea = reused.smea
        ..smeaDyn = reused.smeaDyn
        ..variety = reused.variety
        ..fileNamePrefix = reused.fileNamePrefix;
      if (!settings.lockStylePrompt) current.stylePrompt = reused.stylePrompt;
      if (!settings.lockNegativePrompt) {
        current.negativePrompt = reused.negativePrompt;
      }
    });
    final savedCaptions = _savedCharCaptions(item.params);
    if (savedCaptions != null) {
      extras.charCaptions = savedCaptions.take(params.maxCharacterPrompts).toList();
      unawaited(storage.setCharacterPrompts(extras.charCaptions));
      notifyListeners();
      _scheduleGenerationQuote();
      return;
    }
    if (item.filePath.isEmpty) return;
    try {
      final bytes = await storage.readImage(item.filePath);
      final rawMeta = await compute(parseImageTextMetadata, bytes);
      if (revision != _reuseHistoryRevision || busy) return;
      final parsed = parseNovelAiCharacterCaptions(rawMeta);
      if (parsed.isNotEmpty || _hasNovelAiV4Prompt(rawMeta)) {
        extras.charCaptions = parsed.take(params.maxCharacterPrompts).toList();
        unawaited(storage.setCharacterPrompts(extras.charCaptions));
        notifyListeners();
        _scheduleGenerationQuote();
      }
    } catch (_) {
      // Missing/offline original file must not fail history parameter reuse.
    }
  }

  void setAitagCompatibleParams(Set<String> values) {
    aitagCompatibleParams =
        values.where(importedGenerateParamKeys.contains).toSet();
    unawaited(storage.setAitagCompatibleParams(aitagCompatibleParams));
    notifyListeners();
  }

  void clearComparison() {
    comparisonBefore = null;
    comparisonAfter = null;
    comparisonSurface = null;comparisonAutoOpenPending=false;
    notifyListeners();
  }

  void addCharacter() {
    if (extras.charCaptions.length >= params.maxCharacterPrompts) return;
    extras.charCaptions.add(CharCaptionItem(
      useCoords: extras.charCaptions.any((caption) => caption.useCoords),
    ));
    unawaited(storage.setCharacterPrompts(extras.charCaptions));
    notifyListeners();
    _scheduleGenerationQuote();
  }

  void removeCharacter(int index) {
    if (index < 0 || index >= extras.charCaptions.length) return;
    extras.charCaptions.removeAt(index);
    unawaited(storage.setCharacterPrompts(extras.charCaptions));
    notifyListeners();
    _scheduleGenerationQuote();
  }

  String? importVibeFile(String text) {
    try {
      final refs = parseVibeFile(text);
      if (extras.vibeImages.length + refs.length > 16) {
        return _rt('status.vibeLimit');
      }
      extras.vibeImages.addAll(refs);
      notifyListeners();
      _scheduleGenerationQuote();
      return null;
    } catch (error) {
      return error.toString();
    }
  }

  Future<String?> addVibeImage(String filePath) async {
    if (extras.vibeImages.length >= 16) return _rt('status.vibeLimit');
    try {
      final bytes = await storage.readImage(filePath);
      readImageDimensions(bytes);
      // Another read or bundle import may have filled the last slot while waiting.
      if (extras.vibeImages.length >= 16) return _rt('status.vibeLimit');
      extras.vibeImages.add(VibeTransferItem(
        base64: base64Encode(bytes),
        sourcePath: filePath,
      ));
      status = _rt('status.vibeAdded');
      notifyListeners();
      _scheduleGenerationQuote();
      return null;
    } catch (_) {
      return _rt('error.readReference');
    }
  }

  Future<String?> addPreciseReference(String filePath) async {
    try {
      final bytes = await storage.readImage(filePath);
      final dims = readImageDimensions(bytes);
      extras.preciseReferences.add(PreciseReferenceItem(
        base64: base64Encode(bytes),
        sourcePath: filePath,
        width: dims.$1,
        height: dims.$2,
      ));
      status = _rt('status.preciseAdded');
      notifyListeners();
      _scheduleGenerationQuote();
      return null;
    } catch (_) {
      return _rt('error.readPreciseReference');
    }
  }

  void updateVibeImage(
    int index, {
    double? infoExtracted,
    double? strength,
  }) {
    if (index < 0 || index >= extras.vibeImages.length) return;
    extras.vibeImages[index] = extras.vibeImages[index].copyWith(
      infoExtracted: infoExtracted,
      strength: strength,
    );
    notifyListeners();
    _scheduleGenerationQuote();
  }

  void updatePreciseReference(
    int index, {
    String? type,
    double? strength,
    double? fidelity,
    double? informationExtracted,
  }) {
    if (index < 0 || index >= extras.preciseReferences.length) return;
    extras.preciseReferences[index] = extras.preciseReferences[index].copyWith(
      type: type,
      strength: strength,
      fidelity: fidelity,
      informationExtracted: informationExtracted,
    );
    notifyListeners();
    _scheduleGenerationQuote();
  }

  void removeVibeImage(int index) {
    if (index < 0 || index >= extras.vibeImages.length) return;
    extras.vibeImages.removeAt(index);
    notifyListeners();
    _scheduleGenerationQuote();
  }

  void removePreciseReference(int index) {
    if (index < 0 || index >= extras.preciseReferences.length) return;
    extras.preciseReferences.removeAt(index);
    notifyListeners();
    _scheduleGenerationQuote();
  }

  Future<void> _referencePresetMutationTail = Future<void>.value();

  // Serialize the whole copy/metadata/publish transaction. Pending changes are
  // invisible, and a failed write never poisons later mutations or drops a save.
  Future<T> _referencePresetMutation<T>(Future<T> Function() work) {
    final pending = _referencePresetMutationTail.then((_) => work());
    _referencePresetMutationTail =
        pending.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return pending;
  }

  Future<void> _commitReferencePresetLibrary(
      List<String> groups, List<ReferencePreset> presets) async {
    final next = ReferencePresetLibrary(
      groups: List<String>.of(groups),
      presets: List<ReferencePreset>.of(presets),
    );
    await storage.setReferencePresetLibrary(next);
    referencePresetGroups = next.groups;
    referencePresets = next.presets;
  }

  Future<void> _appendReferencePresets(List<ReferencePreset> additions,
      {List<String> groups = const []}) {
    final nextGroups = <String>{
      ...referencePresetGroups,
      ...groups,
      for (final preset in additions) preset.group,
    }.where((value) => value.isNotEmpty).toList()
      ..sort();
    return _commitReferencePresetLibrary(
        nextGroups, [...referencePresets, ...additions]);
  }

  Future<void> _discardReferencePresetImage(String? path) async {
    if (path == null) return;
    try {
      await storage.deleteReferencePresetImage(ReferencePreset(
        id: '',
        name: '',
        group: '',
        kind: ReferencePresetKind.precise,
        filePath: path,
        createdAt: '',
      ));
    } catch (_) {
      // Cleanup must not hide the metadata failure or remove an existing asset.
    }
  }

  Future<String?> addReferencePresetGroup(String value) async {
    return _referencePresetMutation(() async {
      final group = value.trim();
      if (group.isEmpty) return _rt('referencePresets.groupRequired');
      try {
        if (!referencePresetGroups.contains(group)) {
          final nextGroups = [...referencePresetGroups, group]..sort();
          await _commitReferencePresetLibrary(nextGroups, referencePresets);
          notifyListeners();
        }
        return null;
      } catch (_) {
        return _rt('referencePresets.saveFailed');
      }
    });
  }

  Future<void> deleteReferencePresetGroup(String value) async {
    return _referencePresetMutation(() async {
      final group = value.trim();
      if (group.isEmpty || !referencePresetGroups.contains(group)) return;
      final nextGroups =
          referencePresetGroups.where((item) => item != group).toList();
      final nextPresets = referencePresets
          .map((preset) =>
              preset.group == group ? preset.copyWith(group: '') : preset)
          .toList();
      await _commitReferencePresetLibrary(nextGroups, nextPresets);
      notifyListeners();
    });
  }

  String _newReferencePresetId() =>
      '${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(1 << 30)}';

  Future<String?> saveVibeReferencePreset(
    int index, {
    required String name,
    String group = '',
  }) async {
    if (index < 0 || index >= extras.vibeImages.length) {
      return _rt('referencePresets.sourceMissing');
    }
    final title = name.trim();
    if (title.isEmpty) return _rt('referencePresets.nameRequired');
    final item = extras.vibeImages[index];
    return _referencePresetMutation(() async {
      String? persistedPath;
      try {
        final id = _newReferencePresetId();
        final path = await storage.persistReferencePresetImage(
          presetId: id,
          bytes: base64Decode(item.base64),
          sourcePath: item.sourcePath,
        );
        persistedPath = path;
        final cleanGroup = group.trim();
        final preset = ReferencePreset(
          id: id,
          name: title,
          group: cleanGroup,
          kind: ReferencePresetKind.vibe,
          filePath: path,
          createdAt: DateTime.now().toIso8601String(),
          infoExtracted: item.infoExtracted,
          strength: item.strength,
        );
        await _appendReferencePresets([preset]);
        status = _rt('referencePresets.saved');
        notifyListeners();
        return null;
      } catch (_) {
        await _discardReferencePresetImage(persistedPath);
        return _rt('referencePresets.saveFailed');
      }
    });
  }

  Future<String?> savePreciseReferencePreset(
    int index, {
    required String name,
    String group = '',
  }) async {
    if (index < 0 || index >= extras.preciseReferences.length) {
      return _rt('referencePresets.sourceMissing');
    }
    final title = name.trim();
    if (title.isEmpty) return _rt('referencePresets.nameRequired');
    final item = extras.preciseReferences[index];
    return _referencePresetMutation(() async {
      String? persistedPath;
      try {
        final id = _newReferencePresetId();
        final path = await storage.persistReferencePresetImage(
          presetId: id,
          bytes: base64Decode(item.base64),
          sourcePath: item.sourcePath,
        );
        persistedPath = path;
        final cleanGroup = group.trim();
        final preset = ReferencePreset(
          id: id,
          name: title,
          group: cleanGroup,
          kind: ReferencePresetKind.precise,
          filePath: path,
          createdAt: DateTime.now().toIso8601String(),
          preciseType: item.type,
          strength: item.strength,
          fidelity: item.fidelity,
          informationExtracted: item.informationExtracted,
          width: item.width,
          height: item.height,
        );
        await _appendReferencePresets([preset]);
        status = _rt('referencePresets.saved');
        notifyListeners();
        return null;
      } catch (_) {
        await _discardReferencePresetImage(persistedPath);
        return _rt('referencePresets.saveFailed');
      }
    });
  }

  Future<String?> saveReferencePresetFromPath(
    String sourcePath, {
    required ReferencePresetKind kind,
    required String name,
    String group = '',
    double infoExtracted = 1,
    double strength = 1,
    String preciseType = 'character',
    double fidelity = 1,
    double informationExtracted = 1,
  }) async {
    return _referencePresetMutation(() async {
      final title = name.trim();
      if (title.isEmpty) return _rt('referencePresets.nameRequired');
      String? persistedPath;
      try {
        final source = File(sourcePath);
        if (!source.existsSync()) return _rt('referencePresets.sourceMissing');
        final bytes = await storage.readImage(source.path);
        final dimensions = decodeImageDimensions(bytes);
        final id = _newReferencePresetId();
        final path = await storage.persistReferencePresetImage(
          presetId: id,
          bytes: bytes,
          sourcePath: sourcePath,
        );
        persistedPath = path;
        final cleanGroup = group.trim();
        final preset = ReferencePreset(
          id: id,
          name: title,
          group: cleanGroup,
          kind: kind,
          filePath: path,
          createdAt: DateTime.now().toIso8601String(),
          infoExtracted: infoExtracted.clamp(0, 1).toDouble(),
          strength: strength.clamp(0, kind == ReferencePresetKind.precise ? 5 : 1).toDouble(),
          preciseType: preciseType,
          fidelity: fidelity.clamp(0, 1).toDouble(),
          informationExtracted: informationExtracted.clamp(0, 1).toDouble(),
          width: dimensions.$1,
          height: dimensions.$2,
        );
        await _appendReferencePresets([preset]);
        status = _rt('referencePresets.saved');
        notifyListeners();
        return null;
      } catch (_) {
        await _discardReferencePresetImage(persistedPath);
        return _rt('referencePresets.saveFailed');
      }
    });
  }

  Future<String?> saveDownloadedPreciseReferencePreset({
    required Uint8List bytes,
    required String sourceId,
    required String name,
    required String group,
    required int width,
    required int height,
    Map<String, String> sourceNames = const {},
    Map<String, String> sourceGameNames = const {},
    String sourceGameId = '',
    String sourceCategory = '',
  }) async {
    return _referencePresetMutation(() async {
      if (referencePresets.any((preset) => preset.sourceId == sourceId)) {
        return null;
      }
      final title = name.trim();
      if (title.isEmpty || bytes.isEmpty) {
        return _rt('referencePresets.saveFailed');
      }
      String? persistedPath;
      try {
        final dimensions = decodeImageDimensions(bytes);
        if (dimensions.$1 <= 0 || dimensions.$2 <= 0) {
          return _rt('referencePresets.saveFailed');
        }
        final id = _newReferencePresetId();
        final path = await storage.persistReferencePresetImage(
          presetId: id,
          bytes: bytes,
          sourcePath: '$sourceId.png',
        );
        persistedPath = path;
        final cleanGroup = group.trim();
        final preset = ReferencePreset(
          id: id,
          name: title,
          group: cleanGroup,
          kind: ReferencePresetKind.precise,
          filePath: path,
          createdAt: DateTime.now().toIso8601String(),
          sourceId: sourceId,
          preciseType: 'character',
          strength: 1,
          fidelity: 1,
          informationExtracted: 1,
          width: width > 0 ? width : dimensions.$1,
          height: height > 0 ? height : dimensions.$2,
          sourceNames: sourceNames,
          sourceGameNames: sourceGameNames,
          sourceGameId: sourceGameId,
          sourceCategory: sourceCategory,
        );
        await _appendReferencePresets([preset]);
        status = _rt('referencePresets.saved');
        notifyListeners();
        return null;
      } catch (_) {
        await _discardReferencePresetImage(persistedPath);
        return _rt('referencePresets.saveFailed');
      }
    });
  }

  Future<String?> applyReferencePreset(String id) async {
    final matches = referencePresets.where((preset) => preset.id == id);
    if (matches.isEmpty) return _rt('referencePresets.sourceMissing');
    final preset = matches.first;
    if (preset.kind == ReferencePresetKind.vibe &&
        extras.vibeImages.length >= 16) {
      return _rt('status.vibeLimit');
    }
    try {
      final file = File(preset.filePath);
      if (!file.existsSync()) throw const FileSystemException();
      final encoded = base64Encode(await storage.readImage(file.path));
      if (preset.kind == ReferencePresetKind.vibe) {
        if (extras.vibeImages.length >= 16) return _rt('status.vibeLimit');
        extras.vibeImages.add(VibeTransferItem(
          base64: encoded,
          infoExtracted: preset.infoExtracted,
          strength: preset.strength,
          sourcePath: preset.filePath,
        ));
      } else {
        extras.preciseReferences.add(PreciseReferenceItem(
          base64: encoded,
          type: preset.preciseType,
          strength: preset.strength,
          fidelity: preset.fidelity,
          informationExtracted: 1,
          sourcePath: preset.filePath,
          width: preset.width,
          height: preset.height,
        ));
      }
      status = _rt('referencePresets.applied');
      notifyListeners();
      _scheduleGenerationQuote();
      return null;
    } catch (_) {
      return _rt('referencePresets.sourceMissing');
    }
  }

  Future<void> deleteReferencePreset(String id) async {
    return _referencePresetMutation(() async {
      final matches = referencePresets.where((preset) => preset.id == id);
      if (matches.isEmpty) return;
      final preset = matches.first;
      await _commitReferencePresetLibrary(referencePresetGroups,
          referencePresets.where((preset) => preset.id != id).toList());
      // Removing the durable record commits before removing its owned image.
      // A failed metadata write therefore leaves both old metadata and pixels.
      if (!referencePresets.any((item) => item.filePath == preset.filePath)) {
        await _discardReferencePresetImage(preset.filePath);
      }
      notifyListeners();
    });
  }

  Future<String?> moveReferencePresetToGroup(String id, String value) async {
    return _referencePresetMutation(() async {
      final index = referencePresets.indexWhere((preset) => preset.id == id);
      if (index < 0) return _rt('referencePresets.sourceMissing');
      final group = value.trim();
      final nextGroups = <String>{...referencePresetGroups, group}
          .where((value) => value.isNotEmpty)
          .toList()
        ..sort();
      final nextPresets = List<ReferencePreset>.of(referencePresets);
      nextPresets[index] = nextPresets[index].copyWith(group: group);
      try {
        await _commitReferencePresetLibrary(nextGroups, nextPresets);
        status = _rt('referencePresets.moved');
        notifyListeners();
        return null;
      } catch (_) {
        return _rt('referencePresets.saveFailed');
      }
    });
  }

  Future<File> exportReferencePresets({String? presetId, String? group}) {
    final selected = presetId != null
        ? referencePresets.where((preset) => preset.id == presetId).toList()
        : group != null
            ? referencePresets.where((preset) => preset.group == group).toList()
            : List<ReferencePreset>.of(referencePresets);
    final selectedGroups = group != null
        ? <String>[if (group.isNotEmpty) group]
        : presetId != null
            ? <String>[
                for (final preset in selected)
                  if (preset.group.isNotEmpty) preset.group
              ]
            : List<String>.of(referencePresetGroups);
    return storage.exportReferencePresetArchive(
      presets: selected,
      groups: selectedGroups.toSet().toList(),
      label: presetId != null
          ? selected.firstOrNull?.name ?? 'reference-preset'
          : group?.isNotEmpty == true
              ? group!
              : 'reference-presets',
    );
  }

  Future<String?> importReferencePresets(String filePath) async {
    return _referencePresetMutation(() async {
      ReferencePresetImport? imported;
      try {
        imported = await storage.importReferencePresetArchive(filePath);
        await _appendReferencePresets(imported.presets,
            groups: imported.groups);
        status = _rf('referencePresets.imported', {
          'count': imported.presets.length,
        });
        notifyListeners();
        return null;
      } catch (_) {
        for (final preset in imported?.presets ?? <ReferencePreset>[]) {
          await _discardReferencePresetImage(preset.filePath);
        }
        return _rt('referencePresets.importFailed');
      }
    });
  }

  Future<void> runTextOrImage() async {
    if (workbenchImage == null) {
      await generate();
    } else {
      await generateI2I();
    }
  }

  void setInpaintSizeMode(String mode) { inpaintSizeMode = mode == 'custom' ? 'custom' : 'original'; markChanged(); }
  void setInpaintCustomSize(InpaintSize size) { inpaintCustomSize = size; markChanged(); }

  GenerateParams get inpaintOutputParams {
    final source = inpaintInputImage;
    if (source == null) throw FormatException(inpaintSizeText(settings.language)['missing']!);
    final size = inpaintSizePlan(inpaintSizeMode,inpaintCustomSize,(width:source.width,height:source.height),region:inpaintRegion,language:settings.language).requestSize;
    return params.copy()..model=inpaintModel.replaceFirst(RegExp(r'-inpainting$'),'')..width = size.width..height = size.height;
  }

  bool get usesRelayBillingReference => naiAccounts.active?.profile.relay == true;
  AnlasQuote _billingPreview(AnlasQuote quote) => usesRelayBillingReference
      ? quote.asRelayReference(settings.language) : quote;

  AnlasQuote get inpaintAnlasQuote {
    try { return _billingPreview(calculateInpaintAnlas(
        params: inpaintOutputParams,
        account: account,
        image: workbenchImage,
        inpaintModel: inpaintModel,
        strength: inpaintStrength,
        extras: extras.copy(),
        alreadyEncodedVibes: api.countCachedVibes(inpaintModel, extras),
        language: settings.language,
      )); } on FormatException catch (e) {
      return AnlasQuote(ok: false, source: AnlasQuoteSource.unavailable, message: e.message);
    }
  }

  AnlasQuote get upscaleAnlasQuote => _billingPreview(calculateUpscaleAnlas(
        image: workbenchImage,
        account: account,
        scale: upscaleScale,
        language: settings.language,
      ));

  AnlasQuote get directorAnlasQuote => _billingPreview(calculateDirectorAnlas(
        tool: directorTool,
        account: account,
        language: settings.language,
      ));

  void _scheduleGenerationQuote() {
    if (!booted) return;
    if(stationBilling){
      final key=_stationPriceKey();
      if(key==_stationKey) return;
      _stationKey=key;stationPerImage=null;quoteLoading=true;++_quoteVersion;notifyListeners();
    }else{_stationKey=null;stationPerImage=null;}
    _quoteTimer?.cancel();
    _quoteTimer = Timer(const Duration(milliseconds: 350), () {
      refreshGenerationQuote();
    });
  }

  void _scheduleToolStatePersist() {
    if (!booted || bootReadFailed) return;
    _toolPersistTimer?.cancel();
    _toolPersistTimer =
        Timer(const Duration(milliseconds: 400), persistToolState);
  }

  /// Persists the last-used tool selections (reverse/convert mode, inpaint /
  /// upscale / director options) so they survive an app restart, mirroring the
  /// desktop's `lastGenerationState`.
  void restoreI2IState() {
    i2i = I2IParams(); i2iSizeMode = 'adaptive'; i2iSourceMode = 'original';
    if (!settings.persistI2IParams) return;
    final saved = settings.lastGenerationState;
    final raw = saved['i2iParams'] is Map ? saved['i2iParams'] as Map : const {};
    double number(String key,double fallback,double max) {final v=raw[key];return v is num && v.isFinite ? v.toDouble().clamp(0,max) : fallback;}
    i2i = I2IParams(strength:number('strength',.7,1),noise:number('noise',0,.99),extraNoiseSeed:number('extraNoiseSeed',0,2147483647).round());
    // Enhance is a temporary paid operation and must never persist as active.
    i2iSizeMode = saved['i2iSizeMode']=='custom'?'custom':'adaptive';
    i2iSourceMode = saved['i2iSourceMode']=='latest'?'latest':'original';
  }

  Future<void> persistToolState() async {
    if (bootReadFailed) return;
    settings.lastGenerationState = {...settings.lastGenerationState,
      'batchCount': batchCount,
      'i2iParams': {'strength':i2i.strength,'noise':i2i.noise,'extraNoiseSeed':i2i.extraNoiseSeed,'upscaledEnhance':false},
      'i2iSizeMode':i2iSizeMode,'i2iSourceMode':i2iSourceMode,
      'inpaintEngine':inpaintEngine,
      'inpaintSizeMode': inpaintSizeMode,
      'inpaintCustomSize': {'width': inpaintCustomSize.width, 'height': inpaintCustomSize.height}};
    settings
      ..reversePromptMode = reverseMode.value
      ..convertPromptMode = convertMode.value
      ..inpaintModel = inpaintModel
      ..inpaintStrength = inpaintStrength
      ..inpaintNoise = inpaintNoise
      ..inpaintPositivePrompt = inpaintPositivePrompt
      ..upscaleScale = upscaleScale
      ..directorTool = directorTool
      ..augmentDefry = augmentOptions.defry
      ..augmentColorizePrompt = augmentOptions.colorizePrompt
      ..augmentEmotion = augmentOptions.emotion
      ..augmentEmotionLevel = augmentOptions.emotionLevel;
    await storage.setSettings(settings);
  }

  Future<AnlasQuote> _quoteFor(
    String token,
    GenerateParams quoteParams,
    GenerateExtras quoteExtras,
    int count,
    AccountSummary quoteAccount, {
    bool imageToImage = false,
  }) async {
    final local = _billingPreview(calculateImageGenerationAnlas(
      params: quoteParams,
      account: quoteAccount,
      forcePaid: usesRelayBillingReference,
      extras: quoteExtras,
      batchCount: count,
      imageToImage: imageToImage,
      upscaledEnhance: imageToImage && i2i.upscaledEnhance,
      strength: i2i.strength,
      alreadyEncodedVibes: api.countCachedVibes(quoteParams.model, quoteExtras),
      preciseReferenceCount: quoteExtras.preciseReferences.length,
      language: settings.language,
    ));
    if (usesRelayBillingReference || imageToImage ||
        quoteExtras.vibeImages.isNotEmpty ||
        quoteExtras.preciseReferences.isNotEmpty) {
      return local;
    }
    final official = await api.requestOfficialGenerationPrice(
      token,
      settings,
      quoteParams,
    );
    return official == null
        ? local
        : local.asOfficial(official,
            samples: count, language: settings.language);
  }

  Future<void> refreshGenerationQuote() async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    try {
    final version = ++_quoteVersion;
    if (settings.imageProvider == 'openai-images' && workbenchImage == null) {
      generationQuote = null; quoteLoading = false; notifyListeners(); return;
    }
    final token = await storage.getToken();
    if (token == null || token.isEmpty || !account.hasToken) {
      if (version == _quoteVersion) {
        generationQuote = null;
        stationPerImage=null;_stationKey=null;
        quoteLoading = false;
        notifyListeners();
      }
      return;
    }

    if(version!=_quoteVersion || _compatibleDisposed) return;
    if(stationBilling){
      final key=_stationPriceKey();_stationKey=key;stationPerImage=null;quoteLoading=true;notifyListeners();
      int? price;
      try{price=await (api as NovelAiAccountApi).requestStationPrice(token,settings,_stationPayload());}
      catch(_){/* Keep unavailable distinct from a legitimate zero-point price. */}
      if(!_compatibleDisposed && version==_quoteVersion && key==_stationPriceKey() && stationBilling){
        stationPerImage=price;quoteLoading=false;notifyListeners();
      }
      return;
    }
    final quoteParams = params.copy();
    final quoteExtras = extras.copy();
    final imageToImage = workbenchImage != null;
    if (imageToImage && i2iSizeMode == 'adaptive') {
      final size = i2iOutputSize;
      quoteParams
        ..width = size.$1
        ..height = size.$2;
    }
    final count = batchCount.clamp(1, 999);
    generationQuote = _billingPreview(calculateImageGenerationAnlas(
      params: quoteParams,
      account: account,
      forcePaid: usesRelayBillingReference,
      extras: quoteExtras,
      batchCount: count,
      imageToImage: imageToImage,
      upscaledEnhance: imageToImage && i2i.upscaledEnhance,
      strength: i2i.strength,
      alreadyEncodedVibes: api.countCachedVibes(quoteParams.model, quoteExtras),
      preciseReferenceCount: quoteExtras.preciseReferences.length,
      language: settings.language,
    ));
    quoteLoading = !usesRelayBillingReference && !imageToImage &&
        quoteExtras.vibeImages.isEmpty &&
        quoteExtras.preciseReferences.isEmpty;
    notifyListeners();

    final quote = await _quoteFor(
      token,
      quoteParams,
      quoteExtras,
      count,
      account,
      imageToImage: imageToImage,
    );
    if (version != _quoteVersion) return;
    generationQuote = quote;
    quoteLoading = false;
    notifyListeners();
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  Future<void> generate() async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    final initialHistoryGroupId = generationGroupId;
    _naiOperationCount++;
    final stopEpoch = _stopEpoch;
    _preparingGeneration++;
    try {
    if (busy) return;
    if (settings.imageProvider == 'openai-images') { await _generateCompatible(); return; }
    final token = await storage.getToken();
    if(busy) return;
    if (token == null || token.isEmpty) {
      status = _rt('error.tokenRequired');
      _reportGenerationNotice(status);
      notifyListeners();
      return;
    }
    if (params.positivePrompt.trim().isEmpty) {
      status = _rt('error.positiveRequired');
      _reportGenerationNotice(status);
      notifyListeners();
      return;
    }
    final referenceError = _referenceValidationError();
    if (referenceError != null) {
      status = referenceError;
      _reportGenerationNotice(status);
      notifyListeners();
      return;
    }

    final initialTotal = batchCount.clamp(1, 999);
    final initialBatchIntervalSeconds = initialTotal > 1
        ? normalizeBatchIntervalSeconds(batchIntervalSeconds)
        : 0;
    final initialParams = params.copy();
    final initialExtras = extras.copy();
    final initialSeed = initialParams.seed;
    generationNotice = null;
    _clearGenerationPreview(notify: false);
    busy = true;
    status = _rt('status.readingCharge');
    notifyListeners();

    var completed = 0;
    var failed = 0;
    var lastError = '';
    Object? balanceFailureError;
    int? anlasBefore;
    try {
      account = await _fetchAccountPreservingLast(token);
      final quote = await _quoteFor(
        token,
        initialParams,
        initialExtras,
        initialTotal,
        account,
      );
      if (stopEpoch != _stopEpoch) { status = _rt('status.cancellingQueue'); return; }
      generationQuote = quote;
      _checkExternalAnlas(quote);
      if (!quote.ok || quote.amount == null) {
        throw Exception(quote.message);
      }
      if (!stationBilling && quote.insufficient) {
        status = _rf('status.insufficientThisRun', {
          'amount': quote.amount,
          'balance': quote.balance ?? _unknown(),
        });
        _reportGenerationNotice(status);
        notifyListeners();
      }

      anlasBefore = account.anlasBalance;
      final initialCosts = _splitQuote(quote.amount!, initialTotal);
      queueReservedAnlas = quote.amount!;
      generationQueueRunning = true;
      queuePaused = false;
      queueAdding = false;
      clearQueueRequested = false;
      _cancelGenerationRequested = false;
      generationQueue = [];
      queueProgress = GenerationQueueProgress(total: initialTotal);
      lastAnlasSpent = null;
      if (BackgroundQueueService.shouldWarnNoBackgroundSupport()) {
        status = _rt('status.backgroundNotSupported');
      }
      notifyListeners();
      try {
        await BackgroundQueueService.start(
          'main-generation',
          title: _rt('notification.imageQueueTitle'),
          text: _rf('notification.prepare', {'total': initialTotal}),
        );
      } catch (_) {
        // Notification permission or OEM restrictions must not block generation.
      }

      var initialIndex = 0;
      var routeHold=false;
      var skipInitial = false;
      while ((!skipInitial && initialIndex < initialTotal) ||
          generationQueue.isNotEmpty ||
          queueAdding) {
        if (_cancelGenerationRequested) break;
        if (clearQueueRequested) {
          skipInitial = true;
          clearQueueRequested = false;
          if (generationQueue.isEmpty && !queueAdding) break;
        }
        while (queuePaused && !clearQueueRequested && !_cancelGenerationRequested) {
          status = _rf('status.queuePaused', {
            'done': completed + failed,
            'total': queueProgress?.total ?? 0,
          });
          if(routeHold)status+=' · $lastError';
          notifyListeners();
          await Future<void>.delayed(const Duration(milliseconds: 250));
        }
        if (_cancelGenerationRequested) break;
        if (clearQueueRequested) continue;
        routeHold=false;
        if (!skipInitial &&
            initialIndex > 0 &&
            initialIndex < initialTotal &&
            initialBatchIntervalSeconds > 0) {
          status = _rf('status.batchInterval', {
            'seconds': initialBatchIntervalSeconds,
            'current': initialIndex + 1,
            'total': initialTotal,
          });
          notifyListeners();
          final shouldContinue = await waitForBatchInterval(
            initialBatchIntervalSeconds,
            () => !clearQueueRequested && !_cancelGenerationRequested,
          );
          if (!shouldContinue) break;
          while (queuePaused && !clearQueueRequested && !_cancelGenerationRequested) {
            status = _rf('status.queuePaused', {
              'done': completed + failed,
              'total': queueProgress?.total ?? initialTotal,
            });
            notifyListeners();
            await Future<void>.delayed(const Duration(milliseconds: 250));
          }
          if (_cancelGenerationRequested) break;
        }

        if (clearQueueRequested) continue;
        GenerateParams taskParams;
        GenerateExtras taskExtras;
        String taskHistoryGroupId;
        var taskQuote = 0;
        String? activeJobId;
        if (!skipInitial && initialIndex < initialTotal) {
          taskParams = initialParams.copy();
          taskExtras = initialExtras.copy();
          taskHistoryGroupId = initialHistoryGroupId;
          taskQuote = initialCosts[initialIndex];
          if (initialParams.seedMode != 'random' && initialSeed > 0) {
            taskParams.seed =
                ((initialSeed - 1 + initialIndex) % 4294967295) + 1;
          }
          initialIndex++;
        } else {
          if (generationQueue.isEmpty && queueAdding) {
            status = _rt('status.waitingQueueQuote');
            notifyListeners();
            await Future<void>.delayed(const Duration(milliseconds: 100));
            continue;
          }
          if (generationQueue.isEmpty) break;
          final queued = generationQueue.first;
          if (queued.quotePending) {
            status = _rt('status.waitingQueueQuote');
            notifyListeners();
            await Future<void>.delayed(const Duration(milliseconds: 50));
            continue;
          }
          final job = generationQueue.removeAt(0);
          activeJobId = job.id;
          taskParams = job.params.copy();
          taskExtras = job.extras.copy();
          taskHistoryGroupId = job.historyGroupId;
          taskQuote = job.quotedAnlas;
        }

        _activeTaskQuote = taskQuote;
        taskParams
          ..positivePrompt = expandPromptWildcards(taskParams.positivePrompt)
          ..negativePrompt = expandPromptWildcards(taskParams.negativePrompt);
        final currentNumber = completed + failed + 1;
        status = _rf('status.generatingImage', {
          'current': currentNumber,
          'total': queueProgress?.total ?? initialTotal,
          'queued': generationQueue.length,
        });
        notifyListeners();
        unawaited(BackgroundQueueService.update(
          title: _rt('notification.imageQueueTitle'),
          text: _rf('notification.generating', {
            'current': currentNumber,
            'total': queueProgress?.total ?? initialTotal,
          }),
        ));
          final items = <HistoryItem>[];
          try {
            if (_cancelGenerationRequested || clearQueueRequested) continue;
            _clearGenerationPreview(notify: false);
            _activeGenerationItem = true;
            final (images, seed) = await _queueRequest(stopEpoch, () => api.generate(
              token,
              settings,
              taskParams,
              taskExtras,
              onPreview:
                  settings.streamPreviewEnabled ? _handleGenerationPreview : null,
            ));
            if (images.isEmpty) throw Exception(_rt('error.apiNoImages'));
            for (final bytes in images) {
              try {
                items.add(await storage.saveImage(
                  bytes,
                  taskParams,
                  seed,
                  feature: 't2i',
                  groupId: taskHistoryGroupId.ifEmptyNull,
                  charCaptions: taskExtras.charCaptions,
                ));
              } on SavedImageHistoryException catch (error) {
                items.add(error.item);
                rethrow;
              }
            }
            comparisonAutoOpenPending=false;
            comparisonSurface='generate:t2i';
            comparisonBefore=current==null?null:WorkingImage(filePath:current!.filePath,width:current!.width,height:current!.height);
            comparisonAfter=WorkingImage(filePath:items.first.filePath,width:items.first.width,height:items.first.height);
            status = _rt('status.savingImage');
            notifyListeners();
            await _commitCompletedHistory(items);
            _clearGenerationPreview(notify: false);
            completed += items.length;
            // The images are already saved at this point — a balance-refresh
            // hiccup here must not flip an already-successful item to failed.
            try {
              account = await _fetchAccountPreservingLast(token);
            } catch (_) {
              /* balance will catch up on the next natural refresh */
            }
          } on GenerationCancelledException {
            _cancelGenerationRequested = true;
          } on SavedImageHistoryException catch (error) {
            if (items.isNotEmpty) {
              comparisonAutoOpenPending = false;
              comparisonSurface = 'generate:t2i';
              comparisonBefore = current == null
                  ? null
                  : WorkingImage(
                      filePath: current!.filePath,
                      width: current!.width,
                      height: current!.height);
              comparisonAfter = WorkingImage(
                  filePath: items.first.filePath,
                  width: items.first.width,
                  height: items.first.height);
              await _commitCompletedHistory(items);
            }
            _clearGenerationPreview(notify: false);
            failed++;
            lastError =
                '${platformFeatureText(settings.language, 'historyFailed')} (${error.item.filePath})';
            status = lastError;
            _reportGenerationNotice(lastError);
            // History persistence failed: stop submitting remaining paid jobs
            // immediately so no additional Anlas is spent while storage is broken.
            _cancelGenerationRequested = true;
            generationQueue.clear();
            skipInitial = true;
          } catch (error) {
          failed++;
          lastError = error.toString().replaceFirst('Exception: ', '');
          final statusCode =
              error is NaiHttpException ? error.statusCode : null;
          final balanceFailure = isInsufficientBalanceError(error);
          final authFailure = statusCode == 401 ||
              statusCode == 403 ||
              lastError.contains('401') ||
              lastError.toLowerCase().contains('unauthorized');
          if ((error is NaiHttpException && error.routeReview || error is NaiStreamException && error.routeReview) && ((!skipInitial&&initialIndex<initialTotal)||generationQueue.isNotEmpty||queueAdding)) {
            routeHold=true; queuePaused=true;status=lastError;
            _reportGenerationNotice(lastError);
          } else if (balanceFailure) {
            balanceFailureError = error;
            _cancelGenerationRequested = true;
            generationQueue.clear();
            skipInitial = true;
          } else if (authFailure) {
            _cancelGenerationRequested = true;
            generationQueue.clear();
            skipInitial = true;
          } else if (statusCode == 400 || statusCode == 422) {
            // Every remaining item in the initial batch has the same request
            // shape, so repeating a rejected payload only produces more noise.
            skipInitial = true;
          }
        } finally {
          if (activeJobId != null) {
            api.releasePinnedVibes(ownerId: activeJobId);
          }
          queueReservedAnlas = max(0, queueReservedAnlas - taskQuote);
          _activeGenerationItem = false;
          _activeTaskQuote = 0;
          queueProgress = (queueProgress ?? const GenerationQueueProgress())
              .copyWith(done: completed, failed: failed);
          notifyListeners();
        }
      }

      try {
        account = await _fetchAccountPreservingLast(token);
      } catch (_) {
        // Generated files are already on disk; keep the completion result and
        // let the next natural refresh update the balance.
      }
      final after = account.anlasBalance;
      lastAnlasSpent = anlasBefore != null && after != null
          ? max(0, anlasBefore - after)
          : null;
      final spentText = _spentText(lastAnlasSpent);
      if (CompletionAudio.shouldPlay(cancelled:_cancelGenerationRequested,completed:completed)) unawaited(CompletionAudio.play(settings.completionSound));
      if (balanceFailureError != null) {
        status = completed == 0
            ? lastError
            : '已完成 $completed 张，因余额/积分不足已中止剩余任务：$lastError';
        insufficientBalanceAlert =
            _buildInsufficientBalanceAlert(balanceFailureError);
        insufficientBalanceAlertSequence++;
        _reportGenerationNotice(status);
      } else if (_cancelGenerationRequested && failed == 0) {
        status = _rf('status.generationCancelled', {'spent': spentText});
      } else if (failed > 0) {
        status = _rf('status.generationFailedSome', {
          'completed': completed,
          'failed': failed,
          'spent': spentText,
          'error': lastError,
        });
        _reportGenerationNotice(status);
      } else {
        generationNotice = null;
        insufficientBalanceAlert = null;
        status = _rf('status.generationDone', {
          'completed': completed,
          'spent': spentText,
        });
      }
    } catch (error) {
      status = error.toString().replaceFirst('Exception: ', '');
      if (isInsufficientBalanceError(error)) {
        try {
          account = await _fetchAccountPreservingLast(token);
        } catch (_) {}
        insufficientBalanceAlert = _buildInsufficientBalanceAlert(error);
        insufficientBalanceAlertSequence++;
      }
      _reportGenerationNotice(status);
    } finally {
      api.releasePinnedVibes();
      _clearGenerationPreview(notify: false);
      busy = false;
      generationQueueRunning = false;
      queuePaused = false;
      queueAdding = false;
      clearQueueRequested = false;
      generationQueue = [];
      queueReservedAnlas = 0;
      _activeGenerationItem = false;
          _activeTaskQuote = 0;
      notifyListeners();
      _scheduleGenerationQuote();
      await BackgroundQueueService.stop('main-generation');
    }
    } finally { _naiOperationCount--; _preparingGeneration--; notifyListeners(); }
  }

  Future<void> enqueueGeneration() async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    try {
    if (!generationQueueRunning || !busy || queueAdding || stationWait!=null) return;
    if (mediumPreciseWarning case final warning?) {
      status = warning;
      _reportGenerationNotice(status);
      notifyListeners();
      return;
    }
    if (params.positivePrompt.trim().isEmpty) {
      status = _rt('status.enqueuePositiveRequired');
      _reportGenerationNotice(status);
      notifyListeners();
      return;
    }
    final snapshot = params.copy();
    final snapshotExtras = extras.copy();
    final jobId = DateTime.now().microsecondsSinceEpoch.toString();
    final pendingJob = GenerationQueueJob(
      id: jobId,
      params: snapshot,
      extras: snapshotExtras,
      quotedAnlas: 0,
      quotePending: true,
      historyGroupId: generationGroupId,
      addedAt: DateTime.now(),
    );
    queueAdding = true;
    generationQueue.add(pendingJob);
    queueProgress = (queueProgress ?? const GenerationQueueProgress())
        .copyWith(total: (queueProgress?.total ?? 0) + 1);
    status = _rt('status.waitingQueueQuote');
    notifyListeners();
    try {
      final token = await storage.getToken();
      if (token == null || token.isEmpty) {
        throw Exception(_rt('error.tokenRequired'));
      }
      final freshAccount = await _fetchAccountPreservingLast(token);
      account = freshAccount;
      final quote = await _quoteFor(
        token,
        snapshot,
        snapshotExtras,
        1,
        freshAccount,
      );
      if (!generationQueueRunning ||
          _cancelGenerationRequested ||
          !generationQueue.any((job) => job.id == jobId)) {
        return;
      }
      var quotedAnlas = 0;
      var quoteWarning = '';
      if (!quote.ok || quote.amount == null) {
        quoteWarning = quote.message;
      } else {
        quotedAnlas = quote.amount!;
      }
      final balance = quote.balance ?? freshAccount.anlasBalance;
      if (balance != null && queueReservedAnlas + quotedAnlas > balance) {
        quoteWarning = _rf('status.queueReserveExceeded', {
          'reserved': queueReservedAnlas,
          'balance': balance,
        });
      }
      final index = generationQueue.indexWhere((job) => job.id == jobId);
      if (index < 0) return;
      api.pinCachedVibes(jobId, snapshot.model, snapshotExtras);
      generationQueue[index]
        ..quotedAnlas = quotedAnlas
        ..quotePending = false;
      queueReservedAnlas += quotedAnlas;
      status = stationBilling ? _rf('notification.prepare', {'total':generationQueue.length}) : quoteWarning.isNotEmpty
          ? quoteWarning
          : _rf('status.queueAdded', {
              'count': generationQueue.length,
              'amount': quotedAnlas,
            });
    } catch (error) {
      final index = generationQueue.indexWhere((job) => job.id == jobId);
      if (index >= 0) {
        generationQueue.removeAt(index);
        final progress = queueProgress;
        if (progress != null) {
          queueProgress = progress.copyWith(
            total: max(progress.done + progress.failed, progress.total - 1),
          );
        }
      }
      status = _rf('status.queueAddFailed',
          {'error': error.toString().replaceFirst('Exception: ', '')});
      _reportGenerationNotice(status);
    } finally {
      queueAdding = false;
      notifyListeners();
    }
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  bool movePendingQueueJob(String id, int delta) {
    if (delta != -1 && delta != 1) return false;
    final from = generationQueue.indexWhere((job) => job.id == id), to = from + delta;
    if (from < 0 || to < 0 || to >= generationQueue.length) return false;
    generationQueue.insert(to, generationQueue.removeAt(from));
    notifyListeners();
    return true;
  }

  void removeQueueJob(String id) {
    final index = generationQueue.indexWhere((job) => job.id == id);
    if (index < 0) return;
    final removed = generationQueue.removeAt(index);
    api.releasePinnedVibes(ownerId: removed.id);
    queueReservedAnlas = max(0, queueReservedAnlas - removed.quotedAnlas);
    final progress = queueProgress;
    if (progress != null) {
      queueProgress = progress.copyWith(
        total: max(progress.done + progress.failed, progress.total - 1),
      );
    }
    status = _rt('status.queueRemoved');
    notifyListeners();
  }

  void clearPendingGenerationQueue() {
    for (final job in generationQueue) {
      api.releasePinnedVibes(ownerId: job.id);
    }
    generationQueue.clear();
    queueAdding = false;
    clearQueueRequested = generationQueueRunning;
    queueReservedAnlas = _activeTaskQuote;
    final progress = queueProgress;
    if (progress != null) {
      queueProgress = progress.copyWith(
        total: progress.done + progress.failed + (_activeGenerationItem ? 1 : 0),
      );
    }
    status = generationQueueRunning
        ? _rt('status.pendingClearedStop')
        : _rt('status.queueCleared');
    notifyListeners();
  }

  void toggleQueuePause() {
    if (!generationQueueRunning) return;
    queuePaused = !queuePaused;
    status = queuePaused
        ? _rt('status.pauseAfterCurrent')
        : _rt('status.queueResumed');
    notifyListeners();
  }

  void toggleQueueCollapsed() {
    queueCollapsed = !queueCollapsed;
    notifyListeners();
  }

  void cancelGeneration() {
    _comic?.cancelQueue();
    if (_compatibleCancellation != null) {
      _compatibleCancellation!.cancel(); status = compatibleImageText(settings.language)['stopped']!; notifyListeners(); return;
    }
    if (!generationQueueRunning && _preparingGeneration == 0 && _artistScopes.isEmpty) return;
    _stopEpoch++;
    _queueSubmission?.cancel();
    for (final scope in _artistScopes.toList()) { scope.cancel(); }
    _cancelGenerationRequested = true;
    if(_stationChoice?.isCompleted==false)_stationChoice!.complete(false);
    generationQueue.clear();
    api.releasePinnedVibes();
    queueReservedAnlas = 0;
    api.cancelActiveGeneration();
    status = _rt('status.cancellingQueue');
    notifyListeners();
  }

  void _handleGenerationPreview(NaiGenerationPreview preview) {
    if (!generationQueueRunning || _cancelGenerationRequested) return;
    generationPreview = preview.image;
    generationPreviewProgress = preview.progress.clamp(0, 1).toDouble();
    generationPreviewStep = preview.currentStep;
    generationPreviewTotalSteps = preview.totalSteps;
    final now = DateTime.now();
    final isFinal = generationPreviewProgress >= 1.0 ||
        (preview.totalSteps > 0 && preview.currentStep >= preview.totalSteps);
    final elapsedMs = _lastPreviewNotifyAt == null
        ? 1000
        : now.difference(_lastPreviewNotifyAt!).inMilliseconds;
    if (isFinal || elapsedMs >= 80) {
      _previewNotifyTimer?.cancel();
      _previewNotifyTimer = null;
      _pendingPreviewNotify = false;
      _lastPreviewNotifyAt = now;
      notifyListeners();
    } else if (!_pendingPreviewNotify) {
      _pendingPreviewNotify = true;
      _previewNotifyTimer = Timer(Duration(milliseconds: 80 - elapsedMs), () {
        _previewNotifyTimer = null;
        if (!_pendingPreviewNotify || _compatibleDisposed) return;
        _pendingPreviewNotify = false;
        _lastPreviewNotifyAt = DateTime.now();
        notifyListeners();
      });
    }
  }

  void _clearGenerationPreview({bool notify = true}) {
    _previewNotifyTimer?.cancel();
    _previewNotifyTimer = null;
    _pendingPreviewNotify = false;
    _lastPreviewNotifyAt = null;
    generationPreview = null;
    generationPreviewProgress = 0;
    generationPreviewStep = 0;
    generationPreviewTotalSteps = 0;
    if (notify) notifyListeners();
  }

  Future<void> generateI2I({String comparisonTool='generate:i2i', I2IParams? enhanceParams}) async {
    final runParams = (enhanceParams ?? i2i).copy();
    final targetGroupId = generationGroupId;
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    final stopEpoch = _stopEpoch;
    _preparingGeneration++;
    try {
    if (busy) return;
    await _withTokenRun((token) async {
      if (params.positivePrompt.trim().isEmpty) {
        throw Exception(_rt('error.positiveRequired'));
      }
      final referenceError = _referenceValidationError();
      if (referenceError != null) throw Exception(referenceError);
      final source = enhanceParams == null ? i2iInputImage : workbenchImage;
      if (source == null) throw Exception(_rt('error.workbenchRequired'));
      final sourceRevision = _workbenchLoadRevision;
      i2iOriginalImage ??= source;
      final total = batchCount.clamp(1, 999);
      final initialBatchIntervalSeconds =
          total > 1 ? normalizeBatchIntervalSeconds(batchIntervalSeconds) : 0;
      final initialParams = params.copy();
      final initialExtras = extras.copy();
      final initialSeed = initialParams.seed;
      if (i2iSizeMode == 'adaptive') {
        final size = i2iOutputSize;
        initialParams
          ..width = size.$1
          ..height = size.$2;
      }
      final image = await storage.readImage(source.filePath);
      final before = await _authorizeQuotedRun(
        token,
        (fresh) => calculateImageGenerationAnlas(
          params: initialParams,
          account: fresh,
          extras: initialExtras,
          batchCount: total,
          imageToImage: true,
          upscaledEnhance: runParams.upscaledEnhance,
          strength: runParams.strength,
          alreadyEncodedVibes:
              api.countCachedVibes(initialParams.model, initialExtras),
          preciseReferenceCount: initialExtras.preciseReferences.length,
          language: settings.language,
        ),
      );
      final quote = calculateImageGenerationAnlas(
        params: initialParams,
        account: account,
        extras: initialExtras,
        batchCount: total,
        imageToImage: true,
        upscaledEnhance: runParams.upscaledEnhance,
        strength: runParams.strength,
        alreadyEncodedVibes:
            api.countCachedVibes(initialParams.model, initialExtras),
        preciseReferenceCount: initialExtras.preciseReferences.length,
        language: settings.language,
      );
      if (stopEpoch != _stopEpoch) { status = _rt('status.cancellingQueue'); return; }
      generationQueueRunning = true;
      queuePaused = false;
      queueAdding = false;
      clearQueueRequested = false;
      _cancelGenerationRequested = false;
      generationQueue = [];
      queueProgress = GenerationQueueProgress(total: total);
      queueReservedAnlas = quote.amount ?? 0;
      status = stationBilling ? _rf('notification.prepare', {'total':total}) : _rf('status.i2iRunning', {'amount': quote.amount});
      notifyListeners();
      try {
        await BackgroundQueueService.start(
          'i2i-generation',
          title: _rt('notification.imageQueueTitle'),
          text: _rf('notification.prepare', {'total': total}),
        );
      } catch (_) {
        // Notification permission or OEM restrictions must not block generation.
      }

      var completed = 0;
      var failed = 0;
      var lastError = '';
      Object? balanceFailureError;
      var routeHold=false;
      try {
        for (var index = 0;
            index < total && !clearQueueRequested && !_cancelGenerationRequested;
            index++) {
          while (queuePaused && !clearQueueRequested && !_cancelGenerationRequested) {
            status = _rf('status.queuePaused', {
              'done': completed + failed,
              'total': total,
            });
            if(routeHold)status+=' · $lastError';
            notifyListeners();
            await Future<void>.delayed(const Duration(milliseconds: 250));
          }
          routeHold=false;
          if (clearQueueRequested || _cancelGenerationRequested) break;
          if (index > 0 && initialBatchIntervalSeconds > 0) {
            status = _rf('status.batchInterval', {
              'seconds': initialBatchIntervalSeconds,
              'current': index + 1,
              'total': total,
            });
            notifyListeners();
            final shouldContinue = await waitForBatchInterval(
              initialBatchIntervalSeconds,
              () => !clearQueueRequested && !_cancelGenerationRequested,
            );
            if (!shouldContinue) break;
            while (queuePaused && !clearQueueRequested && !_cancelGenerationRequested) {
              status = _rf('status.queuePaused', {
                'done': completed + failed,
                'total': total,
              });
              notifyListeners();
              await Future<void>.delayed(const Duration(milliseconds: 250));
            }
            if (clearQueueRequested || _cancelGenerationRequested) break;
          }

          final taskParams = initialParams.copy();
          if (initialParams.seedMode != 'random' && initialSeed > 0) {
            taskParams.seed = ((initialSeed - 1 + index) % 4294967295) + 1;
          }
          taskParams
            ..positivePrompt =
                expandPromptWildcards(initialParams.positivePrompt)
            ..negativePrompt =
                expandPromptWildcards(initialParams.negativePrompt);
          final currentNumber = completed + failed + 1;
          status = _rf('status.generatingImage', {
            'current': currentNumber,
            'total': total,
            'queued': max(0, total - currentNumber),
          });
          notifyListeners();
          unawaited(BackgroundQueueService.update(
            title: _rt('notification.imageQueueTitle'),
            text: _rf('notification.generating', {
              'current': currentNumber,
              'total': total,
            }),
          ));
          final items = <HistoryItem>[];
          try {
            if (clearQueueRequested || _cancelGenerationRequested) break;
            _activeGenerationItem = true;
            final (images, seed) = await _queueRequest(stopEpoch, () => api.img2img(
                token, settings, taskParams, initialExtras.copy(), image, runParams));
            if (images.isEmpty) throw Exception(_rt('error.i2iNoImages'));
            for (final bytes in images) {
              final actualSize = runParams.upscaledEnhance
                  ? decodeImageDimensions(bytes)
                  : (taskParams.width, taskParams.height);
              try {
                items.add(await storage.saveImage(bytes, taskParams, seed,
                    feature: 'i2i',
                    width: actualSize.$1,
                    height: actualSize.$2,
                    groupId: targetGroupId.ifEmptyNull,
                    charCaptions: initialExtras.charCaptions));
              } on SavedImageHistoryException catch (error) {
                items.add(error.item);
                rethrow;
              }
            }
            final afterImage = WorkingImage(
              filePath: items.first.filePath,
              width: items.first.width,
              height: items.first.height,
            );
            await _commitCompletedHistory(items,
                useAsWorkbench: i2iSourceMode == 'latest',
                sourceRevision: sourceRevision,
                latestI2IResult: enhanceParams == null ? afterImage : null,
                beforeCommit: () {
                  comparisonAutoOpenPending =
                      automaticComparisonAllowed(comparisonTool);
                  comparisonSurface = comparisonTool;
                  comparisonBefore = source;
                  comparisonAfter = afterImage;
                });
            completed += items.length;
          } on GenerationCancelledException {
            _cancelGenerationRequested = true;
          } on SavedImageHistoryException catch (error) {
            if (items.isNotEmpty) {
              final afterImage = WorkingImage(
                filePath: items.first.filePath,
                width: items.first.width,
                height: items.first.height,
              );
              await _commitCompletedHistory(items,
                  useAsWorkbench: i2iSourceMode == 'latest',
                  sourceRevision: sourceRevision,
                  latestI2IResult:
                      enhanceParams == null ? afterImage : null,
                  beforeCommit: () {
                    comparisonAutoOpenPending =
                        automaticComparisonAllowed(comparisonTool);
                    comparisonSurface = comparisonTool;
                    comparisonBefore = source;
                    comparisonAfter = afterImage;
                  });
            }
            failed++;
            lastError =
                '${platformFeatureText(settings.language, 'historyFailed')} (${error.item.filePath})';
            status = lastError;
            _reportGenerationNotice(lastError);
            // History persistence failed: stop remaining paid i2i batch items.
            _cancelGenerationRequested = true;
          } catch (error) {
            failed++;
            lastError = error.toString().replaceFirst('Exception: ', '');
            final statusCode =
                error is NaiHttpException ? error.statusCode : null;
            final balanceFailure = isInsufficientBalanceError(error);
            if ((error is NaiHttpException && error.routeReview || error is NaiStreamException && error.routeReview) && index+1<total) {
              routeHold=true;queuePaused=true;status=lastError;
              _reportGenerationNotice(lastError);
            } else if (balanceFailure) {
              balanceFailureError = error;
              _cancelGenerationRequested = true;
            } else if (statusCode == 400 ||
                statusCode == 401 ||
                statusCode == 403 ||
                statusCode == 422) {
              _cancelGenerationRequested = true;
            }
          } finally {
            _activeGenerationItem = false;
            queueProgress =
                (queueProgress ?? GenerationQueueProgress(total: total))
                    .copyWith(done: completed, failed: failed);
            notifyListeners();
          }
        }

        final spent = await _finishQuotedRun(token, before);
        if (CompletionAudio.shouldPlay(cancelled:_cancelGenerationRequested,completed:completed)) unawaited(CompletionAudio.play(settings.completionSound));
        if (balanceFailureError != null) {
          status = completed == 0
              ? lastError
              : '已完成 $completed 张，因余额/积分不足已中止剩余任务：$lastError';
          insufficientBalanceAlert =
              _buildInsufficientBalanceAlert(balanceFailureError);
          insufficientBalanceAlertSequence++;
          _reportGenerationNotice(status);
        } else if (_cancelGenerationRequested && failed == 0) {
          status = _rf('status.generationCancelled', {'spent': spent});
        } else if (failed > 0) {
          status = _rf('status.generationFailedSome', {
            'completed': completed,
            'failed': failed,
            'spent': spent,
            'error': lastError,
          });
          _reportGenerationNotice(status);
        } else {
          generationNotice = null;
          insufficientBalanceAlert = null;
          status = _rf('status.generationDone', {
            'completed': completed,
            'spent': spent,
          });
        }
      } finally {
        generationQueueRunning = false;
        queuePaused = false;
        queueAdding = false;
        clearQueueRequested = false;
        generationQueue = [];
        queueReservedAnlas = 0;
        notifyListeners();
        await BackgroundQueueService.stop('i2i-generation');
      }
    }, requireIdle: true);
    } finally { _naiOperationCount--; _preparingGeneration--; notifyListeners(); }
  }

  Future<void> enhance() async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    try {
    if (busy || workbenchImage == null) return;
    final source = workbenchImage!;
    final requestedTarget = resolveNaiEnhanceOutputSize(
      source.width,
      source.height,
      enhanceScale == 0 ? 1 : enhanceScale.clamp(1, 2),
      fallbackWidth: source.width,
      fallbackHeight: source.height,
    );
    if (enhanceScale > 1 && requestedTarget.exceedsLimit) {
      status = _rf('status.enhanceOutputTooLarge', {
        'width': requestedTarget.width,
        'height': requestedTarget.height,
        'pixels': requestedTarget.width * requestedTarget.height,
        'max': naiMaxPixelArea,
      });
      notifyListeners();
      return;
    }
    final previousWidth = params.width;
    final previousHeight = params.height;
    final previousSizeMode = i2iSizeMode;
    final previousSourceMode = i2iSourceMode;
    i2iSourceMode = 'latest';
    final officialMax =
        enhanceScale == 0 && params.model.startsWith('nai-diffusion-5-');
    final target = adaptiveNaiImageSize(
      source.width *
          (officialMax
              ? 1
              : enhanceScale == 0
                  ? 2
                  : enhanceScale.clamp(1, 2)),
      source.height *
          (officialMax
              ? 1
              : enhanceScale == 0
                  ? 2
                  : enhanceScale.clamp(1, 2)),
      fallbackWidth: source.width,
      fallbackHeight: source.height,
    );
    params
      ..width = target.$1
      ..height = target.$2;
    i2iSizeMode = 'custom';
    final preset = I2IParams.enhance(enhanceMagnitude,
        upscaledEnhance: officialMax, extraNoiseSeed: i2i.extraNoiseSeed);
    notifyListeners();
    try {
      await generateI2I(comparisonTool:'generate:enhance', enhanceParams: preset);
    } finally {
      params
        ..width = previousWidth
        ..height = previousHeight;
      i2iSizeMode = previousSizeMode;
      i2iSourceMode = previousSourceMode;
      notifyListeners();
      _scheduleGenerationQuote();
    }
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  Future<void> _openAIInpaint(Uint8List maskBytes) async {
    if(busy)throw StateError('Another image operation is running');
    final snapshot=AppSettings.fromJson(jsonDecode(jsonEncode(settings.toJson())) as Map<String,dynamic>);
    final c=OpenAIEditConfig.fromJson(snapshot.openAIEdit);
    final id=snapshot.openAIEdit['credentialId'] as String? ?? '';
    final sourceMode=inpaintSourceMode,source=inpaintInputImage;
    if(source==null)throw StateError('Source image required');
    final editSession=_captureInpaintEdit(source,maskBytes);
    final prompt=inpaintPositivePrompt,group=generationGroupId;
    final cancel=CompatibleImageCancellation();_compatibleCancellation=cancel;
    busy=true;lastAnlasSpent=null;
    text(String key)=>platformFeatureText(snapshot.language,key);
    status=text('editRunning');notifyListeners();
    final saved=<HistoryItem>[];
    try {
      final bytes=await storage.readImage(source.filePath),key=await storage.getOpenAIEditKey(id);
      final output=await runOpenAIImageEdit(c,apiKey:key??'',source:bytes,mask:Uint8List.fromList(maskBytes),prompt:prompt,
        cancellation:cancel,clientForUri:(uri)=>createProxyHttpClientForUri(snapshot,uri,scope:ProxyScope.ai),
        beforeSubmit:() {
          if(_compatibleDisposed || cancel.cancelled || inpaintEngine!='openai' ||
            settings.openAIEdit['credentialId']!=id ||
            inpaintInputImage?.filePath!=source.filePath) {
            throw StateError('Edit context changed before submission');
          }
        });
      // A completed paid response is saved once, even if cancellation arrives after the response.
      for(final png in output.images) {
        try {saved.add(await storage.saveCompatibleImage(png,output.request,snapshot,groupId:group.ifEmptyNull,feature:'openai-inpaint'));}
        on SavedImageHistoryException catch(e) {saved.add(e.item);rethrow;}
      }
      if(saved.isNotEmpty && !_compatibleDisposed) {
        _completeInpaintEdit(editSession);
        await _commitCompletedHistory(
          saved,
          useAsWorkbench:sourceMode=='latest' && workbenchImage?.filePath==source.filePath,
          beforeCommit: () {
            comparisonAutoOpenPending=true;comparisonSurface='inpaint';comparisonBefore=source;
            comparisonAfter=WorkingImage(filePath:saved.first.filePath,width:output.width,height:output.height);
          },
        );
      }
      status=output.batch.complete?text('editDone'):output.batch.cancelled?text('editStopped'):output.batch.error?.message??text('editFailed');
    } on SavedImageHistoryException {
      if(saved.isNotEmpty && !_compatibleDisposed)await _commitCompletedHistory(saved);
      status=text('historyFailed');
    } catch (_) {status=text('editFailed');}
    finally {if(_compatibleCancellation==cancel){_compatibleCancellation=null;busy=false;}notifyListeners();}
  }

  Future<void> inpaint(Uint8List maskBytes) async {
    if(inpaintEngine=='openai')return _openAIInpaint(maskBytes);
    if(busy)throw StateError('Another image operation is running');
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    final source = inpaintInputImage;
    final sourceMode = inpaintSourceMode;
    final targetGroupId = generationGroupId;
    _naiOperationCount++;
    try {
    await _withTokenRun((token) async {
      // Acquiring the busy flag invalidates pending workbench loads.
      final sourceRevision = _workbenchLoadRevision;
      final taskExtras = extras.copy();
      final taskModel = inpaintModel;
      final taskStrength = inpaintStrength;
      if (source != inpaintInputImage) throw StateError('底图已变化，请重新确认蒙版。');
      if (source == null) throw Exception(_rt('error.originalImageRequired'));
      final image = await storage.readImage(source.filePath);
      final dims = source;
      final editSession=_captureInpaintEdit(source,maskBytes);
      final plan=inpaintSizePlan(inpaintSizeMode,inpaintCustomSize,(width:source.width,height:source.height),region:inpaintRegion,language:settings.language);
      final taskRegion=plan.region;
      final targetWidth = plan.outputSize.width;
      final targetHeight = plan.outputSize.height;
      // Inpaint keeps its own independent positive prompt
      // (inpaintPositivePrompt) instead of reusing params.positivePrompt —
      // the rest of params (size, sampler, negative prompt, etc.) is still
      // shared with the main generate/i2i params.
      final taskParams = params.copy()
        ..model = taskModel.replaceFirst(RegExp(r'-inpainting$'), '')
        ..positivePrompt = expandPromptWildcards(inpaintPositivePrompt)
        ..negativePrompt = expandPromptWildcards(params.negativePrompt)
        ..width = plan.requestSize.width
        ..height = plan.requestSize.height;
      final before = await _authorizeQuotedRun(
        token,
        (fresh) => calculateInpaintAnlas(
          params: taskParams,
          account: fresh,
          image: dims,
          inpaintModel: taskModel,
          strength: taskStrength,
          extras: taskExtras,
          alreadyEncodedVibes: api.countCachedVibes(taskModel, taskExtras),
          language: settings.language,
        ),
      );
      status =
          _rf('status.inpaintRunning', {'amount': inpaintAnlasQuote.amount});
      notifyListeners();
      if (source != inpaintInputImage || sourceRevision != _workbenchLoadRevision) {
        throw StateError('底图已变化，请重新确认蒙版。');
      }
      final (images, seed, usedModel) = await api.inpaint(
          token,
          settings,
          taskParams,
          image,
          maskBytes,
          taskModel,
          dims.width,
          dims.height,
          taskStrength,
          0,
          extras: taskExtras,region: taskRegion);
      if (images.isEmpty) throw Exception(_rt('error.inpaintNoImages'));
      final items = <HistoryItem>[];
      try {
        for (final bytes in images) {
          try {
            items.add(await storage.saveImage(bytes, taskParams, seed,
                feature: 'inpaint',
                model: usedModel,
                width: targetWidth,
                height: targetHeight,
                groupId: targetGroupId.ifEmptyNull,
                charCaptions: taskExtras.charCaptions));
          } on SavedImageHistoryException catch (error) {
            items.add(error.item);
            rethrow;
          }
        }
      } on SavedImageHistoryException catch (error) {
        if (items.isNotEmpty) {
          _completeInpaintEdit(editSession);
          await _commitCompletedHistory(items,
              useAsWorkbench:
                  sourceMode == 'latest' && inpaintInputImage == source,
              sourceRevision: sourceRevision,
              beforeCommit: () {
                comparisonAutoOpenPending = true;
                comparisonSurface = 'inpaint';
                comparisonBefore = source;
                comparisonAfter = WorkingImage(
                  filePath: items.first.filePath,
                  width: targetWidth,
                  height: targetHeight,
                );
              });
        }
        status =
            '${platformFeatureText(settings.language, 'historyFailed')} (${error.item.filePath})';
        return;
      }
      _completeInpaintEdit(editSession);
      await _commitCompletedHistory(items,
          useAsWorkbench: sourceMode == 'latest' && inpaintInputImage == source,
          sourceRevision: sourceRevision,
          beforeCommit: () {
            comparisonAutoOpenPending = true;
            comparisonSurface = 'inpaint';
            comparisonBefore = source;
            comparisonAfter = WorkingImage(
              filePath: items.first.filePath,
              width: targetWidth,
              height: targetHeight,
            );
          });
      final fallbackNote = usedModel == inpaintModel
          ? ''
          : _rf('status.inpaintFallback', {'model': usedModel});
      status = _rf('status.inpaintDone', {
        'note': fallbackNote,
        'spent': await _finishQuotedRun(token, before),
      });
    }, requireIdle: true);
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  Future<void> upscale() async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    final targetGroupId = generationGroupId;
    _naiOperationCount++;
    try {
    await _withTokenRun((token) async {
      final image = await _workbenchBytes();
      final dims = workbenchImage;
      if (dims == null) throw Exception(_rt('error.imageRequired'));
      final plan = planUpscale(dims.width, dims.height, upscaleScale);
      if (plan.exceedsLimit) throw const FormatException('当前倍率超过超分限制，请选择 MAX。');
      final before = await _authorizeQuotedRun(
        token,
        (fresh) => calculateUpscaleAnlas(
          image: dims,
          account: fresh,
          scale: upscaleScale,
          language: settings.language,
        ),
      );
      status = _rf('status.upscaleRunning',
          {'scale': upscaleScale == 0 ? 'MAX' : upscaleScale});
      notifyListeners();
      final bytes =
          await api.upscale(token, settings, image, upscaleScale, params.model);
      final item = await storage.saveImage(bytes, params, 0,
          feature: 'upscale',
          model: 'upscale',
          width: plan.width,
          height: plan.height,
          groupId: targetGroupId.ifEmptyNull);
      await _commitCompletedHistory([item], useAsWorkbench: true, beforeCommit: () {
        comparisonAutoOpenPending=true;comparisonSurface='postprocess:upscale';comparisonBefore=dims;comparisonAfter=WorkingImage(filePath:item.filePath,width:item.width,height:item.height);
      });
      status = _rf('status.upscaleDone',
          {'spent': await _finishQuotedRun(token, before)});
    });
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  Future<void> augment() async {
    if(busy)throw StateError('Another image operation is running');
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    final targetGroupId = generationGroupId;
    _naiOperationCount++;
    final scope=GenerationScope(cancellationMessage:switch(settings.language){
      'zh-TW'=>'後處理已取消，保留原圖。','en-US'=>'Postprocessing cancelled; original preserved.',
      'ja-JP'=>'後処理をキャンセルしました。元画像を保持しました。','ko-KR'=>'후처리가 취소되어 원본을 보존했습니다。',
      _=>'后期处理已取消，保留原图。'});
    _directorScope=scope;
    final snapshot=AppSettings.fromJson(settings.toJson()),tool=directorTool;
    final options=AugmentOptions(defry:augmentOptions.defry,colorizePrompt:augmentOptions.colorizePrompt,emotion:augmentOptions.emotion,emotionLevel:augmentOptions.emotionLevel);
    var savedOutputs = false;
    try {
    await scope.run(()=>_withTokenRun((token) async {
      scope.check();
      final image = await _workbenchBytes();
      final dims = workbenchImage;
      if (dims == null) throw Exception(_rt('error.imageRequired'));
      final prepared =
          await prepareDirectorImageAsync(await processingImageBytes(image));
      final before = await _authorizeQuotedRun(
        token,
        (fresh) => calculateDirectorAnlas(
          tool: tool,
          account: fresh,
          language: settings.language,
        ),
      );
      status = prepared.resized
          ? _rf('status.directorPreparedRunning', {
              'width': prepared.width,
              'height': prepared.height,
            })
          : _rf(
              'status.directorRunning', {'amount': directorAnlasQuote.amount});
      notifyListeners();
      final images = await api.augment(
        token,
        snapshot,
        prepared.bytes,
        prepared.width,
        prepared.height,
        tool,
        options,
      );
      if (images.isEmpty) throw Exception(_rt('error.directorNoImages'));
      final items = <HistoryItem>[];
      for (final bytes in images) {
        if (scope.cancelled) break;
        final restored = prepared.resized
            ? await resizeImageToSizeAsync(
                bytes,
                prepared.originalWidth,
                prepared.originalHeight,
              )
            : bytes;
        items.add(await storage.saveImage(restored, params, 0,
            feature: 'director-$tool',
            model: 'director-$tool',
            width: prepared.originalWidth,
            height: prepared.originalHeight,
            groupId: targetGroupId.ifEmptyNull));
        savedOutputs = true;
      }
      // Persistence cannot be undone safely once an output is durable. A Stop
      // during save/preload retains those outputs in history, but must never
      // activate them or replace the editor. Close the cancellation window at
      // the synchronous editor commit, before listeners can issue another Stop.
      await _preloadCompletedItems(items);
      if (_compatibleDisposed) return;
      if (scope.cancelled) {
        history = [...items, ...history];
        notifyListeners();
      } else if (items.isNotEmpty) {
        if (identical(_directorScope, scope)) _directorScope = null;
        comparisonAutoOpenPending=true;comparisonSurface='postprocess:director';comparisonBefore=dims;comparisonAfter=WorkingImage(filePath:items.first.filePath,width:items.first.width,height:items.first.height);
        _prependHistory(items, useAsWorkbench: true);
      }
      scope.check();
      final resizeNote = prepared.resized
          ? _rf('status.directorRestoreNote', {
              'width': prepared.originalWidth,
              'height': prepared.originalHeight,
            })
          : '';
      status = _rf('status.directorDone', {
        'note': resizeNote,
        'spent': await _finishQuotedRun(token, before),
      });
    }));
    } finally {
      if(identical(_directorScope,scope))_directorScope=null;
      if(scope.cancelled){status=scope.cancellationMessage+(savedOutputs?switch(snapshot.language){
        'zh-TW'=>' 已儲存的結果仍保留於歷史記錄。','en-US'=>' Saved outputs remain in history.',
        'ja-JP'=>' 保存済みの結果は履歴に残ります。','ko-KR'=>' 저장된 결과는 기록에 남아 있습니다.',
        _=>' 已保存的结果仍保留在历史记录。'}:'');}
      _naiOperationCount--;notifyListeners();
    }
  }

  // Concurrent — every call fires its API request immediately and updates
  // only its own job entry when it resolves, so multiple reverse requests
  // can be in flight (the button never disables while one runs), and a
  // foreground service keeps this specific request alive if the app is
  // backgrounded mid-request.
  Future<TextToolJob?> reversePrompt({String? templateVersion, String? skillVersion}) async {
    if(templateVersion != null && !['v5','v4.5'].contains(templateVersion)) throw ArgumentError('Invalid template version');
    final chosenVersion = templateVersion ?? settings.reversePromptTemplateVersion;
    final chosenMode=reverseMode, chosenScope=reverseScope, chosenHint=reverseHint, chosenKnown=reverseKnownCharacter;
    final chosenSkill=skillVersion??(chosenVersion=='v4.5'?'1.0.0':settings.reversePromptSkillVersion);
    if(chosenSkill=='3.0.0') {
      final beforeRefresh=jsonEncode([settings.reversePromptTemplateVersion,settings.reversePromptSkillVersion,reverseMode.value,reverseScope.value,reverseHint,reverseKnownCharacter,workbenchImage?.filePath,settings.visionApiUrl,settings.visionApiModel]);
      await templateLibrary.load();
      if(templateLibrary.readOnly||beforeRefresh!=jsonEncode([settings.reversePromptTemplateVersion,settings.reversePromptSkillVersion,reverseMode.value,reverseScope.value,reverseHint,reverseKnownCharacter,workbenchImage?.filePath,settings.visionApiUrl,settings.visionApiModel])) {
        status=templateLibrary.error??'Request inputs changed while loading templates; nothing was submitted.';
        notifyListeners();return null;
      }
    }
    final requestSettings=AppSettings.fromJson(settings.toJson())..reversePromptTemplateVersion=chosenVersion..reversePromptSkillVersion=chosenSkill;
    final templateBody=resolvedPromptTemplate('reverse',chosenMode,scoped:chosenScope!=ReversePromptScope.full,templateVersion:chosenVersion,skillVersion:chosenSkill);
    final sourcePath = workbenchImage?.filePath;
    String currentContext()=>jsonEncode([settings.reversePromptTemplateVersion,settings.reversePromptSkillVersion,reverseMode.value,reverseScope.value,reverseHint,reverseKnownCharacter,resolvedPromptTemplate('reverse',reverseMode,scoped:reverseScope!=ReversePromptScope.full),workbenchImage?.filePath,settings.visionApiUrl,settings.visionApiModel,chosenSkill=='3.0.0'?templateLibrary.revision:null]);
    final requestContext=currentContext();
    bool isCurrentContext(){try{return requestContext==currentContext();}catch(_){return false;}}
    final image = await _workbenchBytes();
    final key = await storage.getVisionKey() ?? '';
    final job = TextToolJob(
      id: '${DateTime.now().microsecondsSinceEpoch}',
      label: chosenHint.trim().isNotEmpty
          ? chosenHint.trim()
          : _rt('job.reverseLabel'),
      mode: chosenMode,
      knownCharacter: chosenKnown,
      status: TextToolJobStatus.processing,
      addedAt: DateTime.now(),
    );
    final owner = 'reverse-${job.id}';
    reverseJobs = [job, ...reverseJobs];
    notifyListeners();
    try {
      await BackgroundQueueService.start(
        owner,
        title: _rt('notification.reverseTitle'),
        text: _rt('notification.textToolRunning'),
      );
    } catch (_) {
      // Notification permission or OEM restrictions must not block the request.
    }
    AiTextResult res;
    try { res = await api.reversePrompt(
      settings: requestSettings,
      apiKey: key,
      image: image,
      mode: chosenMode,
      scope: chosenScope,
      hint: chosenHint,
      knownCharacter: chosenKnown,
      systemTemplate: templateBody,
      templateVersion: chosenVersion,
    ); } catch (_) {res=const AiTextResult(ok:false,message:'视觉模型请求失败，未生成可用提示词；请检查网络和服务配置。');}
    try {await BackgroundQueueService.stop(owner);}catch(_){}
    final credentialUnchanged=(await storage.getVisionKey()??'')==key;
    // "Cancel" just removes the job from the tracker (the in-flight HTTP
    // request itself isn't aborted) — but once it resolves, treat a removed
    // job as truly cancelled: no result overwrite, no toast, no history entry.
    if (!reverseJobs.any((j) => j.id == job.id)) return null;
    if (res.ok) {
      job.status = TextToolJobStatus.done;
      job.result = res.text;
      job.variants = res.variants;
      job.codexMatches = res.codexMatches;
      if(chosenSkill=='2.0.0'||res.message.contains('检查未通过'))job.message=res.message;
      if(isCurrentContext()&&credentialUnchanged){
        reverseResult = res.text;
        reverseResultWarning = res.message.contains('检查未通过') ? res.message : '';
        reversePromptVariants = res.variants;
        reverseCodexMatches = res.codexMatches;
        status = _rt('status.reverseDone');
      }else{job.message='任务已完成并保留在历史；当前模型、技能、输入或模板已变化，未覆盖当前结果。';}
      final historyItem = TextToolHistoryItem(
        id: job.id,
        mode: chosenMode,
        knownCharacter: chosenKnown,
        input: chosenHint,
        sourceImagePath: sourcePath,
        result: res.text,
        variants: res.variants,
        codexMatches: res.codexMatches,
        createdAt: DateTime.now().toIso8601String(),
      );
      reverseHistory = [historyItem, ...reverseHistory];
      unawaited(storage.setReverseHistory(reverseHistory));
      _scheduleTextJobDismiss(() => removeReverseJob(job.id));
    } else {
      job.status = TextToolJobStatus.failed;
      job.message = res.message;
      status = res.message;
    }
    notifyListeners();
    return job;
  }

  // Concurrent, same reasoning as reversePrompt.
  Future<AiTextResult> assistPositivePrompt({
    required String currentPrompt,
    required String instruction,
    required String kind,
  }) async {
    final snapshot = AppSettings.fromJson(settings.toJson());
    final version = snapshot.promptAssistantTemplateVersion;
    final edition = snapshot.promptAssistantSkillVersion;
    final mode = ReversePromptMode.values.firstWhere((m)=>m.value==snapshot.promptAssistantMode,orElse:()=>ReversePromptMode.mixed);
    final template = resolvedPromptTemplate('convert', mode, templateVersion: version, skillVersion: edition);
    final key = await storage.getConvertKey() ?? '';
    return api.assistPrompt(settings: snapshot, apiKey: key,
      currentPrompt: currentPrompt, instruction: instruction, kind: kind,
      mode: mode, templateVersion: version, conversionTemplate: template);
  }

  Future<TextToolJob?> convertPrompt({String? templateVersion, String? skillVersion}) async {
    if(templateVersion != null && !['v5','v4.5'].contains(templateVersion)) throw ArgumentError('Invalid template version');
    final chosenVersion = templateVersion ?? settings.convertPromptTemplateVersion;
    final chosenMode=convertMode, chosenInput=convertInput, chosenKnown=convertKnownCharacter;
    final chosenSkill=skillVersion??(chosenVersion=='v4.5'?'1.0.0':settings.convertPromptSkillVersion);
    if(chosenSkill=='3.0.0') {
      final beforeRefresh=jsonEncode([settings.convertPromptTemplateVersion,settings.convertPromptSkillVersion,convertMode.value,convertInput,convertKnownCharacter,settings.convertApiUrl,settings.convertApiModel]);
      await templateLibrary.load();
      if(templateLibrary.readOnly||beforeRefresh!=jsonEncode([settings.convertPromptTemplateVersion,settings.convertPromptSkillVersion,convertMode.value,convertInput,convertKnownCharacter,settings.convertApiUrl,settings.convertApiModel])) {
        status=templateLibrary.error??'Request inputs changed while loading templates; nothing was submitted.';
        notifyListeners();return null;
      }
    }
    final requestSettings=AppSettings.fromJson(settings.toJson())..convertPromptTemplateVersion=chosenVersion..convertPromptSkillVersion=chosenSkill;
    final templateBody=resolvedPromptTemplate('convert',chosenMode,templateVersion:chosenVersion,skillVersion:chosenSkill);
    String currentContext()=>jsonEncode([settings.convertPromptTemplateVersion,settings.convertPromptSkillVersion,convertMode.value,convertInput,convertKnownCharacter,resolvedPromptTemplate('convert',convertMode),settings.convertApiUrl,settings.convertApiModel,chosenSkill=='3.0.0'?templateLibrary.revision:null]);
    final requestContext=currentContext();
    bool isCurrentContext(){try{return requestContext==currentContext();}catch(_){return false;}}
    final key = await storage.getConvertKey() ?? '';
    final job = TextToolJob(
      id: '${DateTime.now().microsecondsSinceEpoch}',
      label: chosenInput.trim().length > 60
          ? chosenInput.trim().substring(0, 60)
          : chosenInput.trim(),
      mode: chosenMode,
      knownCharacter: chosenKnown,
      status: TextToolJobStatus.processing,
      addedAt: DateTime.now(),
    );
    final owner = 'convert-${job.id}';
    convertJobs = [job, ...convertJobs];
    notifyListeners();
    try {
      await BackgroundQueueService.start(
        owner,
        title: _rt('notification.convertTitle'),
        text: _rt('notification.textToolRunning'),
      );
    } catch (_) {
      // Notification permission or OEM restrictions must not block the request.
    }
    AiTextResult res;
    try {res = await api.convertPrompt(
      settings: requestSettings,
      apiKey: key,
      text: chosenInput,
      mode: chosenMode,
      knownCharacter: chosenKnown,
      systemTemplate: templateBody,
    );}catch(_){res=const AiTextResult(ok:false,message:'AI request failed; previous prompt was preserved.');}
    try{await BackgroundQueueService.stop(owner);}catch(_){}
    final credentialUnchanged=(await storage.getConvertKey()??'')==key;
    // See reversePrompt: a removed job is treated as cancelled.
    if (!convertJobs.any((j) => j.id == job.id)) return null;
    if (res.ok) {
      job.status = TextToolJobStatus.done;
      job.result = res.text;
      job.variants = res.variants;
      job.codexMatches = res.codexMatches;
      if(chosenSkill=='2.0.0'||res.message.contains('检查未通过'))job.message=res.message;
      if(isCurrentContext()&&credentialUnchanged){
        convertResult = res.text;
        convertResultWarning = res.message.contains('检查未通过') ? res.message : '';
        convertResultVariants = res.variants;
        convertCodexMatches = res.codexMatches;
        status = _rt('status.convertDone');
      }else{job.message='任务已完成并保留在历史；当前模型、技能、输入或模板已变化，未覆盖当前结果。';}
      final historyItem = TextToolHistoryItem(
        id: job.id,
        mode: chosenMode,
        knownCharacter: chosenKnown,
        input: chosenInput,
        result: res.text,
        variants: res.variants,
        codexMatches: res.codexMatches,
        createdAt: DateTime.now().toIso8601String(),
      );
      convertHistory = [historyItem, ...convertHistory];
      unawaited(storage.setConvertHistory(convertHistory));
      _scheduleTextJobDismiss(() => removeConvertJob(job.id));
    } else {
      job.status = TextToolJobStatus.failed;
      job.message = res.message;
      status = res.message;
    }
    notifyListeners();
    return job;
  }

  void _scheduleTextJobDismiss(void Function() action) {
    late final Timer timer;
    timer=Timer(_textToolDoneAutoDismiss,(){_textJobTimers.remove(timer);action();});
    _textJobTimers.add(timer);
  }

  void toggleReverseQueueCollapsed() {
    reverseQueueCollapsed = !reverseQueueCollapsed;
    notifyListeners();
  }

  void removeReverseJob(String id) {
    reverseJobs = reverseJobs.where((j) => j.id != id).toList();
    notifyListeners();
  }

  Future<void> deleteReverseHistoryItem(String id) async {
    reverseHistory = reverseHistory.where((item) => item.id != id).toList();
    notifyListeners();
    await storage.setReverseHistory(reverseHistory);
  }

  Future<void> clearReverseHistory() async {
    reverseHistory = [];
    notifyListeners();
    await storage.setReverseHistory(reverseHistory);
  }

  /// Same lazy-cleanup precedent as dropMissingImage: called when the
  /// reverse history list renders, drops any record whose source image file
  /// is gone. No-op for records with no tracked source path.
  Future<void> pruneMissingReverseHistory() async {
    final survivors = <TextToolHistoryItem>[];
    var changed = false;
    for (final item in reverseHistory) {
      final path = item.sourceImagePath;
      if (path != null && path.isNotEmpty && await ImageFiles.confirmedMissing(path)) {
        changed = true;
        continue;
      }
      survivors.add(item);
    }
    if (!changed) return;
    reverseHistory = survivors;
    notifyListeners();
    await storage.setReverseHistory(reverseHistory);
  }

  void toggleConvertQueueCollapsed() {
    convertQueueCollapsed = !convertQueueCollapsed;
    notifyListeners();
  }

  void removeConvertJob(String id) {
    convertJobs = convertJobs.where((j) => j.id != id).toList();
    notifyListeners();
  }

  Future<void> deleteConvertHistoryItem(String id) async {
    convertHistory = convertHistory.where((item) => item.id != id).toList();
    notifyListeners();
    await storage.setConvertHistory(convertHistory);
  }

  Future<void> clearConvertHistory() async {
    convertHistory = [];
    notifyListeners();
    await storage.setConvertHistory(convertHistory);
  }

  void applyPrompt(String prompt) {
    setParam((p) => p.positivePrompt = prompt);
    status = _rt('status.promptApplied');
    notifyListeners();
  }

  String? get mediumPreciseWarning => params.isMediumEffort && extras.preciseReferences.isNotEmpty &&
      settings.imageProvider != 'openai-images' ? _rt('error.preciseMedium') : null;

  String? _referenceValidationError() {
    if (mediumPreciseWarning != null) return mediumPreciseWarning;
    if (extras.vibeImages.isNotEmpty && !params.supportsVibeTransfer) {
      return _rt('error.vibeUnsupportedV5');
    }
    if (extras.preciseReferences.isNotEmpty &&
        !params.supportsPreciseReference) {
      return _rt('error.preciseV45OnlyPeriod');
    }
    return null;
  }

  String resolvedPromptTemplate(
    String kind,
    ReversePromptMode mode, {
    bool scoped = false,
    String? templateVersion,
    String? skillVersion,
  }) {
    if(templateVersion != null && !['v5','v4.5'].contains(templateVersion)) throw ArgumentError('Invalid template version');
    final key = mode.value;
    if (kind == 'reverse' || kind == 'convert') {
      final version=templateVersion??(kind=='reverse'?settings.reversePromptTemplateVersion:settings.convertPromptTemplateVersion);
      final edition=skillVersion??(version=='v4.5'?'1.0.0':kind=='reverse'?settings.reversePromptSkillVersion:settings.convertPromptSkillVersion);
      if (edition == '3.0.0') {
        checkPromptSkillSelection(edition, version);
        return templateLibrary.resolve('image.$kind.${mode.value}').body;
      }
      return promptTemplates.resolve(kind,mode,promptOverrides(kind,templateVersion:version,skillVersion:edition),templateVersion:version,skillVersion:edition,scoped:scoped);
    }
    if (kind == 'comic') {
      final override = settings.comicAnalyzePromptTemplates[key]?.trim() ?? settings.comicPromptTemplate.trim();
      return override.isNotEmpty?override:promptTemplates.get('comic',mode);
    }
    return '';
  }

  Map<String,String> promptOverrides(String kind, {String? templateVersion, String? skillVersion}) {
    if (kind == 'comic') return settings.comicAnalyzePromptTemplates;
    if (kind != 'reverse' && kind != 'convert') throw ArgumentError.value(kind);
    final version = templateVersion ?? promptSkillModel(settings, kind);
    // Model selection is authoritative when an edition was not explicitly
    // requested: V4.5 has only the compatible legacy edition. Never store its
    // edits in the V5-only V2 slot, even while the UI setting still says V2.
    final edition = skillVersion ??
        (version == 'v4.5' ? '1.0.0' : promptSkillEdition(settings, kind));
    return promptSkillOverrides(settings, kind, edition, version);
  }

  Future<void> setPromptTemplate(String kind, ReversePromptMode mode, String value,
      {String? templateVersion,String? skillVersion}) async {
    await setSettings((settings) {
      promptOverrides(kind,templateVersion:templateVersion,skillVersion:skillVersion)[mode.value] = value;
    });
  }

  Future<void> resetPromptTemplate(String kind, ReversePromptMode mode,
      {String? templateVersion,String? skillVersion}) async {
    await setSettings((settings) {
      promptOverrides(kind,templateVersion:templateVersion,skillVersion:skillVersion).remove(mode.value);
      if (kind == 'comic') settings.comicPromptTemplate = '';
    });
  }

  Future<List<TagSuggestion>> suggestTags(String query, {bool offlineOnly = false, int limit = 12}) async {
    final raw = query.trim();
    if (raw.isEmpty) return [];
    final packed = await multilingualTags.search(raw, limit: limit);
    if (packed != null) {
      return packed.map((hit) => TagSuggestion(
          tag: hit.tag, count: hit.count, description: hit.description,
          localizedDescription: true)).toList();
    }
    final key = offlineOnly ? '' : await storage.getTagKey() ?? '';
    final results = <TagSuggestion>[];
    final seen = <String>{};
    void merge(Iterable<TagSuggestion> items) {
      for (final item in items) {
        final norm = item.tag.trim().toLowerCase();
        if (norm.isEmpty || !seen.add(norm)) continue;
        results.add(item);
        if (results.length >= 12) break;
      }
    }

    // 0) Remote Tag / MCP service when the user enabled it for the capsule.
    if (!offlineOnly && settings.tagServerEnabled &&
        settings.mcpForCapsule &&
        settings.tagServerUrl.trim().isNotEmpty) {
      merge(await api.searchTags(settings, raw, 12,
          apiKey: key, fallbackLocal: false));
    }
    if (results.length >= 12) return results;
    // 1) Full SQLite catalog shared with the desktop app. It becomes the local
    //    primary source only after the user explicitly installs it.
    merge(
        (await ResourceDatabaseService.shared.searchTagCatalog(raw, limit: 12))
            .map((item) => TagSuggestion(
                  tag: item.tag,
                  count: item.count,
                  description: item.description,
                )));
    if (results.length >= 12) return results;
    // 2) Legacy Chinese-alias CSV remains a compatible secondary source.
    merge(
        (await offlineTags.search(raw, limit: 12)).map((item) => TagSuggestion(
              tag: item.tag,
              count: item.postCount,
              description: item.chinese.join(' '),
            )));
    // 3) Bundled capsule taxonomy — always available, so autocomplete works even
    //    before any download, for both Chinese and English input.
    if (results.length < 12) {
      merge((await searchCapsuleTags(raw, limit: 12)).map((tag) =>
          TagSuggestion(
              tag: tag.tag.replaceAll('_', ' '), description: tag.label)));
    }
    // 4) Tiny built-in fallback only if nothing matched anywhere.
    if (!offlineOnly && results.isEmpty) {
      merge(await api.searchTags(settings, raw, 12, apiKey: key));
    }
    return results;
  }

  Future<List<RelatedPromptTag>> suggestRelatedPromptTags(String prompt,
      {int limit = 8}) async {
    final present = splitPromptTags(prompt).map((tag) => parseWeightedTag(tag).core).toList();
    if (present.isEmpty) return const [];
    final cap = limit.clamp(1, 20);
    List<TagPackExactHit>? resolved;
    try {
      resolved = await multilingualTags.lookupExact(present, translations: true);
    } catch (_) {
      return const [];
    }
    final canon = {for (final row in resolved ?? <TagPackExactHit>[]) row.query: row.entry.tag};
    final anchors = present.map((tag) => canon[MultilingualTagPacks.key(tag)] ?? tag).toList();
    final query = anchors.join(', ');
    final candidateCount = resolved == null ? cap : cap * 3;
    final installed = await ResourceDatabaseService.shared.relatedTags(
      anchors,
      limit: candidateCount,
    );
    if (resolved != null) {
      final excluded = {...anchors.map(MultilingualTagPacks.key)};
      final themes = [
        ...installed.map((item) => item.tag),
        ...relatedPromptTags(query, limit: candidateCount).map((item) => item.tag),
      ].where((tag) => excluded.add(MultilingualTagPacks.key(tag))).toList();
      List<TagPackExactHit>? labels;
      try {
        labels = await multilingualTags.lookupExact(themes);
      } catch (_) {
        return const [];
      }
      if (labels == null) return const [];
      final byKey = {for (final row in labels) row.query: row.entry};
      return [for (final tag in themes)
        if (byKey[MultilingualTagPacks.key(tag)] case final entry?)
          RelatedPromptTag(entry.tag.replaceAll('_',' '), entry.description)].take(cap).toList();
    }
    if (installed.isNotEmpty) {
      return installed
          .map((item) => RelatedPromptTag(
                item.tag.replaceAll('_', ' '),
                item.count > 0 ? '${item.count}' : item.description,
              ))
          .toList();
    }
    return relatedPromptTags(query, limit: cap);
  }

  Future<String> testTagService() async {
    if (settings.tagServerUrl.trim().isEmpty) {
      return _rt('status.tagAddressRequired');
    }
    final key = await storage.getTagKey() ?? '';
    try {
      final tags = await api.searchTags(
        settings,
        'girl',
        5,
        apiKey: key,
        fallbackLocal: false,
        forceRemote: true,
      );
      final remoteLike = tags.isNotEmpty && tags.first.tag.isNotEmpty;
      final message = remoteLike
          ? _rf('status.tagAvailable', {'count': tags.length})
          : _rt('status.tagUnavailable');
      status = message;
      notifyListeners();
      return message;
    } catch (error) {
      final message = _rf('status.tagTestFailed', {'error': error});
      status = message;
      notifyListeners();
      return message;
    }
  }

  Future<void> downloadOfflineTags() async {
    if (offlineTagBusy) return;
    offlineTagBusy = true;
    status = _rt('status.downloadingTags');
    notifyListeners();
    try {
      status = await offlineTags.download(settings);
      offlineTagStatus = await offlineTags.status();
    } catch (error) {
      status = _rf('status.tagDownloadFailed',
          {'error': error.toString().replaceFirst('Exception: ', '')});
    } finally {
      offlineTagBusy = false;
      notifyListeners();
    }
  }

  Future<void> installAppUpdate() async {
    if(updateInstalling||updateInfo?.hasUpdate!=true||updateInfo!.browserOnly)return;
    if(updateTaskBusy) { status = switch(settings.language) {
      'en-US' => 'A task is running. Update after it finishes.',
      'zh-TW' => '任務執行中，請結束後更新。',
      'ja-JP' => 'タスクの終了後に更新してください。',
      'ko-KR' => '작업이 끝난 후 업데이트하세요.',
      _ => '任务执行中，请结束后更新。',
    }; notifyListeners(); return; }
    updateInstalling=true;updateProgress=0;notifyListeners();
    try {
      final currentInfo = updateInfo!;
      String stage;
      try {
        stage=await ApkUpdate.install(settings,currentInfo, (value){updateProgress=value;notifyListeners();});
      } catch (error) {
        final canFailover = error is HttpException ||
            error is SocketException ||
            error is TimeoutException ||
            error is http.ClientException;
        if (!canFailover) rethrow;
        final currentSource = currentInfo.source ??
            (settings.updateSource == 'cnb' ? 'cnb' : 'github');
        final backupSource = currentSource == 'cnb' ? 'github' : 'cnb';
        final fallback = await checkAppUpdateFromSource(settings, backupSource);
        if (fallback.error != null ||
            !fallback.hasUpdate ||
            fallback.browserOnly ||
            fallback.apkSha256 == null ||
            (currentInfo.latestVersion != null &&
                fallback.latestVersion != null &&
                compareVersions(
                        fallback.latestVersion!, currentInfo.latestVersion!) <
                    0)) {
          rethrow;
        }
        updateInfo = fallback;
        updateProgress = 0;
        notifyListeners();
        stage = await ApkUpdate.install(settings, fallback, (value) {
          updateProgress = value;
          notifyListeners();
        });
        if (settings.updateSource != backupSource) {
          settings.updateSource = backupSource;
          await storage.setSettings(settings);
        }
      }
      status=stage=='permission_required' ? parityText(settings.language,'update.allowSystemInstall') : parityText(settings.language,'update.systemInstallerOpened');
    }catch(error){status='${_rt('status.updateFailedShort')}: $error';}
    finally{updateInstalling=false;notifyListeners();}
  }

  Future<void> checkUpdate({bool manual = false}) async {
    if (updateChecking) return;
    updateChecking = true;
    if (manual) {
      status = _rt('status.updateChecking');
      notifyListeners();
    }
    updateInfo = await checkAppUpdate(settings);
    if (updateInfo?.error == null &&
        updateInfo?.source != null &&
        updateInfo!.source != settings.updateSource) {
      settings.updateSource = updateInfo!.source!;
      await storage.setSettings(settings);
    }
    updateChecking = false;
    if (manual) {
      status = updateInfo?.error != null
          ? _rt('status.updateFailedShort')
          : updateInfo?.hasUpdate == true
              ? _rf(
                  'status.updateFound', {'version': updateInfo!.latestVersion})
              : _rt('status.updateLatest');
    }
    notifyListeners();
  }

  Future<List<String>> detectModels(String kind) async {
    if (kind == 'reverse') {
      return api.listModels(
          settings, settings.visionApiUrl, await storage.getVisionKey() ?? '');
    }
    return api.listModels(
        settings, settings.convertApiUrl, await storage.getConvertKey() ?? '');
  }

  List<AiCallLogEntry> get aiCallLog => api.aiCallLog;

  void clearAiCallLog() {
    api.clearAiCallLog();
    status = _rt('status.aiLogCleared');
    notifyListeners();
  }

  Future<String> testNetworkConnection() => testProxyConnection(settings);

  Future<void> createGroup(String name) async {
    final trimmed = name.trim();
    if (trimmed.isEmpty) return;
    groups = [
      ...groups,
      HistoryGroup(
          id: DateTime.now().microsecondsSinceEpoch.toString(),
          name: trimmed,
          createdAt: DateTime.now().toIso8601String())
    ];
    await storage.writeGroups(groups);
    notifyListeners();
  }

  Future<void> deleteGroup(String id) async {
    groups = groups.where((g) => g.id != id).toList();
    history = history
        .map((h) => h.groupId == id
            ? HistoryItem.fromJson({...h.toJson(), 'groupId': null})
            : h)
        .toList();
    await storage.writeGroups(groups);
    await storage.writeHistory(history);
    if (selectedGroupId == id) {
      selectedGroupId = '';
      settings.activeHistoryGroupId = '';
      await storage.setSettings(settings);
    }
    if (generationGroupId == id) {
      generationGroupId = '';
      settings.generationGroupId = '';
      await storage.setSettings(settings);
    }
    notifyListeners();
  }

  Future<void> renameGroup(String id, String name) async {
    final trimmed = name.trim();
    if (trimmed.isEmpty) return;
    groups = groups
        .map((group) => group.id == id
            ? HistoryGroup(
                id: group.id,
                name: trimmed,
                createdAt: group.createdAt,
              )
            : group)
        .toList();
    await storage.writeGroups(groups);
    notifyListeners();
  }

  Future<String> ensureHistoryGroup(String title, [String? preferredId]) async {
    if (preferredId != null && groups.any((group) => group.id == preferredId)) {
      return preferredId;
    }
    final normalized =
        title.trim().isEmpty ? _rt('comic.defaultTitle') : title.trim();
    for (final group in groups) {
      if (group.name == normalized) return group.id;
    }
    final group = HistoryGroup(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      name: normalized,
      createdAt: DateTime.now().toIso8601String(),
    );
    groups = [...groups, group];
    await storage.writeGroups(groups);
    notifyListeners();
    return group.id;
  }

  Future<HistoryItem> generateCompatibleComicPanel({required GenerateParams panelParams,
      required GenerateExtras panelExtras, required String projectTitle, String? historyGroupId, String? size}) async {
    final snapshot=AppSettings.fromJson(jsonDecode(jsonEncode(settings.toJson())) as Map<String,dynamic>);
    final binding=comicImageBinding(snapshot);
    void guard(){
      if(_compatibleDisposed || settings.imageProvider!='openai-images' || comicImageBinding(settings)!=binding) {
        throw StateError('漫画图片服务配置已变化，未继续提交');
      }
      GenerationScope.current?.check();
    }
    guard();
    compatibleComicRequest(snapshot,panelParams,panelExtras,size:size);
    final groupId=await ensureHistoryGroup(projectTitle,historyGroupId);
    guard();
    List<HistoryItem> items;
    Object? savedError;
    try {
      items=await generateCompatibleComicImages(storage:storage,snapshot:snapshot,params:panelParams,
        extras:panelExtras,groupId:groupId,ensureCurrent:guard,size:size);
    } on SavedComicImagesException catch(e){items=e.items;savedError=e;}
    lastAnlasSpent=null;
    try {await _commitCompletedHistory(items);}catch(_){savedError=SavedComicImagesException(items,'图片已保存，但历史写入失败，已停止后续漫画请求');}
    notifyListeners();
    if(savedError!=null)throw savedError;
    return items.single;
  }

  Future<HistoryItem> generateComicPanel({
    required GenerateParams panelParams,
    required GenerateExtras panelExtras,
    required String projectTitle,
    String? historyGroupId,
  }) async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    try {
    if(settings.imageProvider=='openai-images') {
      return generateCompatibleComicPanel(panelParams:panelParams,panelExtras:panelExtras,
        projectTitle:projectTitle,historyGroupId:historyGroupId);
    }
    final token = await storage.getToken();
    if (token == null || token.isEmpty) {
      throw Exception(_rt('error.naiTokenRequired'));
    }
    GenerationScope.current?.credentials(token,settings);
    final taskParams = panelParams.normalized();
    account = await _fetchAccountPreservingLast(token);
    final quote = calculateImageGenerationAnlas(
      params: taskParams,
      account: account,
      extras: panelExtras,
      alreadyEncodedVibes: api.countCachedVibes(taskParams.model, panelExtras),
      preciseReferenceCount: panelExtras.preciseReferences.length,
      language: settings.language,
    );
    if (quote.insufficient) {
      status = _rf('status.insufficientPanel', {
        'amount': quote.amount,
        'balance': quote.balance ?? _unknown(),
      });
      notifyListeners();
    }
    final groupId = await ensureHistoryGroup(projectTitle, historyGroupId);
    final before = account.anlasBalance;
    final extrasToUse = panelExtras.copy();
    late List<Uint8List> images;
    late int seed;
    GenerationScope.current?.credentials(token,settings);
    (images, seed) = await api.generate(
      token,
      settings,
      taskParams,
      extrasToUse,
    );
    if (images.isEmpty) throw Exception(_rt('error.noImagesReturned'));
    final item = await storage.saveImage(
      images.first,
      taskParams,
      seed,
      feature: 'comic',
      groupId: groupId,
      charCaptions: extrasToUse.charCaptions,
    );
    try{await _commitCompletedHistory([item]);}catch(_){throw SavedImageHistoryException(item);}
    // The panel image is already saved at this point — a balance-refresh hiccup
    // here must not make the caller (comic_controller's generateOne) report an
    // already-successful panel as failed.
    try {
      account = await _fetchAccountPreservingLast(token);
      final after = account.anlasBalance;
      lastAnlasSpent =
          before != null && after != null ? max(0, before - after) : null;
    } catch (_) {
      /* balance will catch up on the next natural refresh */
    }
    notifyListeners();
    return item;
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  Future<HistoryItem> generateArtistLabTemporary({
    required GenerateParams panelParams,
    required GenerateExtras panelExtras,
  }) async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    final scope=GenerationScope(cancellationMessage:_rt('status.cancellingQueue')); _artistScopes.add(scope);
    try {
    final token = await storage.getToken();
    if (token == null || token.isEmpty) {
      throw Exception(_rt('error.naiTokenRequired'));
    }
    final taskParams = panelParams.normalized();
    final before = account.anlasBalance;
    scope.check();
    final (images, seed) =
        await scope.run(()=>api.generate(token, settings, taskParams, panelExtras));
    if (images.isEmpty) throw Exception(_rt('error.noImagesReturned'));
    final item = await storage.saveArtistLabTemporaryImage(
        images.first, taskParams, seed,
        charCaptions: panelExtras.charCaptions);
    await _preloadCompletedItems([item]);
    try {
      account = await _fetchAccountPreservingLast(token);
      final after = account.anlasBalance;
      lastAnlasSpent =
          before != null && after != null ? max(0, before - after) : null;
      notifyListeners();
    } catch (_) {}
    return item;
    } finally { _artistScopes.remove(scope); _naiOperationCount--; notifyListeners(); }
  }

  Future<HistoryItem> saveArtistLabFavorite(HistoryItem temporary) async {
    final bytes = await storage.readImage(temporary.filePath);
    final groupId = await ensureHistoryGroup('画风实验室-随机抽卡');
    final params = GenerateParams.fromJson(temporary.params);
    final item = await storage.saveImage(
      bytes,
      params,
      temporary.seed,
      feature: 'artist-lab',
      model: temporary.model,
      width: temporary.width,
      height: temporary.height,
      groupId: groupId,
      charCaptions: _savedCharCaptions(temporary.params),
    );
    await storage.deleteArtistLabTemporaryImage(temporary.filePath);
    await _commitCompletedHistory([item]);
    return item;
  }

  Future<void> deleteArtistLabTemporary(HistoryItem temporary) =>
      storage.deleteArtistLabTemporaryImage(temporary.filePath);

  Future<List<HistoryItem>> generateBatchRedrawItems({
    required Uint8List sourceBytes,
    required GenerateParams itemParams,
    required GenerateExtras itemExtras,
    required double strength,
    required String groupName,
    String? historyGroupId,
    bool Function()? cancelled,
  }) async {
    if (_naiChanging) throw StateError('账号正在切换，未提交请求');
    _naiOperationCount++;
    try {
    void throwIfCancelled() {
      if (cancelled?.call() == true) {
        throw const GenerationCancelledException();
      }
    }

    if (settings.relayImageProtocol == 'openai-images' || (settings.imageProvider != 'novelai' && (settings.imageProvider != 'openai-images' || !novelAiEnvelopeModels.contains(settings.compatibleImage['model'])))) {
      throw StateError('当前兼容图片服务未接入图生图；请切回 NovelAI，未自动回退或提交');
    }
    final snapshot = AppSettings.fromJson(jsonDecode(jsonEncode(settings.toJson())));
    throwIfCancelled();
    final token = await storage.getToken();
    throwIfCancelled();
    if (token == null || token.isEmpty) {
      throw Exception(_rt('error.naiTokenRequired'));
    }
    GenerationScope.current?.credentials(token, snapshot);
    final taskParams = itemParams.copy()
      ..positivePrompt = expandPromptWildcards(itemParams.positivePrompt)
      ..negativePrompt = expandPromptWildcards(itemParams.negativePrompt);
    if (itemExtras.vibeImages.isNotEmpty && !taskParams.supportsVibeTransfer) {
      throw Exception(_rt('error.vibeUnsupportedV5'));
    }
    if (itemExtras.preciseReferences.isNotEmpty &&
        !taskParams.supportsPreciseReference) {
      throw Exception(_rt('error.preciseV45Only'));
    }
    account = await _fetchAccountPreservingLast(token);
    throwIfCancelled();
    final quote = calculateImageGenerationAnlas(
      params: taskParams,
      account: account,
      extras: itemExtras,
      imageToImage: true,
      strength: strength,
      alreadyEncodedVibes: api.countCachedVibes(taskParams.model, itemExtras),
      preciseReferenceCount: itemExtras.preciseReferences.length,
      language: settings.language,
    );
    if (quote.insufficient) {
      status = _rf('status.insufficientItem', {
        'amount': quote.amount,
        'balance': quote.balance ?? _unknown(),
      });
      notifyListeners();
    }
    final groupId = await ensureHistoryGroup(groupName, historyGroupId);
    throwIfCancelled();
    GenerationScope.current?.credentials(token, snapshot);
    final (images, seed) = await api.img2img(
      token,
      snapshot,
      taskParams,
      itemExtras.copy(),
      sourceBytes,
      I2IParams(strength: strength),
    );
    // The response was paid for: do not discard it on a late cancellation.
    if (images.isEmpty) throw Exception(_rt('error.noImagesReturned'));
    final items = <HistoryItem>[];
    String? saveError;
    for (final bytes in images) {
      try {
        items.add(await storage.saveImage(bytes, taskParams, seed,
            feature: 'batch-redraw',
            groupId: groupId,
            charCaptions: itemExtras.charCaptions));
      } on SavedImageHistoryException catch (error) {
        items.add(error.item);
        saveError = '图片已保存，但历史记录写入失败';
      } catch (_) {
        saveError = '图片保存未全部完成，请检查输出目录和剩余空间';
        break;
      }
    }
    await _commitCompletedHistory(items);
    // Balance refresh is best effort, uses the captured service, and cannot hide
    // already saved results or overwrite a newly selected provider's balance.
    try {
      if (cancelled?.call() != true && comicImageBinding(settings) == comicImageBinding(snapshot)
          && await storage.getToken() == token) {
        final fresh = await api.fetchAccount(token, snapshot);
        if (comicImageBinding(settings) == comicImageBinding(snapshot)) {
          account = fresh.stale && account.hasToken ? account.copyWith(stale: true) : fresh;
        }
      }
    } catch (_) {}
    notifyListeners();
    if (saveError != null) {
      throw SavedBatchImagesException(items, '$saveError；已落盘 ${items.length}/${images.length} 张，没有自动重新生成');
    }
    return items;
    } finally { _naiOperationCount--; notifyListeners(); }
  }

  /// Kept for existing callers; the shared queue consumes every returned image.
  Future<HistoryItem> generateBatchRedrawItem({
    required Uint8List sourceBytes, required GenerateParams itemParams,
    required GenerateExtras itemExtras, required double strength,
    required String groupName, String? historyGroupId, bool Function()? cancelled,
  }) async => (await generateBatchRedrawItems(sourceBytes: sourceBytes,
      itemParams: itemParams, itemExtras: itemExtras, strength: strength,
      groupName: groupName, historyGroupId: historyGroupId, cancelled: cancelled)).first;

  Future<void> moveHistory(String id,String? groupId) => moveHistoryItems({id},groupId);
  Future<void> moveHistoryItems(Set<String> ids,String? groupId) async {
    if(ids.any(_historyFileOperations.contains))throw StateError('Images are being processed');
    _historyFileOperations.addAll(ids);
    final previous=List<HistoryItem>.of(history);
    try {history=await storage.moveHistoryItems(Set.of(ids),groupId);
      _rebindConvertedHistoryPaths(previous);
      for(final item in previous){if(ids.contains(item.id))evictImageFileCache(item.filePath);}
      if(current!=null)current=history.where((h)=>h.id==current!.id).firstOrNull;notifyListeners();}
    finally {_historyFileOperations.removeAll(ids);}
  }
  void _forgetHistoryImages(Set<String> ids,List<HistoryItem> previous) {
    final paths=previous.where((h)=>ids.contains(h.id) && !history.any((live)=>live.filePath==h.filePath)).map((h)=>h.filePath).toSet();
    for(final path in paths){evictImageFileCache(path);}
    if(current!=null && ids.contains(current!.id))current=history.firstOrNull;
    if(paths.contains(workbenchImage?.filePath)){_workbenchLoadRevision++;workbenchImage=null;}
    if(paths.contains(_latestI2IResult?.filePath))_latestI2IResult=null;
    if(paths.contains(i2iOriginalImage?.filePath))i2iOriginalImage=null;
    if(paths.contains(comparisonBefore?.filePath)||paths.contains(comparisonAfter?.filePath)) {
      comparisonBefore=null;comparisonAfter=null;comparisonSurface=null;comparisonAutoOpenPending=false;
    }
  }
  Future<WorksBatchResult> deleteHistoryItems(Set<String> ids) async {
    if(ids.any(_historyFileOperations.contains))throw StateError('Images are being processed');
    _historyFileOperations.addAll(ids);final previous=List<HistoryItem>.of(history);
    try {final result=await storage.deleteHistoryItems(Set.of(ids));history=await storage.getHistory();
      _forgetHistoryImages(result.removedIds,previous);notifyListeners();return result;}
    finally {_historyFileOperations.removeAll(ids);}
  }
  void _rebindHistoryPaths(
    Map<String, String> changed, {
    Map<String, HistoryItem>? liveById,
  }) {
    if (changed.isEmpty) return;
    for (final oldPath in changed.keys) {
      evictImageFileCache(oldPath);
    }
    final selected = current;
    if (selected != null) {
      if (liveById != null && liveById.containsKey(selected.id)) {
        current = liveById[selected.id];
      } else if (changed.containsKey(selected.filePath)) {
        current = HistoryItem.fromJson({
          ...selected.toJson(),
          'filePath': changed[selected.filePath]!,
        });
      }
    }
    WorkingImage? rebind(WorkingImage? image) {
      if (image == null) return null;
      final path = changed[image.filePath];
      return path == null
          ? image
          : WorkingImage(filePath: path, width: image.width, height: image.height);
    }
    if (workbenchImage != null && changed.containsKey(workbenchImage!.filePath)) {
      _workbenchLoadRevision++;
    }
    workbenchImage = rebind(workbenchImage);
    i2iOriginalImage = rebind(i2iOriginalImage);
    _latestI2IResult = rebind(_latestI2IResult);
    comparisonBefore = rebind(comparisonBefore);
    comparisonAfter = rebind(comparisonAfter);
    final edit = inpaintEditSession;
    if (edit != null &&
        (changed.containsKey(edit.source.filePath) ||
            (edit.original != null &&
                changed.containsKey(edit.original!.filePath)))) {
      inpaintEditSession = InpaintEditSession(
        source: rebind(edit.source)!,
        original: rebind(edit.original),
        sourceMode: edit.sourceMode,
        engine: edit.engine,
        sizeMode: edit.sizeMode,
        customSize: edit.customSize,
        region: edit.region,
        maskBytes: edit.maskBytes,
        strokes: edit.strokes,
        inverted: edit.inverted,
      );
    }
  }
  void _rebindConvertedHistoryPaths(List<HistoryItem> previous) {
    final live = {for (final item in history) item.id: item};
    final changed = <String, String>{};
    for (final item in previous) {
      final next = live[item.id];
      if (next != null && next.filePath != item.filePath) changed[item.filePath] = next.filePath;
    }
    _rebindHistoryPaths(changed, liveById: live);
  }
  bool get hasPendingHistoryReconciliation => storage.historyReconcilePending;
  bool _reconcilingHistory=false;
  Future<void> reconcileMissingHistory() async {
    if(!booted || _reconcilingHistory || busy || _historyFileOperations.isNotEmpty)return;
    _reconcilingHistory=true;final previous=List<HistoryItem>.of(history);
    try {final ids=await storage.reconcileMissingHistory();history=await storage.getHistory();
      _rebindConvertedHistoryPaths(previous);
      _forgetHistoryImages(ids,previous);notifyListeners();}finally {_reconcilingHistory=false;}
  }

  final Set<String> _historyFileOperations = {};
  Future<void> renameHistory(String id, String name) async {
    if (!_historyFileOperations.add(id)) throw StateError('该图片正在处理，请稍后重试');
    try {
      final original=history.where((item)=>item.id==id).firstOrNull;
      if (original==null || name.trim().isEmpty) throw StateError('图片记录或名称无效');
      final previousIds=history.map((item)=>item.id).toSet();
      final renamed=await storage.renameHistoryFile(original,name);
      if (renamed.filePath==original.filePath) return;
      late HistoryItem committed;
      try {
        history = await storage.mutateHistory((rows) {
          final live=rows.where((item)=>item.id==id).firstOrNull;
          if(live==null||live.filePath!=original.filePath)throw StateError('图片记录已变化，请重新读取');
          committed=HistoryItem.fromJson({...live.toJson(),'filePath':renamed.filePath});
          // Preserve images delivered to the UI while the file copy awaited;
          // only new IDs may merge, so a concurrently deleted old row cannot
          // be resurrected or overwrite a committed group change.
          final additions=history.where((item)=>!previousIds.contains(item.id) && !rows.any((row)=>row.id==item.id));
          return [...additions,...rows.map((item)=>item.id==id?committed:item)];
        });
      } catch (_) {
        try {await storage.discardRenameCopy(renamed);}catch(_){}
        rethrow;
      }
      _rebindHistoryPaths(
        {original.filePath: committed.filePath},
        liveById: {committed.id: committed},
      );
      final cleaned=await storage.finishRenameCopy(original,renamed,
        deleteOriginal:!history.any((item)=>item.id!=id&&item.filePath==original.filePath));
      if(!cleaned){status=switch(settings.language){
        'en-US'=>'New name saved. Old-path cleanup was not confirmed; inspect the original location.',
        'zh-TW'=>'新名稱已保存；未能確認舊路徑清理，請核對原位置。',
        'ja-JP'=>'新しい名前は保存済みです。旧パスの削除は未確認です。元の場所を確認してください。',
        'ko-KR'=>'새 이름은 저장되었습니다. 이전 경로 정리를 확인하지 못했습니다. 원래 위치를 확인하세요.',
        _=>'新名称已保存；未能确认旧路径清理，请核对原位置。'};}
      notifyListeners();
    } finally { _historyFileOperations.remove(id); }
  }

  Future<String> exportHistory(
    List<HistoryItem> items, {
    String archiveName = 'Langbai-NovelAI-Studio',
  }) =>
      storage.exportHistoryZip(
        items,
        groups,
        archiveName: archiveName,
        language: settings.language,
      );

  void selectImage(HistoryItem item) {
    _workbenchLoadRevision++;
    current = item;
    comparisonBefore=null;comparisonAfter=null;comparisonSurface=null;comparisonAutoOpenPending=false;
    notifyListeners();
  }

  Future<void> deleteHistory(String id) async {
    final result=await deleteHistoryItems({id});if(result.failedIds.isNotEmpty)throw const FileSystemException('Image could not be removed; record retained');
  }

  Future<void> deleteHistoryFiles(Iterable<String> filePaths) async {
    final targets = filePaths.where((path) => path.isNotEmpty).toSet();
    if(history.any((item)=>targets.contains(item.filePath)&&_historyFileOperations.contains(item.id)))throw StateError('图片正在处理，请稍后重试');
    if (targets.isEmpty) return;
    final removed = <({int index, HistoryItem item})>[
      for (var index = 0; index < history.length; index++)
        if (targets.contains(history[index].filePath))
          (index: index, item: history[index]),
    ];
    final previousCurrent = current;
    history = history.where((item) => !targets.contains(item.filePath)).toList();
    if (current != null && targets.contains(current!.filePath)) {
      current = history.isNotEmpty ? history.first : null;
    }
    notifyListeners();
    try {
      await storage.deleteHistoryFiles(targets);
      for (final path in targets) {
        evictImageFileCache(path);
      }
    } catch (_) {
      final restored = List<HistoryItem>.of(history);
      for (final entry in removed) {
        if (!restored.any((item) => item.id == entry.item.id)) {
          restored.insert(entry.index.clamp(0, restored.length), entry.item);
        }
      }
      history = restored;
      if (previousCurrent != null &&
          targets.contains(previousCurrent.filePath)) {
        current = previousCurrent;
      }
      notifyListeners();
      rethrow;
    }
  }

  // Drop a history record whose image file is gone from disk (called when a
  // gallery tile can't find its file mid-session). Re-checks existence so a
  // present file is never removed; only the record is dropped (file already
  // gone), keeping the in-app library in sync without showing broken tiles.
  Future<void> dropMissingImage(String id) => reconcileMissingHistory();

  Future<int?> _authorizeQuotedRun(
    String token,
    AnlasQuote Function(AccountSummary account) buildQuote,
  ) async {
    account = await _fetchAccountPreservingLast(token);
    final quote = buildQuote(account);
    _checkExternalAnlas(quote);
    if (!quote.ok || quote.amount == null) throw Exception(quote.message);
    if (quote.insufficient) {
      status = _rf('status.insufficientThisRun', {
        'amount': quote.amount,
        'balance': quote.balance ?? _unknown(),
      });
    }
    lastAnlasSpent = null;
    _pendingAuthorizedBalance = account.anlasBalance;
    notifyListeners();
    return account.anlasBalance;
  }

  Future<String> _finishQuotedRun(String token, int? before) async {
    account = await _fetchAccountPreservingLast(token);
    final after = account.anlasBalance;
    lastAnlasSpent =
        before != null && after != null ? max(0, before - after) : null;
    _pendingAuthorizedBalance = null;
    return _spentText(lastAnlasSpent);
  }

  int? _externalAnlasLimit;
  Future<T> withExternalAnlasLimit<T>(int limit,Future<T> Function() action) async {
    if(_externalAnlasLimit!=null || busy)throw StateError('Another image task is running');
    _externalAnlasLimit=limit;
    try {
      final account=naiAccounts.active;
      if(account==null)return await action();
      // Hold the approved account lease before any executor await or token read.
      return await naiAccounts.operation((_)=>action(),expectedToken:account.token,profileId:account.profile.id);
    } finally {_externalAnlasLimit=null;}
  }
  void _checkExternalAnlas(AnlasQuote quote) {
    if(_externalAnlasLimit!=null && (!quote.ok || quote.amount==null || quote.amount!>_externalAnlasLimit!)) {
      throw StateError('MCP cost is above the human-approved budget; no image request submitted');
    }
  }

  Future<void> _withTokenRun(Future<void> Function(String token) fn, {bool requireIdle = false}) async {
    final token = await storage.getToken();
    if (busy && (requireIdle || stationBilling)) return;
    if (token == null || token.isEmpty) {
      status = _rt('error.tokenRequired');
      _reportGenerationNotice(status);
      notifyListeners();
      return;
    }
    generationNotice = null;
    busy = true;
    notifyListeners();
    try {
      await fn(token);
      if (insufficientBalanceAlert != null && generationNotice == null) {
        insufficientBalanceAlert = null;
      }
    } catch (e) {
      final message = e.toString().replaceFirst('Exception: ', '');
      final balanceFailure = isInsufficientBalanceError(e);
      final before = _pendingAuthorizedBalance;
      if (balanceFailure) {
        try {
          account = await _fetchAccountPreservingLast(token);
        } catch (_) {}
        final after = account.anlasBalance;
        lastAnlasSpent =
            before != null && after != null ? max(0, before - after) : null;
        status = message;
        insufficientBalanceAlert = _buildInsufficientBalanceAlert(e);
        insufficientBalanceAlertSequence++;
      } else if (before != null) {
        account = await _fetchAccountPreservingLast(token);
        final after = account.anlasBalance;
        lastAnlasSpent = after == null ? null : max(0, before - after);
        status = lastAnlasSpent == null
            ? _rf('status.failureActualUnknown', {'message': message})
            : _rf('status.failureActualSpent', {
                'message': message,
                'amount': lastAnlasSpent,
              });
      } else {
        status = message;
      }
      _reportGenerationNotice(status);
    } finally {
      _pendingAuthorizedBalance = null;
      busy = false;
      notifyListeners();
    }
  }

  Future<Uint8List> _workbenchBytes() async {
    final img = workbenchImage;
    if (img == null) throw Exception(_rt('error.workbenchRequired'));
    return storage.readImage(img.filePath);
  }

  void _prependHistory(List<HistoryItem> items, {bool useAsWorkbench = false}) {
    history = [...items, ...history];
    if (items.isNotEmpty) {
      current = items.first;
      _showResultInPreview = true;
      if (useAsWorkbench && workbenchImage != null) {
        _latestI2IResult = null;
        workbenchImage = WorkingImage(
          filePath: items.first.filePath,
          width: items.first.width,
          height: items.first.height,
        );
      }
    }
    notifyListeners();
  }

  Future<void> _preloadCompletedItems(List<HistoryItem> items) async {
    if (items.isEmpty) return;
    try {
      await _preloadCompletedImage(items.first.filePath);
    } catch (_) {
      // Generation and persistence already succeeded. A display-cache failure
      // must not discard the result or report the paid request as failed.
    }
  }

  Future<void> _commitCompletedHistory(
    List<HistoryItem> items, {
    bool useAsWorkbench = false,
    int? sourceRevision,
    WorkingImage? latestI2IResult,
    VoidCallback? beforeCommit,
  }) async {
    await _preloadCompletedItems(items);
    if (_compatibleDisposed) return;
    beforeCommit?.call();
    final sameInput = sourceRevision == null || sourceRevision == _workbenchLoadRevision;
    if (sameInput && latestI2IResult != null) _latestI2IResult = latestI2IResult;
    _prependHistory(items, useAsWorkbench: sameInput && useAsWorkbench);
  }

  static (int, int) readImageDimensions(Uint8List b) {
    return decodeImageDimensions(b);
  }

  late final ExternalMcpRuntime externalMcp = ExternalMcpRuntime(this);

  @override
  void dispose() {
    _previewNotifyTimer?.cancel();
    _previewNotifyTimer = null;
    _pendingPreviewNotify = false;
    if (_paramPersistTimer != null) {
      _paramPersistTimer!.cancel();
      _paramPersistTimer = null;
      if (!bootReadFailed) {
        storage.setParams(params);
      }
    }
    if (_promptTypingTimer != null) {
      _promptTypingTimer!.cancel();
      _promptTypingTimer = null;
      if (!bootReadFailed) {
        storage.setParams(params);
      }
    }
    externalMcp.dispose();
    multilingualTags.dispose();
    _comic?.dispose();
    _japaneseComic?.dispose();
    templateLibrary.removeListener(_templateLibraryChanged);
    templateLibrary.dispose();
    _batchRedraw?.dispose();
    _compatibleDisposed = true;
    _relayInbox.dispose();
    if (!_relayBootReady.isCompleted) _relayBootReady.complete();
    if (identical(_relayChannelOwner, this)) {
      _relayChannelOwner = null;
      _relayImportChannel.setMethodCallHandler(null);
    }
    _reuseHistoryRevision++;
    if(_stationChoice?.isCompleted==false)_stationChoice!.complete(false);
    _directorScope?.cancel();
    _queueSubmission?.cancel();
    for(final scope in _artistScopes.toList()){scope.cancel();}
    _compatibleCancellation?.cancel();
    for(final timer in _textJobTimers){timer.cancel();}
    _textJobTimers.clear();
    _quoteTimer?.cancel();
    _toolPersistTimer?.cancel();
    _opusUsageTimer?.cancel();
    _proxyRefreshTimer?.cancel();
    _automaticBackupTimer?.cancel();
    BackgroundQueueService.removeCancelHandler(cancelGeneration);
    api.cancelActiveGeneration();
    super.dispose();
  }
}

List<int> _splitQuote(int amount, int count) {
  final safeCount = max(1, count);
  final base = amount ~/ safeCount;
  final remainder = amount % safeCount;
  return List<int>.generate(
    safeCount,
    (index) => base + (index < remainder ? 1 : 0),
  );
}

extension on String {
  String? get ifEmptyNull => trim().isEmpty ? null : this;
}

extension _FirstOrNull<T> on Iterable<T> {
  T? get firstOrNull => isEmpty ? null : first;
}

String _cleanError(Object error) =>
    redactRelayImportSecrets(error.toString().replaceFirst('Exception: ', ''));

ReversePromptMode _modeFromSetting(String value, ReversePromptMode fallback) =>
    ReversePromptMode.values.firstWhere(
      (mode) => mode.value == value,
      orElse: () => fallback,
    );
