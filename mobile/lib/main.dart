import 'ui/compact_workbench.dart';
import 'ui/insufficient_balance_ui.dart';
import 'ui/startup_update_prompt.dart';
import 'screens/novelai_accounts_screen.dart';
import 'screens/style_library_screen.dart';
import 'i18n/style_library_text.dart';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'i18n/app_locales.dart';
import 'models/nai_models.dart';
import 'screens/gallery_screen.dart';
import 'screens/local_favorites_screen.dart';
import 'i18n/local_favorites_text.dart';
import 'screens/ai_log_screen.dart';
import 'screens/studio_agent_screen.dart';
import 'screens/data_backup_settings.dart';
import 'screens/generate_screen.dart';
import 'screens/inspect_screen.dart';
import 'screens/metadata_inspector_screen.dart';
import 'screens/online_gallery_screen.dart';
import 'screens/tools_hub_screen.dart';
import 'screens/settings_screen.dart';
import 'screens/tools_screen.dart';
import 'state/app_state.dart';
import 'services/background_queue_service.dart';
import 'ui/onboarding.dart';
import 'ui/studio_shell.dart';
import 'ui/studio_theme.dart';
import 'ui/android/android_gate.dart';
import 'ui/android/android_tokens.dart';
import 'ui/android/android_studio_shell.dart';
import 'ui/global_typography.dart';
import 'services/ui_fonts.dart';
import 'models/ui_typography.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  if (Platform.isAndroid) {
    FlutterForegroundTask.initCommunicationPort();
  }
  BackgroundQueueService.initialize();
  runApp(ChangeNotifierProvider(
      create: (_) => AppState()..load(), child: const NovelAIApp()));
}

String _incomingBackupLoadingText(Object? language) =>
    switch (normalizeAppLocaleCode(language)) {
      'zh-TW' => '正在讀取分享的備份檔…',
      'en-US' => 'Reading the shared backup…',
      'ja-JP' => '共有されたバックアップを読み込み中…',
      'ko-KR' => '공유된 백업을 읽는 중…',
      _ => '正在读取分享的备份文件…',
    };

class NovelAIApp extends StatelessWidget {
  const NovelAIApp({super.key});

  @override
  Widget build(BuildContext context) {
    final typography=context.select<AppState,UiTypography>((s)=>s.effectiveUiTypography);
    final family=uiFontFamily(typography.font);
    final theme = context.select<AppState, String>((s) => s.settings.theme);
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    final localeInfo = appLocaleInfoFor(language);
    final reduceMotion =
        context.select<AppState, bool>((s) => s.settings.reduceMotion);
    return MaterialApp(
      title: appName,
      debugShowCheckedModeBanner: false,
      locale: localeInfo.locale,
      supportedLocales: supportedAppLocales.map((locale) => locale.locale),
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ],
      theme: withUiFont(isAndroidRedesign(context) ? androidStudioTheme(StudioTheme.light()) : StudioTheme.light(),family),
      darkTheme: withUiFont(isAndroidRedesign(context) ? androidStudioTheme(StudioTheme.dark()) : StudioTheme.dark(),family),
      themeMode: switch (theme) {
        'light' => ThemeMode.light,
        'dark' => ThemeMode.dark,
        _ => ThemeMode.system,
      },
      builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
              textScaler: StudioTextScaler(MediaQuery.textScalerOf(context),typography.scale/100),
              disableAnimations: reduceMotion ||
                  MediaQuery.disableAnimationsOf(context)),
          child: UiTypographyScope(family:family, child: Theme(
              data: withUiTextLayout(Theme.of(context),StudioTextScaler(MediaQuery.textScalerOf(context),typography.scale/100)).copyWith(
                  expansionTileTheme: Theme.of(context)
                      .expansionTileTheme
                      .copyWith(
                          expansionAnimationStyle: reduceMotion ||
                                  MediaQuery.disableAnimationsOf(context)
                              ? AnimationStyle.noAnimation
                              : AppMotion.disclosureStyle)),
              child: GestureDetector(
                behavior: HitTestBehavior.translucent,
                onTap: () => FocusManager.instance.primaryFocus?.unfocus(),
                child: child ?? const SizedBox.shrink(),
              )))),
      home: const HomeShell(),
    );
  }
}

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  static const _navigationOrderKey = 'mobile_navigation_order_v1';
  static const _incomingBackupChannel =
      MethodChannel('langbai.novelai/incoming_backup');
  static const _incomingBackupPending = '__incoming_backup_pending__';

  int _index = 0;
  bool _androidSettingsDetailOpen = false;
  List<int>? _navigationOrder;
  bool _onboardingScheduled = false;
  bool _v5NoticeScheduled = false;
  bool _v5NoticeCompleted = false;
  bool _incomingBackupInitialChecked = !Platform.isAndroid && !Platform.isIOS;
  bool _incomingBackupRouteScheduled = false;
  final List<String> _pendingIncomingBackups = [];
  final Set<String> _handledIncomingBackups = {};
  String? _shownRelayImportNoticeId;
  late final List<Widget> _pages;

  static const _destinationIcons = [
    (icon: Icons.auto_awesome_outlined, selectedIcon: Icons.auto_awesome),
    (icon: Icons.brush_outlined, selectedIcon: Icons.brush),
    (icon: Icons.tune_outlined, selectedIcon: Icons.tune),
    (icon: Icons.visibility_outlined, selectedIcon: Icons.visibility),
    (icon: Icons.translate_outlined, selectedIcon: Icons.translate),
    (icon: Icons.data_object_outlined, selectedIcon: Icons.data_object),
    (icon: Icons.widgets_outlined, selectedIcon: Icons.widgets),
    (
      icon: Icons.collections_bookmark_outlined,
      selectedIcon: Icons.collections_bookmark
    ),
    (icon: Icons.public_outlined, selectedIcon: Icons.public),
    (
      icon: Icons.local_fire_department_outlined,
      selectedIcon: Icons.local_fire_department_rounded
    ),
    (icon: Icons.photo_library_outlined, selectedIcon: Icons.photo_library),
    (icon: Icons.receipt_long_outlined, selectedIcon: Icons.receipt_long),
    (icon: Icons.settings_outlined, selectedIcon: Icons.settings),
    (icon: Icons.palette_outlined, selectedIcon: Icons.palette),
    (icon: Icons.star_border, selectedIcon: Icons.star),
  ];

  @override
  void initState() {
    super.initState();
    _loadNavigationOrder();
    _pages = [
      Builder(builder: (context) => SafeArea(bottom: false, child: Column(children: [if (CompactWorkbenchScope.maybeOf(context) == null) const NovelAiAccountSelector(), const Expanded(child: GenerateScreen())]))),
      const ToolsScreen(kind: ToolPageKind.inpaint),
      const ToolsScreen(kind: ToolPageKind.postprocess),
      const InspectScreen(kind: InspectPageKind.reverse),
      const InspectScreen(kind: InspectPageKind.convert),
      MetadataInspectorScreen(
        onBack: () {
          if (mounted) setState(() => _index = 0);
        },
        onOpenGenerate: () {
          if (mounted) setState(() => _index = 0);
        },
      ),
      const ToolsHubScreen(),
      const Scaffold(
        body: SafeArea(
          child: ReferencePresetLibraryPanel(
            standalone: true,
            showClose: false,
          ),
        ),
      ),
      const OnlineGalleryScreen(),
      const StudioAgentScreen(),
      GalleryScreen(
        onOpenCreate: () {
          if (mounted) setState(() => _index = 0);
        },
        onOpenMetadata: () {
          if (mounted) setState(() => _index = 5);
        },
      ),
      const AiLogScreen(),
      _settingsPage(),
      StyleLibraryScreen(onApply: () {
        if (mounted) setState(() => _index = 0);
      }),
      const LocalFavoritesScreen(),
    ];
    _initializeIncomingBackupChannel();
  }

  SettingsScreen _settingsPage({bool active = true}) => SettingsScreen(
        androidActive: active,
        onOpenDiagnostics: () {
          if (mounted) setState(() => _index = 11);
        },
        onAndroidDetailChanged: (open) {
          if (mounted && _androidSettingsDetailOpen != open) {
            setState(() => _androidSettingsDetailOpen = open);
          }
        },
      );

  Future<void> _loadNavigationOrder() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getStringList(_navigationOrderKey);
      if (raw == null) return;
      final saved = raw.map(int.tryParse).toList();
      if (saved.any((index) => index == null)) return;
      if (mounted) {
        setState(() => _navigationOrder =
            StudioAdaptiveShell.normalizeDestinationOrder(saved.cast<int>(), _destinationIcons.length));
      }
    } catch (_) {
      // Navigation remains usable in its default order if preferences fail.
    }
  }

  Future<void> _saveNavigationOrder(List<int> order) async {
    try {
      final next = StudioAdaptiveShell.normalizeDestinationOrder(order, _destinationIcons.length);
      final prefs = await SharedPreferences.getInstance();
      if (!await prefs.setStringList(_navigationOrderKey, next.map((n) => '$n').toList())) {
        throw StateError('Could not save navigation order');
      }
      if (mounted) setState(() => _navigationOrder = next);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('无法保存导航排序')));
      }
    }
  }

  @override
  void dispose() {
    _incomingBackupChannel.setMethodCallHandler(null);
    super.dispose();
  }

  Future<void> _initializeIncomingBackupChannel() async {
    if (!Platform.isAndroid && !Platform.isIOS) return;
    _incomingBackupChannel.setMethodCallHandler((call) async {
      if (call.method == 'backupReceived') {
        if (mounted && !_incomingBackupInitialChecked) {
          setState(() => _incomingBackupInitialChecked = true);
        }
        _queueIncomingBackup(call.arguments);
      } else if (call.method == 'backupReceiveFinished' && mounted) {
        setState(() => _incomingBackupInitialChecked = true);
      }
    });
    var waitingForNativeCopy = false;
    try {
      final initial = await _incomingBackupChannel
          .invokeMethod<Object?>('takeInitialBackup');
      waitingForNativeCopy = initial?.toString() == _incomingBackupPending;
      if (!waitingForNativeCopy) _queueIncomingBackup(initial);
    } on MissingPluginException {
      // Native file association is unavailable on unsupported build targets.
    } on PlatformException {
      // The normal in-app file picker remains available if native delivery
      // fails on a vendor-specific Android/iOS build.
    } finally {
      if (mounted && !waitingForNativeCopy) {
        setState(() => _incomingBackupInitialChecked = true);
        _scheduleIncomingBackupRoute();
      }
    }
  }

  void _queueIncomingBackup(Object? rawPath) {
    final path = rawPath?.toString().trim() ?? '';
    if (!mounted || path.isEmpty || _handledIncomingBackups.contains(path)) {
      return;
    }
    if (!_pendingIncomingBackups.contains(path)) {
      setState(() => _pendingIncomingBackups.add(path));
    }
    _scheduleIncomingBackupRoute();
  }

  void _scheduleIncomingBackupRoute() {
    if (!mounted ||
        _incomingBackupRouteScheduled ||
        _pendingIncomingBackups.isEmpty) {
      return;
    }
    if (!context.read<AppState>().booted) return;
    _incomingBackupRouteScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted || _pendingIncomingBackups.isEmpty) {
        _incomingBackupRouteScheduled = false;
        return;
      }
      final path = _pendingIncomingBackups.removeAt(0);
      _handledIncomingBackups.add(path);
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => IncomingBackupImportScreen(filePath: path),
        ),
      );
      try {
        final cachedCopy = File(path);
        if (await cachedCopy.exists()) await cachedCopy.delete();
      } catch (_) {
        // Cache cleanup is best-effort and never affects an already completed
        // import or the original document owned by the sharing application.
      }
      if (!mounted) return;
      setState(() => _incomingBackupRouteScheduled = false);
      _scheduleIncomingBackupRoute();
    });
  }

  @override
  Widget build(BuildContext context) {
    final booted = context.select<AppState, bool>((s) => s.booted);
    if (!booted) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    _scheduleIncomingBackupRoute();
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    final relayNotice = context.select<AppState, Object?>(
      (s) => s.lastRelayImportNotice,
    );
    if (relayNotice != null) {
      final notice = context.read<AppState>().lastRelayImportNotice;
      if (notice != null && notice.id != _shownRelayImportNoticeId) {
        _shownRelayImportNoticeId = notice.id;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          final messenger = ScaffoldMessenger.maybeOf(context);
          if (messenger == null) return;
          final isError = relayImportNoticeIsError(notice.status);
          final text = relayImportNoticeText(
            context.read<AppState>().settings.language,
            notice.status,
          );
          messenger
            ..hideCurrentSnackBar()
            ..showSnackBar(SnackBar(
              behavior: SnackBarBehavior.floating,
              duration: Duration(seconds: isError ? 6 : 5),
              backgroundColor: isError
                  ? Theme.of(context).colorScheme.errorContainer
                  : null,
              content: Text(
                text,
                style: isError
                    ? TextStyle(
                        color: Theme.of(context).colorScheme.onErrorContainer,
                      )
                    : null,
              ),
            ));
        });
      }
    }
    if (!_incomingBackupInitialChecked) {
      return Scaffold(
        body: SafeArea(
          child: Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const CircularProgressIndicator(),
                const SizedBox(height: 16),
                Text(_incomingBackupLoadingText(language)),
              ],
            ),
          ),
        ),
      );
    }
    final labels = [
      ...mainDestinationLabelsFor(language),
      styleLibraryText(language)['title']!,
      localFavoritesLabelFor(language)
    ];
    final shellText = shellTextFor(language);
    final destinations = [
      for (var i = 0; i < _destinationIcons.length; i++)
        StudioDestination(
          label: labels[i],
          icon: _destinationIcons[i].icon,
          selectedIcon: _destinationIcons[i].selectedIcon,
        ),
    ];
    final bootReadFailed =
        context.select<AppState, bool>((s) => s.bootReadFailed);
    final bootReadError =
        context.select<AppState, String?>((s) => s.bootReadError);
    final needsOnboarding =
        context.select<AppState, bool>((s) => s.needsNetworkOnboarding);
    final handlingIncomingBackup = !_incomingBackupInitialChecked ||
        _incomingBackupRouteScheduled ||
        _pendingIncomingBackups.isNotEmpty;
    if (!bootReadFailed &&
        !handlingIncomingBackup &&
        needsOnboarding &&
        !_onboardingScheduled) {
      _onboardingScheduled = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _showNetworkOnboarding();
      });
    }
    final currentModelIsV5 =
        context.select<AppState, bool>((s) => s.params.isV5);
    final balanceAlertSeq =
        context.select<AppState, int>((s) => s.insufficientBalanceAlertSequence);
    if (balanceAlertSeq > 0) {
      scheduleInsufficientBalanceDialogIfNeeded(
        context,
        context.read<AppState>(),
      );
    }
    if (!bootReadFailed &&
        !handlingIncomingBackup &&
        !needsOnboarding &&
        !currentModelIsV5 &&
        !_v5NoticeScheduled) {
      _v5NoticeScheduled = true;
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        try { await _showV5MigrationNotice(); }
        finally { if (mounted) setState(() => _v5NoticeCompleted = true); }
      });
    }
    final promptReady = !bootReadFailed &&
        !handlingIncomingBackup &&
        !needsOnboarding &&
        (currentModelIsV5 || _v5NoticeCompleted);
    final Widget shell = isAndroidRedesign(context)
        ? StartupUpdatePrompt(
            ready: promptReady,
            child: AndroidStudioShell(
              selectedIndex: _index,
              recommendation: const NovelAiRelayRecommendation(iconOnly: true),
              accountControls: const NovelAiAccountSelector(),
              onDestinationSelected: (index) {
                FocusManager.instance.primaryFocus?.unfocus();
                setState(() => _index = index);
              },
              destinations: destinations,
              pages: [
                ..._pages.take(12),
                _settingsPage(active: _index == 12),
                ..._pages.skip(13),
              ],
              language: language,
              nestedDetailActive: _index == 12 && _androidSettingsDetailOpen,
              destinationOrder: _navigationOrder,
              onDestinationOrderChanged: _saveNavigationOrder,
            ),
          )
        : StartupUpdatePrompt(
            ready: promptReady,
            child: StudioAdaptiveShell(
              selectedIndex: _index,
              onDestinationSelected: (index) {
                FocusManager.instance.primaryFocus?.unfocus();
                setState(() => _index = index);
              },
              destinations: destinations,
              pages: _pages,
              moreLabel: shellText.moreLabel,
              allFeaturesLabel: shellText.allFeatures,
              destinationOrder: _navigationOrder,
              onDestinationOrderChanged: _saveNavigationOrder,
            ),
          );
    if (!bootReadFailed) return shell;
    return Column(
      children: [
        BootReadFailureBanner(
          language: language,
          errorSummary: bootReadError ?? '',
          onRetry: () => context.read<AppState>().load(),
          onOpenSettings: () {
            FocusManager.instance.primaryFocus?.unfocus();
            setState(() => _index = 12);
          },
          loadDiagnostics: () =>
              context.read<AppState>().readAndroidStorageDiagnostics(),
        ),
        Expanded(child: shell),
      ],
    );
  }

  Future<void> _showNetworkOnboarding() async {
    final openSettings = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      useSafeArea: false,
      builder: (_) => const Dialog.fullscreen(child: OnboardingFlow()),
    );
    if (!mounted) return;
    await context.read<AppState>().dismissNetworkOnboarding();
    if (openSettings == true && mounted) setState(() => _index = 12);
  }

  Future<void> _showV5MigrationNotice() async {
    const key = 'langbai.notice.v5-model-migration.seen';
    const legacyKey = 'langbai.notice.v5-model-migration.v2';
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(key) == true ||
          prefs.getBool(legacyKey) == true ||
          !mounted) {
        if (prefs.getBool(legacyKey) == true) await prefs.setBool(key, true);
        return;
      }
      // Persist before opening the dialog so force-closing the app while the
      // reminder is visible still counts as the one allowed presentation.
      await prefs.setBool(key, true);
      if (!mounted) return;
      final language = context.read<AppState>().settings.language;
      final copy = _v5MigrationCopy[language] ?? _v5MigrationCopy['zh-CN']!;
      final openGenerate = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          icon: const Icon(Icons.auto_awesome),
          title: Text(copy.title),
          content: Text(copy.body),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(dialogContext, false),
                child: Text(copy.keep)),
            FilledButton(
                onPressed: () => Navigator.pop(dialogContext, true),
                child: Text(copy.go)),
          ],
        ),
      );
      if (openGenerate == true && mounted) setState(() => _index = 0);
    } catch (_) {
      // A preference backend may be unavailable in isolated widget tests.
    }
  }
}

typedef _V5MigrationCopy = ({
  String title,
  String body,
  String keep,
  String go
});

typedef _BootReadFailureCopy = ({
  String title,
  String body,
  String retry,
  String settings,
  String details,
  String detailsTitle,
  String close,
});

const Map<String, _BootReadFailureCopy> _bootReadFailureCopy = {
  'zh-CN': (
    title: '启动读取本机数据失败（原数据未删除）',
    body: '请勿卸载或清除应用数据。已暂停自动写入以保护原资料，请点击重新读取或前往设置备份。',
    retry: '重新读取',
    settings: '设置 / 备份',
    details: '详情',
    detailsTitle: '本机存储诊断信息',
    close: '关闭',
  ),
  'zh-TW': (
    title: '啟動讀取本機資料失敗（原始資料未刪除）',
    body: '請勿解除安裝或清除應用程式資料。已暫停自動寫入以保護原資料，請點擊重新讀取或前往設定備份。',
    retry: '重新讀取',
    settings: '設定 / 備份',
    details: '詳情',
    detailsTitle: '本機儲存診斷資訊',
    close: '關閉',
  ),
  'en-US': (
    title: 'Failed to load local data (your data was not deleted)',
    body: 'Do not uninstall or clear app data. Writes are paused to protect your data. Retry loading or open Settings to back up.',
    retry: 'Retry',
    settings: 'Settings / Backup',
    details: 'Details',
    detailsTitle: 'Local storage diagnostics',
    close: 'Close',
  ),
  'ja-JP': (
    title: '起動時の端末データ読込に失敗しました（元データは未削除）',
    body: 'アンインストールやデータ消去を行わないでください。保護のため自動保存を停止中です。再読込または設定からバックアップをお試しください。',
    retry: '再読込',
    settings: '設定 / バックアップ',
    details: '詳細',
    detailsTitle: '端末ストレージ診断情報',
    close: '閉じる',
  ),
  'ko-KR': (
    title: '시작 시 로컬 데이터를 읽지 못했습니다(원본 데이터 유지됨)',
    body: '앱을 삭제하거나 데이터를 초기화하지 마세요. 보호를 위해 자동 저장이 중지되었습니다. 다시 읽거나 설정에서 백업하세요.',
    retry: '다시 읽기',
    settings: '설정 / 백업',
    details: '상세',
    detailsTitle: '로컬 저장소 진단 정보',
    close: '닫기',
  ),
};

class BootReadFailureBanner extends StatelessWidget {
  final String language;
  final String errorSummary;
  final Future<void> Function() onRetry;
  final VoidCallback onOpenSettings;
  final Future<Map<String, dynamic>?> Function()? loadDiagnostics;

  const BootReadFailureBanner({
    super.key,
    required this.language,
    required this.errorSummary,
    required this.onRetry,
    required this.onOpenSettings,
    this.loadDiagnostics,
  });

  Future<void> _showDetails(
      BuildContext context, _BootReadFailureCopy copy) async {
    final diag = loadDiagnostics == null ? null : await loadDiagnostics!();
    if (!context.mounted) return;
    final lines = <String>[
      if (errorSummary.isNotEmpty) 'Error: $errorSummary',
      if (diag != null) ...[
        'prefsXmlBytes: ${diag['prefsXmlBytes'] ?? 0}',
        'prefsBakBytes: ${diag['prefsBakBytes'] ?? 0}',
        'privateKvCount: ${diag['privateKvCount'] ?? 0}',
        if ('${diag['offloadError'] ?? ''}'.isNotEmpty)
          'offloadError: ${diag['offloadError']}',
        if ('${diag['lastCrash'] ?? ''}'.isNotEmpty)
          'lastCrash:\n${diag['lastCrash']}',
      ],
    ];
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(copy.detailsTitle),
        content: SingleChildScrollView(
          child: SelectableText(
            lines.isEmpty ? copy.body : lines.join('\n'),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(copy.close),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final locale = normalizeAppLocaleCode(language);
    final copy =
        _bootReadFailureCopy[locale] ?? _bootReadFailureCopy['zh-CN']!;
    final scheme = Theme.of(context).colorScheme;
    return Material(
      key: const ValueKey('boot-read-failure-banner'),
      color: scheme.errorContainer,
      elevation: 2,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.warning_amber_rounded,
                      color: scheme.onErrorContainer, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          copy.title,
                          style: Theme.of(context)
                              .textTheme
                              .titleSmall
                              ?.copyWith(
                                color: scheme.onErrorContainer,
                                fontWeight: FontWeight.w700,
                              ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          copy.body,
                          style: Theme.of(context)
                              .textTheme
                              .bodySmall
                              ?.copyWith(color: scheme.onErrorContainer),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 4,
                children: [
                  FilledButton.tonal(
                    key: const ValueKey('boot-read-failed-retry'),
                    onPressed: onRetry,
                    child: Text(copy.retry),
                  ),
                  OutlinedButton(
                    key: const ValueKey('boot-read-failed-settings'),
                    onPressed: onOpenSettings,
                    child: Text(copy.settings),
                  ),
                  TextButton(
                    key: const ValueKey('boot-read-failed-details'),
                    onPressed: () => _showDetails(context, copy),
                    child: Text(copy.details),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

const Map<String, _V5MigrationCopy> _v5MigrationCopy = {
  'zh-CN': (
    title: 'NovelAI V5 Full 已上线',
    body:
        '为避免改变旧项目的复现结果，升级软件不会强制覆盖已经保存的模型。旧用户如仍显示 V4 / V4.5，请在生成页的模型列表中手动选择 NAI Diffusion V5 Full；新建默认配置已经使用 V5 Full。\n\nV5 的训练分布不同，V4 / V4.5 时期的画师标签或画师串可能弱化、失效或呈现不同效果。需要复现旧结果时请保留旧模型，并在切换后重新测试画师串。',
    keep: '保持当前模型',
    go: '前往模型选择'
  ),
  'zh-TW': (
    title: 'NovelAI V5 Full 已上線',
    body:
        '為避免改變舊專案的重現結果，升級軟體不會強制覆蓋已儲存的模型。舊使用者若仍顯示 V4 / V4.5，請在生成頁手動選擇 NAI Diffusion V5 Full；新建預設已使用 V5 Full。\n\nV5 的訓練分佈不同，V4 / V4.5 時期的畫師標籤或畫師串可能減弱、失效或呈現不同效果。需要重現舊結果時請保留舊模型，並在切換後重新測試畫師串。',
    keep: '保留目前模型',
    go: '前往模型選擇'
  ),
  'en-US': (
    title: 'NovelAI V5 Full is available',
    body:
        'Upgrades preserve the model saved in existing projects so their results remain reproducible. If an older installation still shows V4 or V4.5, choose NAI Diffusion V5 Full manually on Generate. New defaults already use V5 Full.\n\nV5 has a different training distribution. Artist tags or artist strings tuned for V4/V4.5 may become weaker, stop working, or look different. Keep the legacy model for reproducibility and retest strings after switching.',
    keep: 'Keep current model',
    go: 'Open model selector'
  ),
  'ja-JP': (
    title: 'NovelAI V5 Full が利用できます',
    body:
        '既存プロジェクトの再現性を守るため、更新時に保存済みモデルを強制変更しません。V4 / V4.5 のままの場合は、生成画面から NAI Diffusion V5 Full を手動で選択してください。新規既定値は V5 Full です。\n\nV5 は旧モデルと学習分布が異なるため、V4 / V4.5 向けの画家タグや画家列が弱くなる、効かなくなる、または違う結果になる場合があります。再現には旧モデルを残し、切替後に再検証してください。',
    keep: '現在のモデルを維持',
    go: 'モデル選択へ'
  ),
  'ko-KR': (
    title: 'NovelAI V5 Full을 사용할 수 있습니다',
    body:
        '기존 프로젝트의 재현 결과를 보호하기 위해 업데이트가 저장된 모델을 강제로 변경하지 않습니다. V4 / V4.5가 계속 표시되면 생성 화면에서 NAI Diffusion V5 Full을 직접 선택하세요. 새 기본값은 V5 Full입니다.\n\nV5는 이전 모델과 학습 분포가 달라 V4/V4.5용 작가 태그나 작가 문자열이 약해지거나 작동하지 않거나 다른 결과를 낼 수 있습니다. 재현이 필요하면 이전 모델을 유지하고 전환 후 다시 테스트하세요.',
    keep: '현재 모델 유지',
    go: '모델 선택으로 이동'
  ),
};
