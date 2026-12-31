import '../ui/tag_pack_selector.dart';
import '../ui/custom_size_presets.dart';
import '../ui/compact_workbench.dart';
import '../ui/insufficient_balance_ui.dart';
import '../ui/managed_dialog.dart';
import '../images/image_file_access.dart';
import '../images/coordinated_file_image.dart';
import '../images/memory_image_cache.dart';
import '../ui/global_typography.dart';
import '../ui/negative_prompt_library.dart';
import '../prompts/negative_prompt_library.dart';
import 'translation_preview_dialog.dart';
import '../prompts/translation.dart';
import 'capsule_picker_sheet.dart';
import 'mobile_bulk_controls.dart';
import 'prompt/prompt_chip_tokenizer.dart';
import 'prompt/field_weights.dart';
import 'style_library_screen.dart';
import 'compatible_images.dart';
import '../models/style_library.dart';
import '../i18n/style_library_text.dart';
import '../services/style_prompt_segments.dart';
import '../ui/style_prompt_composer.dart';
import 'dart:convert';
import '../services/vibe_file.dart';
import '../ui/studio_dropdown.dart';
import '../ui/character_editing.dart';
import '../ui/character_name_control.dart';
import 'dart:async';
import 'character_preset_bar.dart';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:file_picker/file_picker.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../services/platform_share.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../billing/anlas.dart';
import '../i18n/anlas_billing_text.dart';
import '../i18n/runtime_text.dart';
import '../ui/effort_control.dart';
import '../i18n/app_locales.dart';
import '../models/nai_models.dart';
import '../prompts/capsule_data.dart';
import '../prompts/prompt_tools.dart';
import '../references/reference_catalog.dart';
import '../references/reference_presets.dart';
import '../services/nai_api.dart';
import '../state/app_state.dart';
import '../ui/quality_preset_control.dart';
import '../ui/automatic_comparison_control.dart';
import '../ui/studio_shell.dart';
import '../ui/studio_theme.dart';
import '../ui/android/android_gate.dart';
import '../ui/android/android_tokens.dart';
import 'prompt/android_prompt_editor_page.dart';
import 'prompt/android_prompt_text.dart';
import '../ui/zoomable_image.dart';
import '../widgets/generation_image_transfers.dart';
import '../widgets/image_import_sheet.dart';
import 'reference_catalog_panel.dart';
import 'positive_prompt_preset_sheet.dart';
import 'prompt_assistant_dialog.dart';

bool _isRoomyPhoneLandscape(BuildContext context) {
  final size = MediaQuery.sizeOf(context);
  return StudioBreakpoints.classify(size) == StudioWindowClass.phone &&
      size.width > size.height &&
      size.width >= 700;
}

({String title, String subtitle, String progress}) _streamPreviewText(
    Object? language) {
  switch (normalizeAppLocaleCode(language)) {
    case 'zh-TW':
      return (
        title: '生成時串流預覽',
        subtitle: '預設開啟；生成過程會逐步顯示中間圖。',
        progress: '正在生成'
      );
    case 'en-US':
      return (
        title: 'Streaming generation preview',
        subtitle: 'On by default; shows intermediate images while generating.',
        progress: 'Generating'
      );
    case 'ja-JP':
      return (
        title: '生成中のストリーミングプレビュー',
        subtitle: '初期状態で有効。生成途中の画像を順次表示します。',
        progress: '生成中'
      );
    case 'ko-KR':
      return (
        title: '생성 스트리밍 미리보기',
        subtitle: '기본으로 켜져 있으며 생성 중간 이미지를 순서대로 표시합니다.',
        progress: '생성 중'
      );
    default:
      return (
        title: '生成时流式预览',
        subtitle: '默认开启；生成过程中逐步显示中间图。',
        progress: '正在生成'
      );
  }
}

Map<String, String> _opusUsageText(String language) {
  switch (language) {
    case 'zh-TW':
      return {
        'title': 'Opus 生成使用限制',
        'body':
            'Opus 包含一般解析度、最多 28 步的免費 NovelAI Diffusion V5 生成。額度會自動補充；用完後仍可消耗 Anlas。',
        'remaining': '剩餘',
        'remainingLabel': '剩餘免費額度',
        'estimatedLabel': '預計可生成',
        'images': '張圖片',
        'refill': '目前每天恢復',
        'unavailable': '官網暫未返回 V5 Opus 額度資料。',
        'empty': '免費額度已用完，V5 生成將消耗 Anlas。',
        'synced': '已從 NovelAI 官方介面即時同步',
        'stale': '官網同步失敗，目前顯示上次成功資料',
        'refresh': '重新整理',
        'close': '關閉'
      };
    case 'en-US':
      return {
        'title': 'Opus Generation Usage Limit',
        'body':
            'Opus includes free NovelAI Diffusion V5 generations at normal resolutions and up to 28 steps. The allowance refills automatically; after it is depleted, V5 can still spend Anlas.',
        'remaining': 'remaining',
        'remainingLabel': 'Remaining allowance',
        'estimatedLabel': 'Estimated images',
        'images': 'images',
        'refill': 'Currently refills per day',
        'unavailable': 'NovelAI did not return V5 Opus allowance data yet.',
        'empty': 'The free allowance is depleted; V5 will spend Anlas.',
        'synced': 'Live data synced from the official NovelAI endpoint',
        'stale': 'Official sync failed; showing the last successful reading',
        'refresh': 'Refresh',
        'close': 'Close'
      };
    case 'ja-JP':
      return {
        'title': 'Opus 生成使用上限',
        'body':
            'Opus では通常解像度・最大 28 ステップの NovelAI Diffusion V5 生成を無料枠で利用できます。枠は自動回復し、使い切った後も Anlas を消費できます。',
        'remaining': '残り',
        'remainingLabel': '残り無料枠',
        'estimatedLabel': '生成可能目安',
        'images': '枚',
        'refill': '1 日の回復',
        'unavailable': 'NovelAI から V5 Opus 枠の情報が返されていません。',
        'empty': '無料枠を使い切りました。V5 は Anlas を消費します。',
        'synced': 'NovelAI 公式エンドポイントからリアルタイム同期済み',
        'stale': '公式同期に失敗したため、前回成功時の値を表示中',
        'refresh': '更新',
        'close': '閉じる'
      };
    case 'ko-KR':
      return {
        'title': 'Opus 생성 사용 한도',
        'body':
            'Opus에는 일반 해상도와 최대 28스텝의 무료 NovelAI Diffusion V5 생성이 포함됩니다. 한도는 자동 회복되며, 소진 후에도 Anlas를 사용할 수 있습니다.',
        'remaining': '남음',
        'remainingLabel': '남은 무료 한도',
        'estimatedLabel': '예상 생성량',
        'images': '장',
        'refill': '하루 회복',
        'unavailable': 'NovelAI에서 V5 Opus 한도 데이터를 반환하지 않았습니다.',
        'empty': '무료 한도를 모두 사용했습니다. V5는 Anlas를 소모합니다.',
        'synced': 'NovelAI 공식 엔드포인트에서 실시간 동기화됨',
        'stale': '공식 동기화에 실패하여 마지막 성공 데이터를 표시 중',
        'refresh': '새로고침',
        'close': '닫기'
      };
    default:
      return {
        'title': 'Opus 生成使用限制',
        'body':
            'Opus 包含普通分辨率、最多 28 步的免费 NovelAI Diffusion V5 生成。额度会自动补充；用完后仍可消耗 Anlas。',
        'remaining': '剩余',
        'remainingLabel': '剩余免费额度',
        'estimatedLabel': '预计可生成',
        'images': '张图片',
        'refill': '目前每天恢复',
        'unavailable': '官网暂未返回 V5 Opus 额度数据。',
        'empty': '免费额度已用完，V5 生成将消耗 Anlas。',
        'synced': '已从 NovelAI 官方接口实时同步',
        'stale': '官网同步失败，当前显示上次成功数据',
        'refresh': '刷新',
        'close': '关闭'
      };
  }
}

Future<void> _showOpusUsageDialog(BuildContext context) async {
  await showDialog<void>(
    context: context,
    builder: (dialogContext) => Consumer<AppState>(
      builder: (context, state, _) {
        final text = _opusUsageText(state.settings.language);
        final usage = state.account.opusUsage;
        final percent = usage == null
            ? 0.0
            : (usage.isNegative ? 0.0 : usage.percent.clamp(0, 100).toDouble());
        final images = estimateOpusImages(state.params, percent);
        final refill = usage != null && usage.timeUntilNextPercent > 0
            ? (86400 / usage.timeUntilNextPercent * 10).round() / 10
            : 0.0;
        final refillImages = estimateOpusImages(state.params, refill);
        final officialSyncOk =
            !state.account.stale && state.account.opusUsageUpdatedAt != null;
        final scheme = Theme.of(context).colorScheme;
        final textTheme = Theme.of(context).textTheme;
        Widget metricBox(String label, String value) => Expanded(
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: StudioSpacing.md,
                  vertical: StudioSpacing.md,
                ),
                decoration: BoxDecoration(
                  color: scheme.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(StudioRadii.control),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      style: textTheme.labelSmall
                          ?.copyWith(color: scheme.onSurfaceVariant),
                    ),
                    const SizedBox(height: StudioSpacing.xs),
                    Text(
                      value,
                      style: textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                        fontFeatures: StudioTheme.tabularFigures,
                      ),
                    ),
                  ],
                ),
              ),
            );
        return AlertDialog(
          title: Text(text['title']!),
          content: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 430),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(text['body']!),
                const SizedBox(height: StudioSpacing.lg),
                if (usage != null) ...[
                  Row(
                    children: [
                      metricBox(
                        text['remainingLabel']!,
                        '${percent.toStringAsFixed(percent % 1 == 0 ? 0 : 1)}%',
                      ),
                      const SizedBox(width: StudioSpacing.md),
                      metricBox(
                        text['estimatedLabel']!,
                        '~$images ${text['images']}',
                      ),
                    ],
                  ),
                  const SizedBox(height: StudioSpacing.md),
                  Semantics(
                    label: '${text['remaining']} $percent%',
                    value: '$percent%',
                    child: LinearProgressIndicator(
                      value: percent / 100,
                      minHeight: 8,
                      borderRadius: BorderRadius.circular(StudioRadii.pill),
                    ),
                  ),
                  if (refill > 0) ...[
                    const SizedBox(height: StudioSpacing.md),
                    Text(
                      '${text['refill']} ${refill.toStringAsFixed(refill % 1 == 0 ? 0 : 1)}% (~$refillImages ${text['images']})',
                      style: textTheme.bodySmall?.copyWith(
                        color: scheme.onSurfaceVariant,
                        fontFeatures: StudioTheme.tabularFigures,
                      ),
                    ),
                  ],
                  const SizedBox(height: StudioSpacing.sm),
                  Row(
                    children: [
                      Icon(
                        !officialSyncOk
                            ? Icons.sync_problem_outlined
                            : Icons.cloud_done_outlined,
                        size: 16,
                        color: !officialSyncOk
                            ? scheme.error
                            : scheme.primary,
                      ),
                      const SizedBox(width: StudioSpacing.sm),
                      Expanded(
                        child: Text(
                          !officialSyncOk ? text['stale']! : text['synced']!,
                          style: textTheme.bodySmall,
                        ),
                      ),
                    ],
                  ),
                  if (usage.isNegative) ...[
                    const SizedBox(height: StudioSpacing.sm),
                    Text(text['empty']!,
                        style: TextStyle(color: scheme.error)),
                  ],
                ] else
                  Text(text['unavailable']!),
              ],
            ),
          ),
          actions: [
            TextButton(
                onPressed: state.refreshAnlas, child: Text(text['refresh']!)),
            FilledButton(
                onPressed: () => Navigator.pop(dialogContext),
                child: Text(text['close']!)),
          ],
        );
      },
    ),
  );
}

double _singleLineGenerateToolbarHeight(
  BuildContext context,
  String title,
  String accountLabel,
) {
  final theme = Theme.of(context);
  final scaler = MediaQuery.textScalerOf(context);
  double lineHeight(String text, TextStyle style) {
    final painter = TextPainter(
      text: TextSpan(text: text, style: style),
      textDirection: Directionality.of(context),
      textScaler: scaler,
      locale: Localizations.maybeLocaleOf(context),
      maxLines: 1,
    )..layout();
    final height = painter.height;
    painter.dispose();
    return height;
  }

  final titleStyle = theme.appBarTheme.titleTextStyle ??
      theme.textTheme.titleLarge ??
      const TextStyle(fontSize: 22);
  final accountStyle = theme.textButtonTheme.style?.textStyle?.resolve({}) ??
      theme.textTheme.labelLarge ??
      const TextStyle(fontSize: 14);
  // This title is single-line: do not inherit the global two-line allowance.
  // Keep enlarged text and at least a 48dp interactive toolbar.
  return max(
    kMinInteractiveDimension,
    (max(lineHeight(title, titleStyle),
                lineHeight(accountLabel, accountStyle)) +
            12)
        .ceilToDouble(),
  );
}

class GenerateScreen extends StatelessWidget {
  const GenerateScreen({super.key});

  Future<void> _pickImage(BuildContext context) async {
    final picked = await ImagePicker().pickImage(source: ImageSource.gallery);
    if (picked != null && context.mounted) {
      await chooseImageImport(context, picked.path);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final p = state.params;
    final text = generateScreenTextFor(state.settings.language);
    final size = MediaQuery.sizeOf(context);
    final windowClass = StudioBreakpoints.classify(size);
    final landscapePhone = _isRoomyPhoneLandscape(context);
    final wide = windowClass != StudioWindowClass.phone || landscapePhone;
    final isRelayAccount = state.naiAccounts.active?.profile.relay == true;
    final showV5Allowance =
        ((!isRelayAccount && state.account.tierLevel == 3) ||
                state.account.opusUsage != null) &&
            p.model.startsWith('nai-diffusion-5-');
    final title = state.workbenchImage == null
        ? text.titleTextToImage
        : text.titleImageLoaded;
    final accountLabel = state.account.hasToken
                    ? '${state.account.tierName ?? "API"} · ${state.account.anlasBalance ?? "—"}${!showV5Allowance || state.account.opusUsage == null ? "" : " · V5 ${state.account.opusUsage!.isNegative ? 0 : state.account.opusUsage!.percent.clamp(0, 100).round()}%"}'
                    : text.notConfigured;

    final preview = isAndroidRedesign(context)
        ? GenerationImageTransfers(builder: (context, onPaste) =>
            _PreviewCard(onPick: () => _pickImage(context), onPaste: onPaste))
        : GenerationImageTransfers(
            child: _PreviewCard(onPick: () => _pickImage(context)));
    if(state.settings.imageProvider=='openai-images' && state.workbenchImage==null) return Scaffold(body:CompatibleGenerateScreen(preview:preview));
    if (isAndroidRedesign(context)) {
      return _AndroidGenerateLayout(preview: preview,
        onPick: () => _pickImage(context),
        onAccount: showV5Allowance ? () => _showOpusUsageDialog(context) : state.refreshAnlas,
        accountLabel: accountLabel);
    }
    scheduleInsufficientBalanceDialogIfNeeded(context, state);
    final hasBalanceBanner = state.insufficientBalanceAlert != null ||
        state.createPageLowBalanceWarning != null;
    final topNotices = <Widget>[
      if (hasBalanceBanner) ...[
        CreateInsufficientBalanceBanner(state: state),
        const SizedBox(height: 12),
      ],
      if (showV5Allowance) ...[
        MobileV5AllowanceBar(
          state: state,
          onTap: () => _showOpusUsageDialog(context),
        ),
        const SizedBox(height: 12),
      ],
    ];
    final controls = <Widget>[
      if (wide) ...topNotices,
      _TagSearchBox(
        onInsert: (tag, negative) => state.setParam((params) {
          if (negative) {
            params.negativePrompt = _appendTag(params.negativePrompt, tag);
          } else {
            params.positivePrompt = _appendTag(params.positivePrompt, tag);
          }
        }),
      ),
      const SizedBox(height: 12),
      if (state.settings.promptShortcuts.isNotEmpty) ...[
        _PromptShortcutBar(),
        const SizedBox(height: 12),
      ],
      PromptEditor(
        label: text.stylePrompt,
        value: p.stylePrompt,
        lockKind: 'style',
        onTyping: (value) =>
            state.setTypingParam((params) => params.stylePrompt = value),
        flushTyping: state.flushPromptTyping,
        onChanged: (value) =>
            state.setParam((params) => params.stylePrompt = value),
      ),
      const SizedBox(height: 8),
      const _StylePresetControls(),
      const SizedBox(height: 12),
      PromptEditor(
        label: text.positivePrompt,
        value: p.positivePrompt,
        maxLines: 5,
        showRelatedTags: true,
        showTextTools: true,
        onTyping: (value) =>
            state.setTypingParam((params) => params.positivePrompt = value),
        flushTyping: state.flushPromptTyping,
        onChanged: (value) =>
            state.setParam((params) => params.positivePrompt = value),
      ),
      const SizedBox(height: 6),
      Align(
        alignment: Alignment.centerRight,
        child: PositivePromptPresetButton(
          currentPrompt: p.positivePrompt,
          compact: true,
          onApply: (value) =>
              state.setParam((params) => params.positivePrompt = value),
        ),
      ),
      const SizedBox(height: 12),
      if (!p.isMediumEffort) PromptEditor(
        label: text.negativePrompt,
        value: p.negativePrompt,
        maxLines: 3,
        lockKind: 'negative',
        onTyping: (value) =>
            state.setTypingParam((params) => params.negativePrompt = value),
        flushTyping: state.flushPromptTyping,
        onChanged: (value) =>
            state.setParam((params) => params.negativePrompt = value),
      ),
      const SizedBox(height: 16),
      _ParamControls(),
      const SizedBox(height: 16),
      const _CharacterPrompts(),
      const SizedBox(height: 16),
      _ReferenceControls(),
      if (state.workbenchImage != null) ...[
        const SizedBox(height: 16),
        _I2IControls(onReplaceImage: () => _pickImage(context)),
      ],
      const SizedBox(height: 16),
      const AutomaticComparisonControl(surface:'generate:t2i'),
      _OutputControls(),
    ];
    if(landscapePhone && state.stationBilling){
      controls.insert(0,_AnlasQuoteBar(state:state));
      if(state.stationWait!=null) controls.insert(0,_StationWaitNotice(state:state));
    }
    final runButton = _PrimaryRunButton(state: state);
    final previewPadding = landscapePhone
        ? const EdgeInsets.fromLTRB(10, 8, 6, 8)
        : const EdgeInsets.fromLTRB(16, 12, 8, 120);
    final controlsPadding = landscapePhone
        ? const EdgeInsets.fromLTRB(6, 8, 10, 8)
        : const EdgeInsets.fromLTRB(8, 12, 16, 120);
    final runButtonWidth = size.width < 760 ? 136.0 : 150.0;

    return Scaffold(
      appBar: workbenchAppBar(context, AppBar(
        toolbarHeight: windowClass == StudioWindowClass.phone
            ? _singleLineGenerateToolbarHeight(context, title, accountLabel)
            : null,
        title: studioAppBarTitle(context, Text(
          title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        )),
        actions: [
          ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: landscapePhone ? 166 : double.infinity,
            ),
            child: TextButton.icon(
              onPressed: showV5Allowance
                  ? () => _showOpusUsageDialog(context)
                  : state.refreshAnlas,
              style: landscapePhone
                  ? TextButton.styleFrom(
                      visualDensity: VisualDensity.standard,
                      minimumSize: const Size(48, 48),
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                    )
                  : null,
              icon: Icon(state.account.stale
                  ? Icons.sync_problem_outlined
                  : Icons.refresh),
              label: Text(
                accountLabel,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ),
          if (landscapePhone && !state.generationQueueRunning)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 10),
              child:
                  SizedBox(width: runButtonWidth, height: 38, child: runButton),
            ),
          if (landscapePhone && state.generationQueueRunning)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 4),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    tooltip: state.queuePaused ? text.resume : text.pause,
                    onPressed: state.toggleQueuePause,
                    icon: Icon(
                        state.queuePaused ? Icons.play_arrow : Icons.pause),
                  ),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    tooltip: text.cancelAndClear,
                    onPressed: state.cancelGeneration,
                    icon: const Icon(Icons.stop),
                  ),
                ],
              ),
            ),
        ],
      )),
      // Tablet/desktop-ish width and roomy phone landscape: preview pinned on
      // the left, controls scroll on the right. Keep the outer shell classified
      // as phone so landscape phones still use compact bottom navigation rather
      // than the tablet rail.
      body: wide
          ? Row(
              key: const ValueKey('generate-split-layout'),
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(
                  flex: 5,
                  child: SingleChildScrollView(
                    keyboardDismissBehavior:
                        ScrollViewKeyboardDismissBehavior.onDrag,
                    padding: previewPadding,
                    child: preview,
                  ),
                ),
                const VerticalDivider(width: 1),
                Expanded(
                  flex: 6,
                  child: ListView(
                    keyboardDismissBehavior:
                        ScrollViewKeyboardDismissBehavior.onDrag,
                    padding: controlsPadding,
                    children: controls,
                  ),
                ),
              ],
            )
          : ListView(
              key: const ValueKey('generate-single-layout'),
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              // Keep the final controls clear of the persistent run bar even
              // when optional parameter cards make the page taller.
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 168),
              children: [...topNotices, preview, const SizedBox(height: 12), ...controls],
            ),
      bottomNavigationBar: landscapePhone ? null : const _RunBar(),
    );
  }

  static String _appendTag(String prompt, String tag) {
    final t = tag.trim();
    if (t.isEmpty) return prompt;
    final end = prompt.trimRight();
    if (end.isEmpty) return '$t, ';
    final separator = !end.endsWith(',') ? ', ' : end == prompt ? ' ' : '';
    return '$prompt$separator$t, ';
  }
}

// Push the route immediately; closing during asset load cannot reopen it.
class _CapsuleLoader extends StatefulWidget {
  final void Function(String, bool) onPick;
  final Iterable<String>? fieldTags;
  const _CapsuleLoader({required this.onPick, this.fieldTags});
  @override
  State<_CapsuleLoader> createState() => _CapsuleLoaderState();
}

class _CapsuleLoaderState extends State<_CapsuleLoader> {
  late Future<List<CapsuleCategory>> taxonomy = loadCapsuleTaxonomy();
  @override
  Widget build(BuildContext context) => FutureBuilder<List<CapsuleCategory>>(
    future: taxonomy,
    builder: (context, result) {
      if (result.connectionState != ConnectionState.done) {
        return const SafeArea(child: Padding(padding: EdgeInsets.all(24), child: LinearProgressIndicator()));
      }
      if ((result.data ?? []).isEmpty) {
        final text = generateScreenTextFor(context.read<AppState>().settings.language);
        return SafeArea(child: TextButton.icon(
          icon: const Icon(Icons.refresh), label: Text(text.capsuleLoadFailed),
          onPressed: () => setState(() => taxonomy = loadCapsuleTaxonomy())));
      }
      return CapsulePickerSheet(categories: result.requireData, fieldTags: widget.fieldTags, onPick: widget.onPick);
    });
}

class _AndroidGenerateLayout extends StatefulWidget {
  final Widget preview;
  final VoidCallback onPick;
  final VoidCallback onAccount;
  final String accountLabel;
  const _AndroidGenerateLayout({required this.preview, required this.onPick,
    required this.onAccount, required this.accountLabel});

  @override
  State<_AndroidGenerateLayout> createState() => _AndroidGenerateLayoutState();
}

class _AndroidGenerateLayoutState extends State<_AndroidGenerateLayout> {
  int _lastNoticeSequence = 0;

  @override
  void initState() {
    super.initState();
    _lastNoticeSequence = context.read<AppState>().generationNoticeSequence;
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    scheduleInsufficientBalanceDialogIfNeeded(context, state);
    final notice = state.generationNotice;
    if (state.generationNoticeSequence != _lastNoticeSequence) {
      _lastNoticeSequence = state.generationNoticeSequence;
      final handledByBalanceDialog = state.insufficientBalanceAlert != null &&
          notice == state.insufficientBalanceAlert!.message;
      if (notice != null && notice.isNotEmpty && !handledByBalanceDialog) {
        final compact = CompactWorkbenchScope.maybeOf(context) != null ||
            MediaQuery.sizeOf(context).height < 500;
        if (compact) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (!mounted) return;
            final messenger = ScaffoldMessenger.maybeOf(context);
            if (messenger == null) return;
            messenger
              ..clearSnackBars()
              ..showSnackBar(SnackBar(
                content: Text(notice),
                duration: const Duration(seconds: 6),
              ));
          });
        }
      }
    }
    final p = state.params;
    final isRelayAccount = state.naiAccounts.active?.profile.relay == true;
    final showV5Allowance =
        ((!isRelayAccount && state.account.tierLevel == 3) ||
                state.account.opusUsage != null) &&
            p.model.startsWith('nai-diffusion-5-');
    final hasBalanceBanner = state.insufficientBalanceAlert != null ||
        state.createPageLowBalanceWarning != null;
    final language = state.settings.language;
    String t(String key) => androidPromptText(language, key);
    final text = generateScreenTextFor(language);
    final colors = LangbaiAndroidTokens.of(context);
    final scheme = Theme.of(context).colorScheme;
    final size = MediaQuery.sizeOf(context);
    final split = StudioBreakpoints.classify(size) != StudioWindowClass.phone ||
      (size.width >= 720 && size.width > size.height);
    final hasPreview = state.current != null || state.workbenchImage != null ||
      state.generationPreview != null || state.busy;
    final errorBanner = notice == null || notice.isEmpty
        ? null
        : Material(
            key: const ValueKey('android-generation-error-banner'),
            color: scheme.errorContainer,
            borderRadius: BorderRadius.circular(12),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Icon(
                      Icons.error_outline,
                      size: 18,
                      color: scheme.onErrorContainer,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      notice,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: scheme.onErrorContainer,
                          ),
                    ),
                  ),
                  IconButton(
                    key: const ValueKey('android-generation-error-dismiss'),
                    tooltip: t('close'),
                    visualDensity: VisualDensity.compact,
                    onPressed: state.clearGenerationNotice,
                    icon: Icon(
                      Icons.close,
                      size: 18,
                      color: scheme.onErrorContainer,
                    ),
                  ),
                ],
              ),
            ),
          );
    void insertWorkbenchTag(String tag, bool negative) => state.setParam((params) {
      if (negative) {
        params.negativePrompt = GenerateScreen._appendTag(params.negativePrompt, tag);
      } else {
        params.positivePrompt = GenerateScreen._appendTag(params.positivePrompt, tag);
      }
    });
    final promptCard = AndroidSectionCard(
      key: const ValueKey('android-create-prompt-card'),
      title: t('prompts'), icon: Icons.notes,
      trailing: IconButton(tooltip: t('search'), icon: Icon(Icons.search, semanticLabel: t('search')),
        onPressed: () => _androidCreateSheet(context, t('search'), _TagSearchBox(
          onInsert: insertWorkbenchTag))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Align(alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            key: const ValueKey('android-create-capsule'),
            icon: const Icon(Icons.auto_awesome_outlined),
            label: Text(text.inspirationCapsules),
            onPressed: () => showModalBottomSheet<void>(
              context: context, isScrollControlled: true, showDragHandle: true,
              builder: (_) => _CapsuleLoader(onPick: insertWorkbenchTag)),
          )),
        PromptEditor(label: text.stylePrompt, value: p.stylePrompt, lockKind: 'style',
          onTyping: (value) => state.setTypingParam((x) => x.stylePrompt = value),
          flushTyping: state.flushPromptTyping,
          onChanged: (value) => state.setParam((x) => x.stylePrompt = value)),
        const SizedBox(height: 10),
        PromptEditor(label: text.positivePrompt, value: p.positivePrompt,
          maxLines: 5, showRelatedTags: true, showTextTools: true,
          onTyping: (value) => state.setTypingParam((x) => x.positivePrompt = value),
          flushTyping: state.flushPromptTyping,
          onChanged: (value) => state.setParam((x) => x.positivePrompt = value)),
        if (!p.isMediumEffort) ...[
          const SizedBox(height: 10),
          PromptEditor(label: text.negativePrompt, value: p.negativePrompt,
            lockKind: 'negative', maxLines: 3,
            onTyping: (value) => state.setTypingParam((x) => x.negativePrompt = value),
            flushTyping: state.flushPromptTyping,
            onChanged: (value) => state.setParam((x) => x.negativePrompt = value)),
        ],
        const SizedBox(height: 8),
        Align(alignment: AlignmentDirectional.centerEnd,
          child: PositivePromptPresetButton(currentPrompt: p.positivePrompt, compact: true,
            onApply: (value) => state.setParam((x) => x.positivePrompt = value))),
        _AndroidCreateDisclosure(title: t('styleLibrary'), child: const _StylePresetControls()),
        if (state.settings.promptShortcuts.isNotEmpty)
          _AndroidCreateDisclosure(title: t('shortcuts'), child: _PromptShortcutBar()),
      ]),
    );
    final result = hasPreview ? widget.preview : GenerationImageTransfers(child: Card(
      key: const ValueKey('android-create-empty-result'),
      child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 72),
        child: ListTile(leading: const Icon(Icons.image_outlined),
          title: Text(t('emptyResult')), trailing: IconButton(tooltip: t('import'),
            onPressed: widget.onPick, icon: Icon(Icons.add_photo_alternate_outlined, semanticLabel: t('import')))))));
    final controls = <Widget>[
      promptCard,
      _AndroidCreateDisclosure(
        title: state.extras.charCaptions.isEmpty
            ? t('charactersTitle')
            : '${t('charactersTitle')} · ${state.extras.charCaptions.length}',
        icon: Icons.people_outline,
        initiallyExpanded: state.extras.charCaptions.isNotEmpty,
        child: const _CharacterPrompts(),
      ),
      _AndroidCreateDisclosure(title: t('references'), icon: Icons.auto_awesome_mosaic_outlined,
        child: _ReferenceControls()),
      _AndroidCreateDisclosure(
        key: ValueKey('android-image-input-${state.workbenchImage != null}'),
        title: t('imageInput'),
        icon: Icons.add_photo_alternate_outlined,
        initiallyExpanded: state.workbenchImage != null,
        child: state.workbenchImage == null
            ? OutlinedButton.icon(
                onPressed: widget.onPick,
                icon: const Icon(Icons.add_photo_alternate_outlined),
                label: Text(t('import')))
            : _I2IControls(onReplaceImage: widget.onPick),
      ),
      _AndroidCreateDisclosure(title: t('output'), icon: Icons.output_outlined,
        child: Column(children: [const AutomaticComparisonControl(surface: 'generate:t2i'), _OutputControls()])),
    ];
    Widget controlList({bool includePreview = false}) => ListView(
      key: ValueKey(includePreview ? 'android-create-single-layout' : 'android-create-control-list'),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: androidPagePadding(context, bottom: 20),
      children: [
        if (hasBalanceBanner) ...[
          CreateInsufficientBalanceBanner(state: state),
          const SizedBox(height: 12),
        ],
        if (errorBanner != null &&
            (state.insufficientBalanceAlert == null ||
                state.generationNotice != state.insufficientBalanceAlert!.message)) ...[
          errorBanner,
          const SizedBox(height: 12),
        ],
        if (showV5Allowance) ...[
          MobileV5AllowanceBar(
            state: state,
            onTap: () => _showOpusUsageDialog(context),
          ),
          const SizedBox(height: 12),
        ],
        if (includePreview) ...[result, const SizedBox(height: 12)],
        for (var i = 0; i < controls.length; i++) ...[
          controls[i], if (i != controls.length - 1) const SizedBox(height: 12),
        ]],
    );
    final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
    final dock = _AndroidCreateDock(onPick: widget.onPick);
    return Scaffold(
      key: const ValueKey('android-create-workspace'),
      backgroundColor: colors.canvas,
      appBar: workbenchAppBar(context, AppBar(title: studioAppBarTitle(context, Text(state.workbenchImage == null ? text.titleTextToImage : text.titleImageLoaded,
        maxLines: 1, overflow: TextOverflow.ellipsis)),
        actions: [IconButton(tooltip: widget.accountLabel, onPressed: widget.onAccount,
          icon: Icon(state.account.stale ? Icons.sync_problem_outlined : Icons.account_balance_wallet_outlined))])),
      body: split ? Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Expanded(flex: 5, child: SingleChildScrollView(padding: androidPagePadding(context), child: result)),
        Expanded(flex: 6, child: Column(children: [Expanded(child: controlList()), if (!keyboard) dock])),
      ]) : controlList(includePreview: true),
      bottomNavigationBar: !split && !keyboard ? dock : null,
    );
  }
}

class _AndroidCreateDisclosure extends StatelessWidget {
  final String title;
  final IconData? icon;
  final Widget child;
  final bool initiallyExpanded;
  const _AndroidCreateDisclosure({super.key, required this.title, required this.child,
    this.icon, this.initiallyExpanded = false});
  @override
  Widget build(BuildContext context) => Card(clipBehavior: Clip.antiAlias,
    child: ExpansionTile(title: Text(title, style: Theme.of(context).textTheme.titleMedium),
      leading: icon == null ? null : Icon(icon), initiallyExpanded: initiallyExpanded,
      shape: const Border(), collapsedShape: const Border(),
      childrenPadding: const EdgeInsets.fromLTRB(16, 4, 16, 16), children: [child]));
}

Future<void> _androidCreateSheet(BuildContext context, String title, Widget child) {
  FocusManager.instance.primaryFocus?.unfocus();
  return showModalBottomSheet<void>(context: context, isScrollControlled: true,
    useSafeArea: true, showDragHandle: true, builder: (sheetContext) => SizedBox(
      height: MediaQuery.sizeOf(sheetContext).height * .84,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(padding: const EdgeInsets.fromLTRB(16, 0, 8, 8), child: Row(children: [
          Expanded(child: Text(title, style: Theme.of(sheetContext).textTheme.titleLarge)),
          IconButton(tooltip: androidPromptText(sheetContext.read<AppState>().settings.language, 'close'),
            onPressed: () => Navigator.pop(sheetContext), icon: const Icon(Icons.close)),
        ])),
        Expanded(child: SingleChildScrollView(keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: EdgeInsets.fromLTRB(16, 0, 16, 24 + MediaQuery.viewInsetsOf(sheetContext).bottom),
          child: child)),
      ])));
}

class _AndroidCreateDock extends StatelessWidget {
  final VoidCallback onPick;
  const _AndroidCreateDock({required this.onPick});
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final p = state.params;
    final language = state.settings.language;
    String t(String key) => androidPromptText(language, key);
    final text = generateScreenTextFor(language);
    final colors = LangbaiAndroidTokens.of(context);
    final largeText = MediaQuery.textScalerOf(context).scale(14) >= 22.4;
    final amount = state.generationQuote?.referenceOnly == true ? '?' : state.generationQuote?.amount?.toString() ?? '?';
    final queueCount = state.generationQueue.length;
    final running = state.generationQueueRunning;
    final compact = CompactWorkbenchScope.maybeOf(context) != null || MediaQuery.sizeOf(context).height < 500;
    return Material(color: colors.dock, child: SafeArea(top: false,
      child: Container(key: const ValueKey('android-create-operation-dock'),
        decoration: BoxDecoration(border: Border(top: BorderSide(color: colors.outline))),
        padding: const EdgeInsets.fromLTRB(12, 6, 12, 8),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (state.mediumPreciseWarning case final warning?) Text(warning),
          if (state.stationWait!=null) _StationWaitNotice(state:state),
          if (!compact) SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
            TextButton.icon(onPressed: () => _androidCreateSheet(context, t('parameters'), _ParamControls()),
              icon: const Icon(Icons.tune, size: 18), label: Text(largeText ? t('parameters') : '${p.width} × ${p.height}')),
            if (!largeText) TextButton(onPressed: () => _androidCreateSheet(context, t('model'), _ParamControls()),
              child: Text('${p.steps} · ${t('advanced')}')),
            TextButton(onPressed: () => _androidCreateSheet(context, t('cost'), Consumer<AppState>(
              builder: (_, live, __) => _AnlasQuoteBar(state: live,expanded:true))),
              child: Text(state.stationBilling ? _stationHeadline(state) : '$amount Anlas')),
          ])),
          SizedBox(height: 56, child: Row(children: [
            IconButton(tooltip: t('import'), onPressed: state.busy ? null : onPick,
              icon: Icon(Icons.add_photo_alternate_outlined, semanticLabel: t('import'))),
            IconButton(tooltip: '${t('queue')} · $queueCount',
              onPressed: () => _androidCreateSheet(context, t('queue'),
                Consumer<AppState>(builder: (_, live, __) => Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (live.generationQueueRunning || live.queueProgress != null || live.generationQueue.isNotEmpty)
                      _GenerationQueuePanel(state: live)
                    else
                      Text('${t('queue')} · 0'),
                    if (live.displayStatus.trim().isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Text(
                        live.displayStatus,
                        key: const ValueKey('android-queue-sheet-status'),
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                      ),
                    ],
                  ],
                ))),
              icon: Badge(isLabelVisible: queueCount > 0, label: Text('$queueCount'),
                child: Icon(Icons.playlist_play, semanticLabel: t('queue')))),
            if (compact) IconButton(tooltip: t('parameters'),
              onPressed: () => _androidCreateSheet(context, t('parameters'), _ParamControls()),
              icon: Icon(Icons.tune, semanticLabel: t('parameters'))),
            if(compact && state.stationBilling) Flexible(child:TextButton(
              onPressed:()=>_androidCreateSheet(context,t('cost'),Consumer<AppState>(builder:(_,s,__)=>_AnlasQuoteBar(state:s,expanded:true))),
              child:Text(_stationHeadline(state,short:true),maxLines:2,overflow:TextOverflow.ellipsis))),
            if (compact && !state.stationBilling) IconButton(tooltip: t('cost'),
              onPressed: () => _androidCreateSheet(context, t('cost'), Consumer<AppState>(
                builder: (_, live, __) => _AnlasQuoteBar(state: live))),
              icon: Icon(Icons.toll_outlined, semanticLabel: t('cost'))),
            const SizedBox(width: 4),
            Expanded(child: running ? FilledButton.icon(
              onPressed: state.workbenchImage != null || state.queueAdding || state.stationWait!=null ? null : state.enqueueGeneration,
              icon: const Icon(Icons.add_to_photos_outlined),
              label: Text(text.addToQueue, maxLines: 1, overflow: TextOverflow.ellipsis)) : _PrimaryRunButton(state: state)),
            if (running) ...[
              IconButton(tooltip: state.queuePaused ? text.resume : text.pause,
                onPressed: state.toggleQueuePause, icon: Icon(state.queuePaused ? Icons.play_arrow : Icons.pause)),
              IconButton(tooltip: text.cancelAndClear, onPressed: state.cancelGeneration, icon: const Icon(Icons.stop)),
            ],
          ])),
          if (!compact) Text(state.displayStatus, maxLines: 2, overflow: TextOverflow.ellipsis,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.textSecondary)),
        ]))));
  }
}

class PromptEditor extends StatefulWidget {
  final String label;
  final String value;
  final int maxLines;
  final String? hintText;
  final bool showRelatedTags;
  final String? lockKind;
  final bool negativeLibrary;
  // Network-backed writing assistance is opt-in; local tag tools are field-scoped.
  final bool showTextTools;
  final ValueChanged<String> onChanged;

  final ValueChanged<String>? onTyping;
  final VoidCallback? flushTyping;

  const PromptEditor({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
    this.maxLines = 1,
    this.hintText,
    this.showRelatedTags = false,
    this.lockKind,
    this.negativeLibrary=false,
    this.showTextTools = false,
    this.onTyping,
    this.flushTyping,
  });

  @override
  State<PromptEditor> createState() => PromptEditorState();
}

class PromptEditorState extends State<PromptEditor> {
  late final TextEditingController controller;
  bool translating = false;
  String? translationBackup;
  Timer? suggestionTimer;
  int suggestionRequest = 0;
  List<TagSuggestion> suggestions = const [];
  final _androidRevision = ValueNotifier<int>(0);
  bool _fullscreenOpen = false;
  bool _editorOwnerAlive = true;
  String? _lastFullscreenWrite;
  PromptEditorRouteScope? _fullscreenRoutes;

  Widget _registerPromptTool(BuildContext context, Widget child,
      {PromptEditorRouteScope? routes}) =>
      (routes ?? _fullscreenRoutes)?.registerTool(context, child) ?? child;

  Future<T?> _waitPromptTool<T>(Future<T?> result,
      {PromptEditorRouteScope? routes}) =>
      (routes ?? _fullscreenRoutes)?.wait(result) ?? result;

  void _setEditorState(VoidCallback change) {
    setState(change);
    _androidRevision.value++;
  }

  Future<void> openFullscreen() async {
    if (!mounted || _fullscreenOpen) return;
    _fullscreenOpen = true;
    _lastFullscreenWrite = controller.text;
    final snapshot = controller.text;
    final language = context.read<AppState>().settings.language;
    final routes = _fullscreenRoutes = PromptEditorRouteScope();
    final flush = widget.flushTyping;
    final lifecycle = flush == null ? null : AppLifecycleListener(onInactive: flush);
    try {
      final route = MaterialPageRoute<void>(
        // The owner can disappear between push and this route's first build.
        // Never subscribe to its already-disposed shared controller in that gap.
        builder: (_) => !_editorOwnerAlive ? const SizedBox.shrink() : AndroidPromptEditorPage(
          controller: controller, label: widget.label,
          language: language,
          snapshot: snapshot, revision: _androidRevision, routeScope: routes,
          ownerAlive: () => _editorOwnerAlive,
          onChanged: (value) {
            if (!mounted) return;
            _lastFullscreenWrite = value;
            (widget.onTyping ?? widget.onChanged)(value);
            _scheduleSuggestions(value);
          },
          onRevert: (value) {
            if (!mounted || controller.text != _lastFullscreenWrite) return false;
            _apply(value);
            return true;
          },
          tools: _androidTools,
          capsule: PromptToolAction(
            label: generateScreenTextFor(language).inspirationCapsules,
            icon: Icons.auto_awesome_outlined,
            onPressed: () => _openFieldCapsule(routes),
          ),
          extraTools: () => widget.lockKind == 'negative' || widget.negativeLibrary
            ? NegativePromptLibraryButton(value: controller.text, routeWrapper: routes.registerTool,
                onApply: (prompt, mode) => _apply(applyNegativePreset(controller.text, prompt, mode)))
            : const SizedBox.shrink(),
          suggestions: () => Row(mainAxisSize: MainAxisSize.min, children: [
            if (context.read<AppState>().settings.autoComplete)
              for (final suggestion in suggestions) Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ActionChip(label: Text('${suggestion.tag} · ${(suggestion.localizedDescription ? suggestion.description : localizedTagLabel(
                  context.read<AppState>().settings.language, suggestion.tag,
                  sourceLabel: suggestion.description))}'),
                  onPressed: () => _applySuggestion(suggestion))),
          ]),
        ),
      );
      routes.registerEditor(route);
      await routes.wait(Navigator.of(context).push<void>(route));
    } finally {
      lifecycle?.dispose();
      flush?.call();
      _fullscreenOpen = false;
      if (identical(_fullscreenRoutes, routes)) _fullscreenRoutes = null;
      if (!mounted) _androidRevision.dispose();
    }
  }

  Future<void> _openFieldCapsule(PromptEditorRouteScope routes) async {
    bool active() => mounted && _editorOwnerAlive && !routes.isClosed &&
        identical(routes, _fullscreenRoutes);
    if (!active()) return;
    final present = tokenizePromptChips(controller.text)?.map((t) => t.text).toList() ?? <String>[];
    await routes.wait(showModalBottomSheet<void>(
      context: context, isScrollControlled: true, showDragHandle: true,
      builder: (ctx) => routes.registerTool(ctx, _CapsuleLoader(
        fieldTags: present,
        onPick: (tag, _) {
          if (active()) _apply(GenerateScreen._appendTag(controller.text, tag));
        },
      )),
    ));
  }

  List<PromptToolAction> _androidTools() {
    final language = context.read<AppState>().settings.language;
    final text = generateScreenTextFor(language);
    return [
      if (widget.showTextTools) ...[
        PromptToolAction(label: promptAssistantLabels(language)['optimize']!,
          icon: Icons.auto_awesome, onPressed: () => _openAssistant('optimize')),
        PromptToolAction(label: promptAssistantLabels(language)['custom']!,
          icon: Icons.edit_note, onPressed: () => _openAssistant('custom')),
        PromptToolAction(label: translating ? text.translateBusy : text.translate,
          icon: Icons.translate, onPressed: translating ? null : _translate),
        if (translationBackup != null) PromptToolAction(label: text.undoTranslation,
          icon: Icons.undo, onPressed: () {
            final backup = translationBackup;
            if (backup == null) return;
            _setEditorState(() => translationBackup = null);
            _apply(backup);
          }),
      ],
      PromptToolAction(label: text.normalize, icon: Icons.auto_fix_high, onPressed: _openNormalize),
      PromptToolAction(label: text.weight, icon: Icons.tune, onPressed: _editWeights),
      if (hasPromptWildcards(controller.text)) PromptToolAction(label: text.randomPreview,
        icon: Icons.casino_outlined, onPressed: _previewWildcard),
      if (widget.showRelatedTags) PromptToolAction(label: text.relatedTag,
        icon: Icons.hub_outlined, onPressed: _pickRelatedTag),
    ];
  }

  @override
  void initState() {
    super.initState();
    controller = TextEditingController(text: widget.value);
  }

  @override
  void didUpdateWidget(covariant PromptEditor oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (controller.text == widget.value) return;
    if (_fullscreenOpen) {
      final expected = widget.value;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || widget.value != expected || controller.text == expected) return;
        controller.value = TextEditingValue(text: expected,
          selection: TextSelection.collapsed(offset: expected.length));
      });
      return;
    }
    controller.value = TextEditingValue(
      text: widget.value,
      selection: TextSelection.collapsed(offset: widget.value.length),
    );
  }

  @override
  void dispose() {
    _editorOwnerAlive = false;
    _fullscreenRoutes?.close();
    _androidRevision.value++;
    suggestionTimer?.cancel();
    controller.dispose();
    if (!_fullscreenOpen) _androidRevision.dispose();
    super.dispose();
  }

  void _apply(String value) {
    if (_fullscreenOpen) _lastFullscreenWrite = value;
    controller.value = TextEditingValue(
      text: value,
      selection: TextSelection.collapsed(offset: value.length),
    );
    widget.onChanged(value);
    _scheduleSuggestions(value);
  }

  void _clearPromptWithUndo(BuildContext context, String language) {
    final previous = controller.text;
    if (previous.isEmpty) return;
    _apply('');
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger != null) {
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        SnackBar(
          content: Text(androidPromptText(language, 'clear')),
          action: SnackBarAction(
            label: androidPromptText(language, 'undo'),
            onPressed: () {
              if (!mounted) return;
              _apply(previous);
            },
          ),
        ),
      );
    }
  }

    Future<void> _openAssistant(String kind) async {
      final source = controller.text;
      final result = await _waitPromptTool(showDialog<String>(context: context,
        builder: (toolContext) => _registerPromptTool(toolContext,
          PromptAssistantDialog(kind: kind, source: source,
          isCurrent: (expected) => mounted && controller.text == expected && widget.value == expected))));
      if (!mounted || result == null) return;
      if (controller.text != source || widget.value != source) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(promptAssistantLabels(context.read<AppState>().settings.language)['stale']!)));
        return;
      }
      _apply(result);
    }

  void _scheduleSuggestions(String value) {
    suggestionTimer?.cancel();
    final request = ++suggestionRequest;
    final state = context.read<AppState>();
    if (!state.settings.autoComplete) {
      if (suggestions.isNotEmpty && mounted) _setEditorState(() => suggestions = []);
      return;
    }
    final token = _lastPromptToken(value);
    if (token.length < 2) {
      if (suggestions.isNotEmpty && mounted) _setEditorState(() => suggestions = []);
      return;
    }
    suggestionTimer = Timer(const Duration(milliseconds: 320), () async {
      final result = await state.suggestTags(token);
      if (!mounted || request != suggestionRequest) return;
      _setEditorState(() => suggestions = result.take(8).toList());
    });
  }

  String _lastPromptToken(String value) {
    final comma = value.lastIndexOf(',');
    final line = value.lastIndexOf('\n');
    return value.substring((comma > line ? comma : line) + 1).trim();
  }

  void _applySuggestion(TagSuggestion suggestion) {
    final value = controller.text;
    final comma = value.lastIndexOf(',');
    final line = value.lastIndexOf('\n');
    final split = comma > line ? comma : line;
    final prefix = split < 0 ? '' : value.substring(0, split + 1);
    final spacing = prefix.isEmpty || prefix.endsWith('\n') ? '' : ' ';
    _apply('$prefix$spacing${suggestion.tag}, ');
    _setEditorState(() => suggestions = []);
  }

  Future<void> _translate() async {
    final source=controller.text;
    if(translating||source.trim().isEmpty)return;
    _setEditorState(()=>translating=true);
    try {
      final result=await _waitPromptTool(showDialog<String>(context:context,builder:(toolContext)=>_registerPromptTool(toolContext,TranslationPreviewDialog(source:source,isCurrent:(expected)=>mounted&&controller.text==expected&&widget.value==expected))));
      if(!mounted||result==null)return;
      if(controller.text!=source||widget.value!=source){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(translationText(context.read<AppState>().settings.language)['stale']!)));return;}
      translationBackup=source;
      _apply(result);
    }finally{if(mounted)_setEditorState(()=>translating=false);}
  }

  Future<void> _editWeights() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final language = context.read<AppState>().settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    var working = controller.text;
    final result = await _waitPromptTool(showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => _registerPromptTool(context, StatefulBuilder(
        builder: (context, setSheetState) {
          final tags = fieldWeights(working);
          return SafeArea(
            child: SizedBox(
              height: MediaQuery.sizeOf(context).height * 0.72,
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(generateScreenTextFor(language).weight,
                              style: Theme.of(context).textTheme.titleMedium),
                        ),
                        FilledButton(
                          onPressed: () => Navigator.pop(context, working),
                          child: Text(t('common.apply')),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: tags.isEmpty
                        ? Center(child: Text(t('generate.noAdjustableTags')))
                        : ListView.separated(
                            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                            itemCount: tags.length,
                            separatorBuilder: (_, __) =>
                                const Divider(height: 1),
                            itemBuilder: (context, index) {
                              final parsed = tags[index];
                              return ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(parsed.core),
                                subtitle: Text(
                                    '×${parsed.weight.toStringAsFixed(2)}'),
                                trailing: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    IconButton(
                                      tooltip: t('generate.decreaseWeight'),
                                      onPressed: !parsed.minus
                                          ? null
                                          : () => setSheetState(() {
                                                working = parsed.move(-1);
                                              }),
                                      icon: const Icon(Icons.remove),
                                    ),
                                    IconButton(
                                      tooltip: t('generate.increaseWeight'),
                                      onPressed: !parsed.plus
                                          ? null
                                          : () => setSheetState(() {
                                                working = parsed.move(1);
                                              }),
                                      icon: const Icon(Icons.add),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                  ),
                ],
              ),
            ),
          );
        },
      )),
    ));
    if (mounted && result != null) _apply(result);
  }

  Future<void> _openNormalize() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final language = context.read<AppState>().settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    var options = const PromptNormalizeOptions();
    final result = await _waitPromptTool(showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (sheetContext) => _registerPromptTool(sheetContext, StatefulBuilder(
        builder: (context, setSheetState) {
          final preview = normalizePrompt(
            controller.text,
            options: options,
          );
          final toggles = <({String label, bool value, VoidCallback toggle})>[
            (
              label: t('generate.normalizeLowercase'),
              value: options.lowercase,
              toggle: () =>
                  options = options.copyWith(lowercase: !options.lowercase),
            ),
            (
              label: t('generate.normalizeHalfWidth'),
              value: options.halfWidthPunct,
              toggle: () => options =
                  options.copyWith(halfWidthPunct: !options.halfWidthPunct),
            ),
            (
              label: t('generate.normalizeStripDecorative'),
              value: options.stripDecorative,
              toggle: () => options =
                  options.copyWith(stripDecorative: !options.stripDecorative),
            ),
            (
              label: t('generate.normalizeUnderscoreToSpace'),
              value: options.underscoreToSpace,
              toggle: () => options = options.copyWith(
                  underscoreToSpace: !options.underscoreToSpace),
            ),
            (
              label: t('generate.normalizeNewlineToComma'),
              value: options.newlineToComma,
              toggle: () => options =
                  options.copyWith(newlineToComma: !options.newlineToComma),
            ),
            (
              label: t('generate.normalizeDedupe'),
              value: options.dedupe,
              toggle: () => options = options.copyWith(dedupe: !options.dedupe),
            ),
            (
              label: t('generate.normalizeStripQuality'),
              value: options.stripQualityPrefix,
              toggle: () => options = options.copyWith(
                  stripQualityPrefix: !options.stripQualityPrefix),
            ),
            (
              label: t('generate.normalizeStripNonAscii'),
              value: options.stripNonAscii,
              toggle: () => options =
                  options.copyWith(stripNonAscii: !options.stripNonAscii),
            ),
            (
              label: t('generate.normalizeKeepWildcards'),
              value: options.keepWildcards,
              toggle: () => options =
                  options.copyWith(keepWildcards: !options.keepWildcards),
            ),
          ];
          return SafeArea(
            child: SizedBox(
              height: MediaQuery.sizeOf(context).height * 0.82,
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            t('generate.normalizeTitle'),
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                        ),
                        FilledButton(
                          onPressed: preview.trim().isEmpty
                              ? null
                              : () => Navigator.pop(sheetContext, preview),
                          child: Text(t('common.apply')),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                      children: [
                        for (final item in toggles)
                          CheckboxListTile(
                            contentPadding: EdgeInsets.zero,
                            title: Text(item.label),
                            value: item.value,
                            onChanged: (_) => setSheetState(item.toggle),
                          ),
                        const SizedBox(height: 8),
                        Text(
                          t('generate.preview'),
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                        const SizedBox(height: 6),
                        SelectableText(preview.isEmpty
                            ? t('generate.emptyResult')
                            : preview),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      )),
    ));
    if (mounted && result != null) _apply(result);
  }

  Future<void> _pickRelatedTag() async {
    final routes = _fullscreenRoutes;
    FocusManager.instance.primaryFocus?.unfocus();
    final language = context.read<AppState>().settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final tags = await context
        .read<AppState>()
        .suggestRelatedPromptTags(controller.text);
    if (!mounted || routes?.isClosed == true) return;
    if (tags.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(t('generate.relatedTagUnavailable'))),
      );
      return;
    }
    final selected = await _waitPromptTool(showModalBottomSheet<RelatedPromptTag>(
      context: context,
      showDragHandle: true,
      builder: (context) => _registerPromptTool(context, SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(generateScreenTextFor(language).relatedTag,
                  style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: tags
                    .map((tag) => ActionChip(
                          label: Text('${tag.description}\n${tag.tag}'),
                          onPressed: () => Navigator.pop(context, tag),
                        ))
                    .toList(),
              ),
            ],
          ),
        ),
      ), routes: routes),
    ), routes: routes);
    if (!mounted || routes?.isClosed == true || selected == null) return;
    final base = controller.text.trim();
    _apply(base.isEmpty ? selected.tag : '$base, ${selected.tag}');
  }

  Future<void> _previewWildcard() async {
    final language = context.read<AppState>().settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final preview = expandPromptWildcards(controller.text);
    await _waitPromptTool(showDialog<void>(
      context: context,
      builder: (dialogContext) => _registerPromptTool(dialogContext, AlertDialog(
        title: Text(t('generate.randomPreviewTitle')),
        content: SelectableText(preview),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(t('common.close')),
          ),
          FilledButton(
            onPressed: () {
              Navigator.pop(dialogContext);
              _apply(preview);
            },
            child: Text(t('generate.applyResult')),
          ),
        ],
      )),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final text = generateScreenTextFor(state.settings.language);
    final language = state.settings.language;
    if (isAndroidRedesign(context)) {
      final tokens = LangbaiAndroidTokens.of(context);
      return Material(color: tokens.inset, borderRadius: BorderRadius.circular(14),
        child: InkWell(onTap: openFullscreen, borderRadius: BorderRadius.circular(14),
          child: Padding(padding: const EdgeInsets.all(12), child: Row(children: [
            Icon(widget.lockKind == 'negative' ? Icons.do_not_disturb_alt_outlined :
              widget.lockKind == 'style' ? Icons.palette_outlined : Icons.notes,
              size: 21, color: widget.lockKind == 'negative' ? Theme.of(context).colorScheme.error : null),
            const SizedBox(width: 10),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(widget.label, style: Theme.of(context).textTheme.labelLarge),
              const SizedBox(height: 4),
              Text(controller.text.trim().isEmpty ? androidPromptText(language, 'empty') : controller.text,
                maxLines: 2, overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: tokens.textSecondary)),
            ])),
            const SizedBox(width: 8),
            Column(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.open_in_full, size: 18),
              const SizedBox(height: 4),
              Text('${controller.text.runes.length}', style: Theme.of(context).textTheme.labelSmall),
            ]),
          ]))));
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: controller,
          maxLines: widget.maxLines,
          decoration: InputDecoration(
            labelText: widget.label,
            hintText: widget.hintText,
            suffixIcon: IconButton(
              key: const ValueKey('prompt-expand'),
              tooltip: androidPromptText(language, 'expandEditor'),
              icon: const Icon(Icons.open_in_full),
              onPressed: openFullscreen,
            ),
            border: const OutlineInputBorder(),
          ),
          onChanged: (value) {
            widget.onChanged(value);
            _scheduleSuggestions(value);
          },
        ),
        if (state.settings.autoComplete && suggestions.isNotEmpty) ...[
          const SizedBox(height: 6),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: suggestions
                .map(
                  (suggestion) => ActionChip(
                    label: Text(
                      '${suggestion.tag} · ${(suggestion.localizedDescription ? suggestion.description : localizedTagLabel(
                        language,
                        suggestion.tag,
                        sourceLabel: suggestion.description,
                      ))}',
                    ),
                    onPressed: () => _applySuggestion(suggestion),
                  ),
                )
                .toList(),
          ),
        ],
        const SizedBox(height: 6),
        Wrap(
          spacing: 4,
          runSpacing: 4,
          children: [
            if(widget.lockKind=='negative'||widget.negativeLibrary) NegativePromptLibraryButton(value:controller.text,onApply:(prompt,mode)=>_apply(applyNegativePreset(controller.text,prompt,mode))),
            if (widget.showTextTools) ...[
              TextButton.icon(onPressed: () => _openAssistant('optimize'),
                icon: const Icon(Icons.auto_awesome, size: 18),
                label: Text(promptAssistantLabels(context.read<AppState>().settings.language)['optimize']!)),
              TextButton.icon(onPressed: () => _openAssistant('custom'),
                icon: const Icon(Icons.edit_note, size: 18),
                label: Text(promptAssistantLabels(context.read<AppState>().settings.language)['custom']!)),
              TextButton.icon(
                onPressed: translating ? null : _translate,
                icon: translating
                    ? const SizedBox.square(
                        dimension: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.translate, size: 18),
                label: Text(translating ? text.translateBusy : text.translate),
              ),
              if (translationBackup != null)
                IconButton(
                  tooltip: text.undoTranslation,
                  onPressed: () {
                    final backup = translationBackup;
                    if (backup == null) return;
                    _setEditorState(() => translationBackup = null);
                    _apply(backup);
                  },
                  icon: const Icon(Icons.undo),
                ),
              TextButton.icon(
                onPressed: _openNormalize,
                icon: const Icon(Icons.auto_fix_high, size: 18),
                label: Text(text.normalize),
              ),
              TextButton(
                onPressed: _editWeights,
                child: SizedBox(
                  width: 126,
                  height: 24,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      const Align(
                        alignment: Alignment.centerLeft,
                        child: Icon(Icons.tune, size: 18),
                      ),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 22),
                        child: Text(
                          text.weight,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
            if (hasPromptWildcards(controller.text))
              TextButton.icon(
                onPressed: _previewWildcard,
                icon: const Icon(Icons.casino_outlined, size: 18),
                label: Text(text.randomPreview),
              ),
            if (widget.showRelatedTags)
              TextButton.icon(
                onPressed: _pickRelatedTag,
                icon: const Icon(Icons.hub_outlined, size: 18),
                label: Text(text.relatedTag),
              ),
            TextButton.icon(
              key: const ValueKey('prompt-clear-button'),
              onPressed: controller.text.isEmpty
                  ? null
                  : () => _clearPromptWithUndo(context, language),
              icon: const Icon(Icons.cleaning_services_outlined, size: 18),
              label: Text(androidPromptText(language, 'clear')),
            ),

          ],
        ),
      ],
    );
  }
}

class _StylePresetControls extends StatefulWidget {
  const _StylePresetControls();

  @override
  State<_StylePresetControls> createState() => _StylePresetControlsState();
}

class _StylePresetControlsState extends State<_StylePresetControls> {
  String _selectedGroup = 'all';

  ({
    String label,
    String all,
    String defaultGroup,
    String create,
    String name,
    String exists,
    String created,
    String deleteGroup,
    String moveTo,
    String manage
  }) _groupText(String language) => switch (language) {
        'zh-TW' => (
            label: '風格分組',
            all: '全部分組',
            defaultGroup: '預設分組',
            create: '建立分組',
            name: '分組名稱',
            exists: '該分組已存在。',
            created: '已建立分組',
            deleteGroup: '刪除分組',
            moveTo: '移至分組',
            manage: '選擇與管理風格'
          ),
        'en-US' => (
            label: 'Style group',
            all: 'All groups',
            defaultGroup: 'Default group',
            create: 'Create group',
            name: 'Group name',
            exists: 'That group already exists.',
            created: 'Group created',
            deleteGroup: 'Delete group',
            moveTo: 'Move to group',
            manage: 'Choose and manage styles'
          ),
        'ja-JP' => (
            label: 'スタイルグループ',
            all: 'すべてのグループ',
            defaultGroup: 'デフォルトグループ',
            create: 'グループを作成',
            name: 'グループ名',
            exists: '同じグループが既に存在します。',
            created: 'グループを作成しました',
            deleteGroup: 'グループを削除',
            moveTo: 'グループへ移動',
            manage: 'スタイルを選択・管理'
          ),
        'ko-KR' => (
            label: '스타일 그룹',
            all: '모든 그룹',
            defaultGroup: '기본 그룹',
            create: '그룹 만들기',
            name: '그룹 이름',
            exists: '같은 그룹이 이미 있습니다.',
            created: '그룹을 만들었습니다',
            deleteGroup: '그룹 삭제',
            moveTo: '그룹으로 이동',
            manage: '스타일 선택 및 관리'
          ),
        _ => (
            label: '风格分组',
            all: '全部分组',
            defaultGroup: '默认分组',
            create: '创建分组',
            name: '分组名称',
            exists: '该分组已经存在。',
            created: '已创建分组',
            deleteGroup: '删除分组',
            moveTo: '移动到分组',
            manage: '选择与管理风格'
          ),
      };

  String _fillName(String template, String name) =>
      template.replaceAll('{name}', name);

  Future<String?> _askName(
    BuildContext context,
    GenerateScreenText text,
    String initialName,
  ) {
    final controller = TextEditingController(text: initialName);
    return showManagedDialog<String>(
      context: context,
      disposables: [controller],
      builder: (dialogContext) => AlertDialog(
        title: Text(text.saveStylePreset),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: InputDecoration(labelText: text.stylePresetName),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(MaterialLocalizations.of(context).cancelButtonLabel),
          ),
          FilledButton(
            onPressed: () =>
                Navigator.pop(dialogContext, controller.text.trim()),
            child: Text(MaterialLocalizations.of(context).okButtonLabel),
          ),
        ],
      ),
    );
  }

  Future<String?> _askGroupName(BuildContext context, String language) {
    final labels = _groupText(language);
    final controller = TextEditingController();
    return showManagedDialog<String>(
      context: context,
      disposables: [controller],
      builder: (dialogContext) => AlertDialog(
        title: Text(labels.create),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: InputDecoration(labelText: labels.name),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(MaterialLocalizations.of(context).cancelButtonLabel),
          ),
          FilledButton(
            onPressed: () =>
                Navigator.pop(dialogContext, controller.text.trim()),
            child: Text(MaterialLocalizations.of(context).okButtonLabel),
          ),
        ],
      ),
    );
  }

  Future<void> _importImages(
    BuildContext context,
    AppState state,
    StylePromptPreset preset,
    GenerateScreenText text,
  ) async {
    final available = 9 - preset.previewImages.length;
    final messenger = ScaffoldMessenger.of(context);
    if (available <= 0) {
      messenger
          .showSnackBar(SnackBar(content: Text(text.stylePresetImageLimit)));
      return;
    }
    final picked = await ImagePicker().pickMultiImage(imageQuality: 100);
    if (picked.isEmpty) return;
    await state.importStylePromptPreviewImages(
      preset: preset,
      sources: picked
          .take(available)
          .map((item) => (path: item.path, name: item.name))
          .toList(),
    );
  }

  Future<void> _replaceImage(
    AppState state,
    StylePromptPreset preset,
    StylePromptPreviewImage image,
  ) async {
    final picked = await ImagePicker()
        .pickImage(source: ImageSource.gallery, imageQuality: 100);
    if (picked == null) return;
    await state.replaceStylePromptPreviewImage(
      preset: preset,
      previous: image,
      source: (path: picked.path, name: picked.name),
    );
  }

  void _showPreview(BuildContext context, StylePromptPreset preset,
      StylePromptPreviewImage image) {
    showGalleryImagePreview(context,
        images: preset.previewImages
            .map((i) => imageFile(File(i.filePath),
                fit: BoxFit.contain,
                errorBuilder: (_, __, ___) =>
                    const Icon(Icons.broken_image_outlined)))
            .toList(),
        initialIndex: preset.previewImages.indexWhere((i) => i.id == image.id),
        captions: preset.previewImages
            .map((i) => '${preset.name} · ${i.name}')
            .toList());
  }

  Future<void> _chooseHistoryStyleImage(
      BuildContext context, AppState state, StylePromptPreset preset) async {
    final names = {
      'zh-CN': '从历史记录选择',
      'zh-TW': '從歷史記錄選擇',
      'en-US': 'Choose from history',
      'ja-JP': '履歴から選択',
      'ko-KR': '기록에서 선택'
    };
    final selected = await showDialog<HistoryItem>(
        context: context,
        builder: (context) => AlertDialog(
                title: Text(names[state.settings.language] ?? names['en-US']!),
                content: SizedBox(
                    width: 480,
                    height: 400,
                    child: GridView.builder(
                        gridDelegate:
                            const SliverGridDelegateWithMaxCrossAxisExtent(
                                maxCrossAxisExtent: 140,
                                crossAxisSpacing: 8,
                                mainAxisSpacing: 8),
                        itemCount: state.history.length,
                        itemBuilder: (context, index) {
                          final item = state.history[index];
                          return InkWell(
                              onTap: () => Navigator.pop(context, item),
                              child: imageFile(File(item.filePath),
                                  fit: BoxFit.contain,
                                  cacheWidth: 320,
                                  filterQuality: FilterQuality.low,
                                  errorBuilder: (_, __, ___) =>
                                      const Icon(Icons.broken_image_outlined)));
                        })),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(context),
                      child: Text(
                          characterPresetLabels(state.settings.language)[7]))
                ]));
    if (selected == null) return;
    try {
      await state.importStylePromptPreviewImages(
          preset: preset,
          sources: [(path: selected.filePath, name: selected.id)]);
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('$error')));
      }
    }
  }

  Future<void> _showImageManager(
    BuildContext context,
    String presetId,
    GenerateScreenText text,
  ) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) => Consumer<AppState>(
        builder: (context, state, _) {
          final preset = state.settings.stylePromptPresets
              .where((item) => item.id == presetId)
              .firstOrNull;
          if (preset == null) return const SizedBox.shrink();
          final images = preset.previewImages;
          return RepaintBoundary(
            key: const ValueKey('style-image-manager-sheet'),
            child: DraggableScrollableSheet(
              expand: false,
              initialChildSize: 0.72,
              minChildSize: 0.42,
              maxChildSize: 0.94,
              builder: (context, controller) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(18, 0, 12, 10),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(text.stylePresetImageManager,
                                  style:
                                      Theme.of(context).textTheme.titleLarge),
                              Text('${preset.name} · ${images.length}/9',
                                  overflow: TextOverflow.ellipsis),
                            ],
                          ),
                        ),
                        FilledButton.tonalIcon(
                          onPressed: images.length >= 9
                              ? null
                              : () =>
                                  _importImages(context, state, preset, text),
                          icon: const Icon(Icons.add_photo_alternate_outlined),
                          label: Text(text.stylePresetAddImages),
                        ),
                      ],
                    ),
                  ),
                  TextButton.icon(
                      onPressed: images.length >= 9
                          ? null
                          : () =>
                              _chooseHistoryStyleImage(context, state, preset),
                      icon: const Icon(Icons.history),
                      label: Text(const {
                            'zh-CN': '从历史记录选择',
                            'zh-TW': '從歷史記錄選擇',
                            'en-US': 'Choose from history',
                            'ja-JP': '履歴から選択',
                            'ko-KR': '기록에서 선택'
                          }[state.settings.language] ??
                          'Choose from history')),
                  Expanded(
                    child: images.isEmpty
                        ? Center(
                            child: Padding(
                              padding: const EdgeInsets.all(24),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.palette_outlined,
                                      size: 48,
                                      color: Theme.of(context)
                                          .colorScheme
                                          .primary),
                                  const SizedBox(height: 12),
                                  Text(text.stylePresetNoImages,
                                      style: Theme.of(context)
                                          .textTheme
                                          .titleMedium),
                                  const SizedBox(height: 6),
                                  Text(text.stylePresetImageHint,
                                      textAlign: TextAlign.center),
                                ],
                              ),
                            ),
                          )
                        : GridView.builder(
                            controller: controller,
                            padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                            gridDelegate:
                                SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount:
                                  MediaQuery.sizeOf(context).width >= 720
                                      ? 3
                                      : 2,
                              mainAxisSpacing: 12,
                              crossAxisSpacing: 12,
                              childAspectRatio: 0.68,
                            ),
                            itemCount: images.length,
                            itemBuilder: (context, index) {
                              final image = images[index];
                              return Card(
                                clipBehavior: Clip.antiAlias,
                                child: Column(
                                  children: [
                                    Expanded(
                                      child: InkWell(
                                        onTap: () => _showPreview(
                                            context, preset, image),
                                        onLongPress: () => _showPreview(
                                            context, preset, image),
                                        child: SizedBox.expand(
                                          child: imageFile(
                                            File(image.filePath),
                                            fit: BoxFit.contain,
                                            cacheWidth: 480,
                                            filterQuality: FilterQuality.low,
                                            errorBuilder: (_, __, ___) =>
                                                const Icon(Icons
                                                    .broken_image_outlined),
                                          ),
                                        ),
                                      ),
                                    ),
                                    Padding(
                                      padding:
                                          const EdgeInsets.fromLTRB(8, 6, 8, 2),
                                      child: Text(image.name,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis),
                                    ),
                                    Padding(
                                      padding:
                                          const EdgeInsets.fromLTRB(4, 0, 4, 4),
                                      child: Row(
                                        children: [
                                          Expanded(
                                            child: TextButton(
                                              onPressed: () => _replaceImage(
                                                  state, preset, image),
                                              child: Text(
                                                  text.stylePresetReplaceImage),
                                            ),
                                          ),
                                          IconButton(
                                            tooltip:
                                                text.stylePresetDeleteImage,
                                            onPressed: () => state
                                                .removeStylePromptPreviewImage(
                                              preset: preset,
                                              image: image,
                                            ),
                                            icon: const Icon(
                                                Icons.delete_outline),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Future<bool> _confirmStyleDelete(
    BuildContext context,
    String name,
    String language,
  ) async {
    final message = switch (language) {
      'zh-TW' => '確定刪除風格「$name」嗎？此操作無法復原。',
      'en-US' => 'Delete style “$name”? This cannot be undone.',
      'ja-JP' => 'スタイル「$name」を削除しますか？この操作は元に戻せません。',
      'ko-KR' => '스타일 “$name”을 삭제할까요? 이 작업은 되돌릴 수 없습니다.',
      _ => '确定删除风格“$name”吗？此操作无法撤销。',
    };
    return await showDialog<bool>(
          context: context,
          builder: (dialogContext) => AlertDialog(
            title: Text(textForDeleteStyle(language)),
            content: Text(message),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialogContext, false),
                child:
                    Text(MaterialLocalizations.of(context).cancelButtonLabel),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(dialogContext, true),
                child: Text(textForDeleteStyle(language)),
              ),
            ],
          ),
        ) ??
        false;
  }

  String textForDeleteStyle(String language) => switch (language) {
        'zh-TW' => '刪除風格',
        'en-US' => 'Delete style',
        'ja-JP' => 'スタイルを削除',
        'ko-KR' => '스타일 삭제',
        _ => '删除风格',
      };

  Future<void> _showStyleLibrary(
    BuildContext context,
    GenerateScreenText text,
  ) async {
    final expandedGroups = <String>{};
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) => StatefulBuilder(
        builder: (context, setSheetState) => Consumer<AppState>(
          builder: (context, state, _) {
            final labels = _groupText(state.settings.language);
            final groups = <String>{
              'Default',
              ...state.settings.stylePromptPresetGroups,
              ...state.settings.stylePromptPresets
                  .map((preset) => preset.group),
            }.toList();
            if (!groups.contains(_selectedGroup)) {
              final current = state.settings.stylePromptPresets
                  .where((preset) =>
                      preset.prompt.trim() == state.params.stylePrompt.trim())
                  .firstOrNull;
              _selectedGroup = current?.group ?? 'Default';
            }
            if (expandedGroups.isEmpty) {
              expandedGroups.add(_selectedGroup);
            }
            final sheetSegments = parseStylePromptSegments(
                state.params.stylePrompt, state.settings.stylePromptPresets);
            final includedIds = <String>{
              for (final seg in sheetSegments)
                if (seg.preset != null) seg.preset!.id,
            };
            final composerUi = styleComposerCopy(state.settings.language);
            final trimmedStylePrompt = state.params.stylePrompt.trim();
            final thumbPx = (34 * MediaQuery.devicePixelRatioOf(context))
                .round()
                .clamp(34, 128);
            final sortedAllPresets = sortStyles(
              state.settings.stylePromptPresets,
              state.settings.stylePromptPresetSort,
            );
            final presetsByGroup = <String, List<StylePromptPreset>>{
              for (final g in groups) g: <StylePromptPreset>[],
            };
            for (final preset in sortedAllPresets) {
              presetsByGroup[preset.group]?.add(preset);
            }

            Future<void> createGroup() async {
              final name =
                  await _askGroupName(sheetContext, state.settings.language);
              if (name == null || name.isEmpty) return;
              final created = await state.addStylePromptPresetGroup(name);
              if (!context.mounted) return;
              if (created) {
                setState(() => _selectedGroup = name);
                setSheetState(() {});
              }
              ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                content:
                    Text(created ? '${labels.created}“$name”。' : labels.exists),
              ));
            }

            final copy = styleLibraryText(state.settings.language);
            Future<void> createArtist() async {
              String name = '', prompt = '';
              final group = _selectedGroup == 'all' ? 'Default' : _selectedGroup;
              final accepted = await showDialog<bool>(
                context: sheetContext,
                builder: (dialog) => StatefulBuilder(builder: (_, refresh) => AlertDialog(
                  title: Text(copy['newArtist']!),
                  content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Text(copy['saveOnly']!),
                    TextField(decoration: InputDecoration(labelText: copy['name']),
                      onChanged: (v) => refresh(() => name = v)),
                    TextField(decoration: InputDecoration(labelText: copy['prompt']),
                      minLines: 2, maxLines: 4, onChanged: (v) => refresh(() => prompt = v)),
                  ])),
                  actions: [
                    TextButton(onPressed: () => Navigator.pop(dialog, false), child: Text(copy['cancel']!)),
                    FilledButton(onPressed: name.trim().isEmpty || prompt.trim().isEmpty ? null
                        : () => Navigator.pop(dialog, true), child: Text(copy['save']!)),
                  ],
                )),
              );
              if (accepted != true || !sheetContext.mounted) return;
              try {
                await state.addStylePromptPreset(name: name, prompt: prompt, group: group);
                if (sheetContext.mounted) {
                  ScaffoldMessenger.of(sheetContext).showSnackBar(
                  SnackBar(content: Text(_fillName(text.stylePresetSaved, name.trim()))));
                }
              } catch (error) {
                if (sheetContext.mounted) {
                  ScaffoldMessenger.of(sheetContext).showSnackBar(
                  SnackBar(content: Text(error.toString())));
                }
              }
            }

            Widget presetTile(StylePromptPreset preset) {
              final selected = preset.prompt.trim() == trimmedStylePrompt;
              final included = includedIds.contains(preset.id);
              final coverPath = preset.previewImages.isNotEmpty
                  ? preset.previewImages[preset.coverIndex >= 0 ? preset.coverIndex : 0].filePath
                  : '';
              final fallbackIcon = Icon(
                selected || included
                    ? Icons.check_circle
                    : Icons.palette_outlined,
                color: selected || included
                    ? Theme.of(context).colorScheme.primary
                    : null,
              );
              return ListTile(
                minTileHeight: 54,
                contentPadding: const EdgeInsets.only(left: 16, right: 4),
                tileColor: included
                    ? Theme.of(context)
                        .colorScheme
                        .primaryContainer
                        .withOpacity(0.22)
                    : null,
                leading: coverPath.isNotEmpty
                    ? ClipRRect(
                        borderRadius: BorderRadius.circular(6),
                        child: imageFile(
                          File(coverPath),
                          width: 34,
                          height: 34,
                          fit: BoxFit.cover,
                          cacheWidth: thumbPx,
                          cacheHeight: thumbPx,
                          filterQuality: FilterQuality.low,
                          gaplessPlayback: true,
                          errorBuilder: (_, __, ___) => fallbackIcon,
                        ),
                      )
                    : fallbackIcon,
                title: Row(children: [
                  Expanded(
                    child: Text(preset.name,
                        maxLines: 1, overflow: TextOverflow.ellipsis),
                  ),
                  if (included)
                    Container(
                      margin: const EdgeInsets.only(left: 6),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 6, vertical: 1),
                      decoration: BoxDecoration(
                        color: Theme.of(context)
                            .colorScheme
                            .primary
                            .withOpacity(0.14),
                        borderRadius: BorderRadius.circular(StudioRadii.pill),
                      ),
                      child: Text(
                        composerUi.addedBadge,
                        style: Theme.of(context).textTheme.labelSmall?.copyWith(
                              fontSize: 10,
                              color: Theme.of(context).colorScheme.primary,
                            ),
                      ),
                    ),
                ]),
                subtitle: Text(preset.prompt,
                    maxLines: 1, overflow: TextOverflow.ellipsis),
                onTap: () {
                  state.applyStylePromptPreset(preset);
                  Navigator.pop(sheetContext);
                },
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  TextButton(
                    key: ValueKey('append-style-${preset.id}'),
                    style: included
                        ? TextButton.styleFrom(
                            foregroundColor:
                                Theme.of(context).colorScheme.error)
                        : null,
                    onPressed: preset.prompt.trim().isEmpty
                        ? null
                        : () {
                            if (included) {
                              final next = removePresetFromStylePrompt(
                                state.params.stylePrompt,
                                preset,
                                state.settings.stylePromptPresets,
                              );
                              state.setParam((p) => p.stylePrompt = next);
                            } else {
                              state.applyStylePromptPreset(preset,
                                  append: true);
                            }
                            setSheetState(() {});
                          },
                    child: Text(
                      included ? composerUi.removeFromPrompt : copy['append']!,
                      semanticsLabel: included
                          ? composerUi.removeFromPrompt
                          : copy['appendStyle'],
                    ),
                  ),
                  PopupMenuButton<String>(
                  popUpAnimationStyle: MediaQuery.disableAnimationsOf(context)
                      ? AnimationStyle.noAnimation
                      : AppMotion.disclosureStyle,
                  tooltip: labels.moveTo,
                  onSelected: (value) async {
                    if (value == '__images') {
                      await _showImageManager(sheetContext, preset.id, text);
                    } else if (value == '__rename') {
                      final name = await requestPresetName(
                          sheetContext, state.settings.language,
                          initial: preset.name);
                      if (name != null) {
                        try {
                          await state.renameStylePromptPreset(preset.id, name);
                        } catch (error) {
                          if (sheetContext.mounted) {
                            ScaffoldMessenger.of(sheetContext).showSnackBar(
                                SnackBar(content: Text('$error')));
                          }
                        }
                      }
                    } else if (value == '__delete') {
                      if (!await _confirmStyleDelete(
                          sheetContext, preset.name, state.settings.language)) {
                        return;
                      }
                      await state.removeStylePromptPreset(preset.id);
                    } else if (value.startsWith('group:')) {
                      await state.moveStylePromptPreset(
                          preset.id, value.substring(6));
                    }
                    if (context.mounted) setSheetState(() {});
                  },
                  itemBuilder: (context) => [
                    PopupMenuItem<String>(
                      enabled: false,
                      child: Text(labels.moveTo),
                    ),
                    ...groups.map((group) => PopupMenuItem<String>(
                          value: 'group:$group',
                          enabled: group != preset.group,
                          child: Row(
                            children: [
                              if (group == preset.group)
                                const Icon(Icons.check, size: 18)
                              else
                                const SizedBox(width: 18),
                              const SizedBox(width: 8),
                              Flexible(
                                child: Text(group == 'Default'
                                    ? labels.defaultGroup
                                    : group),
                              ),
                            ],
                          ),
                        )),
                    const PopupMenuDivider(),
                    PopupMenuItem<String>(
                        value: '__rename',
                        child: Text(
                            characterPresetLabels(state.settings.language)[3])),
                    PopupMenuItem<String>(
                      value: '__images',
                      child: Text(text.stylePresetImages),
                    ),
                    PopupMenuItem<String>(
                      value: '__delete',
                      child: Text(text.deleteStylePreset),
                    ),
                  ],
                ),
                ]),
              );
            }

            return RepaintBoundary(
              key: const ValueKey('style-preset-library-sheet'),
              child: DraggableScrollableSheet(
                expand: false,
                initialChildSize: 0.76,
                minChildSize: 0.44,
                maxChildSize: 0.96,
                builder: (context, controller) => Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(18, 0, 18, 10),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(labels.manage,
                                style: Theme.of(context).textTheme.titleLarge),
                          ),
                          TextButton.icon(onPressed: createArtist, icon: const Icon(Icons.add),
                            label: Text(copy['newArtist']!)),
                          Text('${state.settings.stylePromptPresets.length}',
                              style: Theme.of(context).textTheme.labelLarge),
                          CloseButton(onPressed: () => Navigator.pop(sheetContext)),
                        ],
                      ),
                    ),
                    if (state.params.stylePrompt.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 0, 16, 6),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxHeight: 160),
                          child: SingleChildScrollView(
                            child: StylePromptComposer(
                              value: state.params.stylePrompt,
                              presets: state.settings.stylePromptPresets,
                              segments: sheetSegments,
                              language: state.settings.language,
                              onChanged: (next) {
                                state.setParam((p) => p.stylePrompt = next);
                                setSheetState(() {});
                              },
                            ),
                          ),
                        ),
                      ),
                    const Padding(
                        padding: EdgeInsets.symmetric(horizontal: 16),
                        child: StyleSortPicker()),
                    TextButton(
                        onPressed: () {
                          Navigator.pop(sheetContext);
                          Navigator.push(
                              this.context,
                              MaterialPageRoute(
                                  builder: (_) => StyleLibraryScreen(
                                      onApply: () =>
                                          Navigator.pop(this.context))));
                        },
                        child: Text(styleLibraryText(
                            state.settings.language)['title']!)),
                    const Divider(height: 1),
                    Expanded(
                      child: ListView(
                        controller: controller,
                        padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
                        children: [
                          ...groups.map((group) {
                            final presets = presetsByGroup[group] ?? const <StylePromptPreset>[];
                            final isExpanded = expandedGroups.contains(group);
                            return Card(
                              margin: const EdgeInsets.only(bottom: 6),
                              clipBehavior: Clip.antiAlias,
                              child: ExpansionTile(
                                key: PageStorageKey('style-group-$group'),
                                initiallyExpanded: isExpanded,
                                leading: Icon(isExpanded
                                    ? Icons.folder_open_outlined
                                    : Icons.folder_outlined),
                                title: Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        group == 'Default'
                                            ? labels.defaultGroup
                                            : group,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                    Text('${presets.length}',
                                        style: Theme.of(context)
                                            .textTheme
                                            .labelSmall),
                                    if (group != 'Default')
                                      IconButton(
                                        tooltip: labels.deleteGroup,
                                        visualDensity: VisualDensity.compact,
                                        onPressed: () async {
                                          final confirmed =
                                              await confirmStyleGroupDeletion(
                                            sheetContext,
                                            group: group,
                                            language: state.settings.language,
                                          );
                                          if (!confirmed ||
                                              !sheetContext.mounted ||
                                              !mounted) {
                                            return;
                                          }
                                          await state
                                              .removeStylePromptPresetGroup(
                                                  group);
                                          if (!context.mounted) return;
                                          setState(
                                              () => _selectedGroup = 'Default');
                                          expandedGroups
                                            ..remove(group)
                                            ..add('Default');
                                          setSheetState(() {});
                                        },
                                        icon: const Icon(Icons.delete_outline,
                                            size: 20),
                                      ),
                                  ],
                                ),
                                onExpansionChanged: (expanded) {
                                  if (expanded) {
                                    expandedGroups.add(group);
                                    setState(() => _selectedGroup = group);
                                  } else {
                                    expandedGroups.remove(group);
                                  }
                                  setSheetState(() {});
                                },
                                children: !isExpanded
                                    ? const []
                                    : presets.isEmpty
                                        ? [
                                            Padding(
                                              padding: const EdgeInsets.all(16),
                                              child: Text(text.chooseStylePreset),
                                            ),
                                          ]
                                        : presets.map(presetTile).toList(),
                              ),
                            );
                          }),
                          OutlinedButton.icon(
                            onPressed: createGroup,
                            icon: const Icon(Icons.create_new_folder_outlined),
                            label: Text(labels.create),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final text = generateScreenTextFor(state.settings.language);
    final labels = _groupText(state.settings.language);
    final selected = state.settings.stylePromptPresets
        .where(
            (preset) => preset.prompt.trim() == state.params.stylePrompt.trim())
        .firstOrNull;
    final segments = parseStylePromptSegments(
        state.params.stylePrompt, state.settings.stylePromptPresets);
    final composerUi = styleComposerCopy(state.settings.language);
    final triggerSummary = selected != null
        ? '${selected.name} · ${selected.group == 'Default' ? labels.defaultGroup : selected.group}'
        : segments.isNotEmpty
            ? '${segments.take(2).map((s) => s.label).join(' + ')}${segments.length > 2 ? ' (+${segments.length - 2})' : ''}'
            : text.chooseStylePreset;
    final messenger = ScaffoldMessenger.of(context);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(text.stylePresets,
                      style: const TextStyle(fontWeight: FontWeight.bold)),
                ),
                if (segments.isNotEmpty) ...[
                  Text(
                    segments.any((s) => s.preset != null || s.children.length > 1)
                        ? composerUi.segmentCount
                            .replaceAll('{count}', '${segments.length}')
                        : composerUi.artistCount
                            .replaceAll('{count}', '${segments.length}'),
                    style: Theme.of(context).textTheme.labelSmall?.copyWith(
                          color: Theme.of(context).colorScheme.primary,
                          fontWeight: FontWeight.w600,
                        ),
                  ),
                  TextButton(
                    style: TextButton.styleFrom(
                      visualDensity: VisualDensity.compact,
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                    ),
                    onPressed: () =>
                        state.setParam((params) => params.stylePrompt = ''),
                    child: Text(composerUi.clearAll),
                  ),
                ],
                Text('${state.settings.stylePromptPresets.length}',
                    style: Theme.of(context).textTheme.labelMedium),
              ],
            ),
            StylePromptComposer(
              value: state.params.stylePrompt,
              presets: state.settings.stylePromptPresets,
              segments: segments,
              language: state.settings.language,
              onChanged: (next) =>
                  state.setParam((params) => params.stylePrompt = next),
            ),
            const SizedBox(height: 8),
            InkWell(
              key: const ValueKey('style-preset-library-trigger'),
              borderRadius: BorderRadius.circular(12),
              onTap: () => _showStyleLibrary(context, text),
              child: InputDecorator(
                decoration: InputDecoration(
                  labelText: labels.manage,
                  border: const OutlineInputBorder(),
                  suffixIcon: const Icon(Icons.keyboard_arrow_down),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.palette_outlined, size: 20),
                    const SizedBox(width: 9),
                    Expanded(
                      child: Text(
                        triggerSummary,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  onPressed: () async {
                    final prompt = state.params.stylePrompt.trim();
                    if (prompt.isEmpty) {
                      messenger.showSnackBar(
                        SnackBar(content: Text(text.stylePresetNeedPrompt)),
                      );
                      return;
                    }
                    final fallback =
                        prompt.length > 28 ? prompt.substring(0, 28) : prompt;
                    final name = await _askName(context, text, fallback);
                    if (name == null || name.trim().isEmpty) return;
                    final preset = await state.addStylePromptPreset(
                      name: name,
                      prompt: prompt,
                      group:
                          _selectedGroup == 'all' ? 'Default' : _selectedGroup,
                    );
                    messenger.showSnackBar(SnackBar(
                      content:
                          Text(_fillName(text.stylePresetSaved, preset.name)),
                    ));
                  },
                  icon: const Icon(Icons.push_pin_outlined),
                  label: Text(text.saveStylePreset),
                ),
                OutlinedButton.icon(
                  onPressed: selected == null
                      ? null
                      : () async {
                          final name = selected.name;
                          if (!await _confirmStyleDelete(
                              context, name, state.settings.language)) return;
                          await state.removeStylePromptPreset(selected.id);
                          messenger.showSnackBar(SnackBar(
                            content:
                                Text(_fillName(text.stylePresetDeleted, name)),
                          ));
                        },
                  icon: const Icon(Icons.delete_outline),
                  label: Text(text.deleteStylePreset),
                ),
                OutlinedButton.icon(
                  onPressed: selected == null
                      ? null
                      : () => _showImageManager(context, selected.id, text),
                  icon: const Icon(Icons.photo_library_outlined),
                  label: Text(
                    '${text.stylePresetImages} ${selected?.previewImages.length ?? 0}/9',
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _PromptShortcutBar extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final text = generateScreenTextFor(state.settings.language);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              text.promptShortcuts,
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: state.settings.promptShortcuts
                  .map(
                    (template) => ActionChip(
                      avatar: const Icon(Icons.bolt, size: 18),
                      label: Text(template.name),
                      onPressed: () => state.applyPromptShortcut(template),
                    ),
                  )
                  .toList(),
            ),
          ],
        ),
      ),
    );
  }
}

class _PreviewCard extends StatelessWidget {
  final VoidCallback onPick;
  final double aspectRatio = 1;
  final VoidCallback? onPaste;
  const _PreviewCard({required this.onPick, this.onPaste});

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final text = generateScreenTextFor(state.settings.language);
    final unavailable = switch(state.settings.language) {
      'en-US' => 'Image unavailable. Reselect the image or its output folder; history is retained.',
      'zh-TW' => '圖片暫時無法讀取，請重新選取圖片或輸出目錄；歷史記錄已保留。',
      'ja-JP' => '画像を読み込めません。画像または出力先を再選択してください。履歴は保持されています。',
      'ko-KR' => '이미지를 읽을 수 없습니다. 이미지 또는 출력 폴더를 다시 선택하세요. 기록은 유지됩니다.',
      _ => '图片暂时无法读取，请重新选择图片或输出目录；历史记录已保留。',
    };
    Widget failure(BuildContext c,Object e,StackTrace? stack)=>Center(child:Padding(padding:const EdgeInsets.all(16),child:Text(unavailable,textAlign:TextAlign.center)));
    final streamText = _streamPreviewText(state.settings.language);
    final current = state.current;
    final work = state.workbenchImage;
    final previewInput = state.previewInput;
    final path = previewInput?.filePath ?? current?.filePath;
    final livePreview = state.generationPreview;
    final history = livePreview != null
        ? const <HistoryItem>[]
        : state.generationPreviewHistory;
    final historyIndex =
        path == null ? -1 : history.indexWhere((item) => item.filePath == path);
    final paths = livePreview != null
        ? const <String>[]
        : historyIndex < 0
            ? <String>[if (path != null) path]
            : history.map((item) => item.filePath).toList(growable: false);
    if (isAndroidRedesign(context)) {
      final width = livePreview != null ? state.params.width : previewInput?.width ?? current?.width ?? 0;
      final height = livePreview != null ? state.params.height : previewInput?.height ?? current?.height ?? 0;
      final ratio = width > 0 && height > 0 ? width / height : 1.0;
      final available = path != null && ImageFiles.keepVisible(path);
      return Card(key: const ValueKey('android-image-first-result'),
        margin: EdgeInsets.zero, clipBehavior: Clip.antiAlias,
        child: ZoomableImage(key: const ValueKey('generate-preview-viewport'),
          imageFirstTitle: androidPromptText(state.settings.language, 'result'),
          imageAspectRatio: ratio,
          maxImageHeight: (MediaQuery.sizeOf(context).height * .68).clamp(160.0, 720.0),
          viewEnabled: livePreview != null || available,
          onLoad: state.busy ? null : onPick,
          onPaste: state.busy ? null : onPaste,
          onClearInput: !state.busy && work != null ? state.clearWorkbench : null,
          image: livePreview != null
            ? Image.memory(livePreview, fit: BoxFit.contain, gaplessPlayback: true, filterQuality: FilterQuality.medium)
            : available ? imageFile(File(path), fit: BoxFit.contain, errorBuilder: failure)
            : Center(child: Padding(padding: const EdgeInsets.all(16),
                child: Text(path == null ? text.previewEmpty : unavailable, textAlign: TextAlign.center))),
          galleryCount: livePreview == null && available ? paths.length : null,
          galleryBuilder: livePreview == null && available
            ? (_, i) => imageFile(File(paths[i]), fit: BoxFit.contain, errorBuilder: failure)
            : null,
          imagePaths: livePreview == null && available ? paths : null,
          initialIndex: historyIndex < 0 ? 0 : historyIndex,
          onIndexChanged: livePreview != null || historyIndex < 0 ? null
            : (index) => state.previewHistoryResult(history[index]),
          overlay: !state.busy ? null : IgnorePointer(child: livePreview == null
            ? const ColoredBox(color: Colors.black38, child: Center(child: CircularProgressIndicator()))
            : Align(alignment: Alignment.bottomCenter,
                child: LinearProgressIndicator(value: state.generationPreviewProgress > 0
                  ? state.generationPreviewProgress : null, minHeight: 4,
                  semanticsLabel: streamText.progress))),
        ));
    }
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    AspectRatio(
      aspectRatio: aspectRatio,
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (livePreview != null)
              Image.memory(
                livePreview,
                fit: BoxFit.contain,
                gaplessPlayback: true,
                filterQuality: FilterQuality.medium,
              )
            else if (path != null && ImageFiles.keepVisible(path))
              ZoomableImage(
                key: const ValueKey("generate-preview-viewport"),
                image: imageFile(File(path), fit: BoxFit.contain, errorBuilder: failure),
                galleryCount: paths.length,
                galleryBuilder: (_, i) => imageFile(File(paths[i]), fit: BoxFit.contain, errorBuilder: failure),
                imagePaths: paths,
                initialIndex: historyIndex < 0 ? 0 : historyIndex,
                onIndexChanged: historyIndex < 0 ? null :
                    (index) => state.previewHistoryResult(history[index]),
              )
            else
              Center(child: Padding(padding:const EdgeInsets.all(16),child:Text(path == null ? text.previewEmpty : unavailable,textAlign:TextAlign.center))),
            if (state.busy && livePreview == null)
              Container(
                  color: Colors.black38,
                  child: const Center(child: CircularProgressIndicator())),
            if (state.busy && livePreview != null)
              PositionedDirectional(
                start: 10,
                end: 10,
                bottom: 10,
                child: Card(
                  color: Theme.of(context)
                      .colorScheme
                      .surfaceContainerHighest
                      .withOpacity(.92),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(12, 9, 12, 10),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                streamText.progress,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.labelLarge,
                              ),
                            ),
                            if (state.generationPreviewTotalSteps > 0)
                              Text(
                                '${state.generationPreviewStep}/${state.generationPreviewTotalSteps}',
                                style: Theme.of(context).textTheme.labelMedium,
                              ),
                          ],
                        ),
                        const SizedBox(height: 7),
                        LinearProgressIndicator(
                          value: state.generationPreviewProgress > 0
                              ? state.generationPreviewProgress
                              : null,
                          minHeight: 5,
                          borderRadius: BorderRadius.circular(StudioRadii.pill),
                        ),
                      ],
                    ),
                  ),
                ),
              ),

          ],
        ),
      ),
    ),
    if (!state.busy) Padding(padding: const EdgeInsets.only(top: 8),
      child: Wrap(alignment: WrapAlignment.end, spacing: 8, runSpacing: 8, children: [
        FilledButton.tonalIcon(onPressed: onPick, icon: const Icon(Icons.image), label: Text(text.loadImage)),
        if (work != null) FilledButton.tonalIcon(onPressed: state.clearWorkbench,
          icon: const Icon(Icons.close), label: Text(text.switchToTextToImage)),
      ])),
    ]);
  }
}

class _TagSearchBox extends StatefulWidget {
  final void Function(String tag, bool negative) onInsert;
  const _TagSearchBox({required this.onInsert});

  @override
  State<_TagSearchBox> createState() => _TagSearchBoxState();
}

class _TagSearchBoxState extends State<_TagSearchBox> {
  final ctrl = TextEditingController();
  late final Future<List<CapsuleCategory>> taxonomy;
  List<TagSuggestion> tags = [];
  Timer? _debounce;
  int _searchRevision = 0;

  @override
  void initState() {
    super.initState();
    taxonomy = loadCapsuleTaxonomy();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchRevision++;
    ctrl.dispose();
    super.dispose();
  }

  void _onQueryChanged(String value) {
    _debounce?.cancel();
    // Bump revision immediately so any in-flight suggestion response returning
    // during the 180ms debounce window cannot overwrite the newer input state.
    final revision = ++_searchRevision;
    if (value.trim().isEmpty) {
      if (tags.isNotEmpty) {
        setState(() => tags = []);
      } else {
        setState(() {});
      }
      return;
    }
    setState(() {});
    _debounce = Timer(const Duration(milliseconds: 180), () {
      if (mounted && revision == _searchRevision) {
        unawaited(_search(value, revision: revision));
      }
    });
  }

  Future<void> _search(String value, {int? revision}) async {
    final activeRevision = revision ?? ++_searchRevision;
    if (value.trim().isEmpty) {
      if (mounted && activeRevision == _searchRevision) setState(() => tags = []);
      return;
    }
    try {
      final result = await context.read<AppState>().suggestTags(value);
      if (mounted && activeRevision == _searchRevision) {
        setState(() => tags = result);
      }
    } catch (_) {
      // Keep previous suggestions if autocomplete lookup fails transiently.
    }
  }

  Future<void> _openCapsules() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final categories = await taxonomy;
    if (!mounted) return;
    final text =
        generateScreenTextFor(context.read<AppState>().settings.language);
    if (categories.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(text.capsuleLoadFailed)),
      );
      return;
    }
    await showModalBottomSheet<void>(context: context, isScrollControlled:true, showDragHandle:true,
      builder: (context)=>CapsulePickerSheet(categories:categories,onPick:widget.onInsert));
  }

  @override
  Widget build(BuildContext context) {
    final language =
        context.select<AppState, String>((s) => s.settings.language);
    final text = generateScreenTextFor(language);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: ctrl,
              decoration: InputDecoration(
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: ctrl.text.isEmpty
                      ? null
                      : IconButton(
                          icon: const Icon(Icons.clear),
                          onPressed: () {
                            ctrl.clear();
                            _onQueryChanged('');
                          },
                        ),
                  labelText: text.tagSearchLabel,
                  hintText: text.tagSearchHint,
                  border: const OutlineInputBorder()),
              onChanged: _onQueryChanged,
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                OutlinedButton.icon(
                  onPressed: _openCapsules,
                  icon: const Icon(Icons.category_outlined),
                  label: Text(text.inspirationCapsules),
                ),
                OutlinedButton.icon(
                  onPressed: () async {
                    await openTagPackSelector(context);
                    if (mounted) await _search(ctrl.text);
                  },
                  icon: const Icon(Icons.download_for_offline_outlined),
                  label: Text(tagPackSelectorTitle(language)),
                ),
              ],
            ),
            if (tags.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: tags
                    .map((t) => ActionChip(
                        label: Text(
                          '${t.tag} · ${(t.localizedDescription ? t.description : localizedTagLabel(
                            language,
                            t.tag,
                            sourceLabel: t.description,
                          ))}',
                        ),
                        onPressed: () => widget.onInsert(t.tag, false)))
                    .toList(),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

// The same presets and committed dimension fields are used by generation and inpaint.
class GenerationSizeControls extends StatelessWidget {
  final bool imageToImage;
  const GenerationSizeControls({super.key, this.imageToImage = true});

  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final watched = context.watch<AppState>();
    final p = watched.params;
    final language = watched.settings.language;
    final text = generateScreenTextFor(language);
    String t(String key) => mobileUiTextFor(language, key);
    return Column(children: [
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: sizePresets.map((s) {
          final selected = p.width == s.width && p.height == s.height;
          return ChoiceChip(
              label: Text(localizedSizePresetLabel(
                  language, s.width, s.height, s.label)),
              selected: selected,
              onSelected: (_) {
                if (imageToImage && watched.workbenchImage != null) {
                  state.setI2ISizeMode('custom');
                }
                state.setParam((x) => (x
                  ..width = s.width
                  ..height = s.height));
              });
        }).toList(),
      ),
      const SizedBox(height: 10),
      CustomSizePresetsSection(
        currentWidth: p.width,
        currentHeight: p.height,
        language: language,
        presets: watched.settings.customSizePresets,
        onSelect: (width, height) {
          if (imageToImage && watched.workbenchImage != null) {
            state.setI2ISizeMode('custom');
          }
          state.setParam((x) => (x
            ..width = width
            ..height = height));
        },
        onSave: state.saveCustomSizePreset,
        onDelete: state.deleteCustomSizePreset,
      ),
      const SizedBox(height: 10),
      Row(
        children: [
          Expanded(
            child: _SyncedNumberField(
              key: const ValueKey("output-width"),
              label: text.width,
              value: p.width,
              commitOnly: true,
              normalize: (value) =>
                  snapNaiDimensionWithinArea(value, p.height, p.width),
              onChanged: (value) {
                if (imageToImage && watched.workbenchImage != null) {
                  state.setI2ISizeMode('custom');
                }
                state.setParam((x) => x.width = value);
              },
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: _SyncedNumberField(
              key: const ValueKey("output-height"),
              label: text.height,
              value: p.height,
              commitOnly: true,
              normalize: (value) =>
                  snapNaiDimensionWithinArea(value, p.width, p.height),
              onChanged: (value) {
                if (imageToImage && watched.workbenchImage != null) {
                  state.setI2ISizeMode('custom');
                }
                state.setParam((x) => x.height = value);
              },
            ),
          ),
        ],
      ),
      const SizedBox(height: 4),
      Align(
        alignment: Alignment.centerLeft,
        child: Text(
          t('size.commitHint'),
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ),
    ]);
  }
}

class _ParamControls extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final state = context.read<AppState>();
    final watched = context.watch<AppState>();
    final p = watched.params;
    final language = watched.settings.language;
    final text = generateScreenTextFor(language);
    String t(String key) => mobileUiTextFor(language, key);
    final mode = p.model == 'nai-diffusion-furry-3'
        ? 'furry'
        : watched.settings.modelMode;
    final visibleModels = naiModels
        .where((model) => mode == 'furry'
            ? model.value == 'nai-diffusion-furry-3' ||
                model.value.startsWith('nai-diffusion-4') ||
                model.value.startsWith('nai-diffusion-5')
            : model.value != 'nai-diffusion-furry-3')
        .toList();
    return Column(
      children: [
        SegmentedButton<String>(
          segments: [
            ButtonSegment(
              value: 'anime',
              icon: const Icon(Icons.face_outlined),
              label: Text(text.animeMode),
            ),
            ButtonSegment(
              value: 'furry',
              icon: const Icon(Icons.pets_outlined),
              label: Text(text.furryMode),
            ),
          ],
          selected: {mode},
          onSelectionChanged: (selection) async {
            final next = selection.first;
            await state.setSettings((settings) => settings.modelMode = next);
            state.setParam((params) {
              final supportsFurry = params.model == 'nai-diffusion-furry-3' ||
                  params.model.startsWith('nai-diffusion-4') ||
                  params.model.startsWith('nai-diffusion-5');
              final supportsAnime = params.model != 'nai-diffusion-furry-3';
              if ((next == 'furry' && !supportsFurry) ||
                  (next == 'anime' && !supportsAnime)) {
                params.model = 'nai-diffusion-5-full';
              }
            });
          },
        ),
        const SizedBox(height: 12),
        StudioDropdownButtonFormField<String>(
          value: p.model,
          decoration: InputDecoration(
              labelText: text.model, border: const OutlineInputBorder()),
          isExpanded: true,
          items: visibleModels
              .map((m) => DropdownMenuItem(
                  value: m.value,
                  child: Text(
                      localizedNaiOptionLabel(language, m.value, m.label),
                      overflow: TextOverflow.ellipsis)))
              .toList(),
          onChanged: (v) =>
              v == null ? null : state.setParam((x) => x.model = v),
        ),
        const SizedBox(height: 12),
        EffortControl(model: p.model, value: p.effort, language: language, onChanged: (value) => state.setParam((x) => x.effort = value)),
        if (state.mediumPreciseWarning case final warning?) Text(warning),
        const GenerationSizeControls(),
        const SizedBox(height: 12),
        if (!p.isMediumEffort) StudioDropdownButtonFormField<String>(
          value: p.isMediumEffort ? 'k_euler_ancestral' : p.sampler,
          decoration: InputDecoration(
              labelText: text.sampler, border: const OutlineInputBorder()),
          isExpanded: true,
          items: naiSamplers
              .map((s) => DropdownMenuItem(
                  value: s.value,
                  child: Text(
                      localizedNaiOptionLabel(language, s.value, s.label))))
              .toList(),
          onChanged: (v) =>
              v == null || p.isMediumEffort ? null : state.setParam((x) => x.sampler = v),
        ),
        if (!p.isMediumEffort) _Slider(
            label: 'Steps',
            value: p.isMediumEffort ? 14 : p.steps.toDouble(),
            min: 1,
            max: 50,
            divisions: 49,
            onChanged: (v) { if (!p.isMediumEffort) state.setParamTransient((x) => x.steps = v.round()); },
            onChangeEnd: (_) => state.flushParamPersistence(),
            display: '${p.isMediumEffort ? 14 : p.steps}'),
        _Slider(
            label: 'CFG Scale',
            value: p.cfgScale,
            min: 1,
            max: 10,
            divisions: 45,
            onChanged: (v) => state.setParamTransient(
                (x) => x.cfgScale = double.parse(v.toStringAsFixed(1))),
            onChangeEnd: (_) => state.flushParamPersistence(),
            display: p.cfgScale.toStringAsFixed(1)),
        if (!p.isMediumEffort) _Slider(
            label: 'CFG Rescale',
            value: p.isMediumEffort ? 0 : p.cfgRescale,
            min: 0,
            max: 1,
            divisions: 100,
            onChanged: (v) => state.setParamTransient(
                (x) { if (!p.isMediumEffort) x.cfgRescale = double.parse(v.toStringAsFixed(2)); }),
            onChangeEnd: (_) => state.flushParamPersistence(),
            display: p.cfgRescale.toStringAsFixed(2)),
        if (p.supportsNoiseScheduleControl) ...[
          const SizedBox(height: 6),
          StudioDropdownButtonFormField<String>(
            value: p.noiseSchedule,
            isExpanded: true,
            decoration: InputDecoration(
                labelText: text.noiseSchedule,
                border: const OutlineInputBorder()),
            items: naiNoiseSchedules
                .map((option) => DropdownMenuItem(
                      value: option.value,
                      child: Text(localizedNaiOptionLabel(
                          language, option.value, option.label)),
                    ))
                .toList(),
            onChanged: (value) => value == null
                ? null
                : state.setParam((x) => x.noiseSchedule = value),
          ),
        ],
        const SizedBox(height: 10),
        if (!p.isMediumEffort) StudioDropdownButtonFormField<int>(
          value: p.isMediumEffort ? 0 : p.ucPreset,
          isExpanded: true,
          decoration: InputDecoration(
              labelText: text.ucPreset, border: const OutlineInputBorder()),
          items: ucPresets
              .map((option) => DropdownMenuItem(
                    value: int.parse(option.value),
                    child: Text(localizedNaiOptionLabel(
                        language, option.value, option.label)),
                  ))
              .toList(),
          onChanged: (value) =>
              value == null || p.isMediumEffort ? null : state.setParam((x) => x.ucPreset = value),
        ),
        const SizedBox(height: 10),
        SegmentedButton<String>(
          segments: [
            ButtonSegment(
                value: 'random',
                icon: const Icon(Icons.casino_outlined),
                label: Text(text.randomSeed)),
            ButtonSegment(
                value: 'fixed',
                icon: const Icon(Icons.push_pin_outlined),
                label: Text(text.fixedSeed)),
          ],
          selected: {p.seedMode},
          onSelectionChanged: (selection) => state.setParam((x) {
            x.seedMode = selection.first;
            // Roll a fresh seed instead of always landing on 1 — matches
            // desktop and this screen's own "randomize" button below.
            if (x.seedMode == 'fixed' && x.seed <= 0) {
              x.seed = Random.secure().nextInt(0x100000000 - 1) + 1;
            }
          }),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            if (p.seedMode == 'fixed')
              Expanded(
                child: _SyncedNumberField(
                  label: 'Seed',
                  value: p.seed,
                  onChanged: (value) => state.setParam((x) {
                    x.seed = value.clamp(1, 0xffffffff);
                    x.seedMode = 'fixed';
                  }),
                ),
              ),
            if (p.seedMode == 'fixed')
              IconButton(
                tooltip: text.fixedSeedTooltip,
                onPressed: () => state.setParam(
                  (x) => x.seed = Random.secure().nextInt(0x100000000 - 1) + 1,
                ),
                icon: const Icon(Icons.casino_outlined),
              ),
            if (p.seedMode == 'fixed') const SizedBox(width: 12),
            Expanded(
              child: _SyncedNumberField(
                label: text.batch,
                value: context.watch<AppState>().batchCount,
                onChanged: state.setBatchCount,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        _SyncedNumberField(
          label: text.batchInterval,
          value: state.batchIntervalSeconds,
          onChanged: state.setBatchIntervalSeconds,
          commitOnly: true,
          normalize: (value) => value.clamp(0, 3600),
          helperText: text.batchIntervalHint,
        ),
        const SizedBox(height: 10),
        QualityPresetControl(
          language: language,
          model: p.model,
          value: p.qualityPreset,
          transparentBackground: p.transparentBackground,
          onChanged: (value) => state.setParam((x) {
            x
              ..qualityPreset = value
              ..qualityToggle = value != 'none';
          }),
          onTransparentChanged: (value) => state.setParam(
            (x) => x.transparentBackground = value,
          ),
        ),
        if (p.isV5)
          SwitchListTile(contentPadding: EdgeInsets.zero, title: Text(t('quality.quotedText')),
            value: p.autoAppendQuotedText,
            onChanged: (v) => state.setParam((x) => x.autoAppendQuotedText = v)),
        if (p.supportsVariety)
          SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(text.variety),
              value: p.variety,
              onChanged: (v) => state.setParam((x) => x.variety = v)),
        if (!p.isV4Plus) ...[
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(t('generate.smea')),
            value: p.smea,
            onChanged: (value) => state.setParam((x) {
              x.smea = value;
              if (!value) x.smeaDyn = false;
            }),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(t('generate.smeaDyn')),
            value: p.smeaDyn,
            onChanged: p.smea
                ? (value) => state.setParam((x) => x.smeaDyn = value)
                : null,
          ),
        ],
      ],
    );
  }
}

class _I2IControls extends StatelessWidget {
  final VoidCallback? onReplaceImage;
  const _I2IControls({this.onReplaceImage});

  static String _clearLabel(String language) => switch (language) {
        'zh-TW' => '移除參考圖 · 切回文生圖',
        'en-US' => 'Remove · Text to Image',
        'ja-JP' => '画像を削除・テキスト生成へ',
        'ko-KR' => '이미지 제거 · 텍스트 생성',
        _ => '移除参考图 · 切回文生图',
      };

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final text = generateScreenTextFor(s.settings.language);
    String t(String key) => mobileUiTextFor(s.settings.language, key);
    final source = s.i2iInputImage;
    final output = s.i2iOutputSize;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          children: [
            Align(
                alignment: Alignment.centerLeft,
                child: Text(text.i2iParams,
                    style: const TextStyle(fontWeight: FontWeight.bold))),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              segments: [
                ButtonSegment(
                  value: 'adaptive',
                  icon: const Icon(Icons.auto_fix_high_outlined),
                  label: Text(t('i2i.sizeAdaptive')),
                ),
                ButtonSegment(
                  value: 'custom',
                  icon: const Icon(Icons.aspect_ratio_outlined),
                  label: Text(t('i2i.sizeCustom')),
                ),
              ],
              selected: {s.i2iSizeMode},
              onSelectionChanged: (selection) =>
                  s.setI2ISizeMode(selection.first),
            ),
            if (source != null) ...[
              const SizedBox(height: 6),
              Row(children: [
                SizedBox.square(dimension: 48, child: imageFile(File(source.filePath),
                    fit: BoxFit.contain, cacheWidth: 120,
                    errorBuilder: (_, __, ___) => const Icon(Icons.broken_image_outlined))),
                const SizedBox(width: 8),
                Expanded(child: Text(
                  s.i2iSizeMode == 'adaptive'
                      ? mobileUiFormatFor(
                          s.settings.language,
                          'i2i.sizeAdaptivePath',
                          {
                            'source': '${source.width}×${source.height}',
                            'output': '${output.$1}×${output.$2}',
                          },
                        )
                      : mobileUiFormatFor(
                          s.settings.language,
                          'i2i.sizeCustomPath',
                          {'output': '${output.$1}×${output.$2}'},
                        ),
                  style: Theme.of(context).textTheme.bodySmall,
                )),
              ]),
              const SizedBox(height: 8),
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    if (onReplaceImage != null)
                      OutlinedButton.icon(
                        key: const ValueKey('i2i-replace-workbench'),
                        onPressed: s.busy ? null : onReplaceImage,
                        icon: const Icon(Icons.image_outlined, size: 18),
                        label: Text(text.loadImage),
                      ),
                    FilledButton.tonalIcon(
                      key: const ValueKey('i2i-clear-workbench'),
                      onPressed: s.busy ? null : s.clearWorkbench,
                      icon: const Icon(Icons.delete_outline, size: 18),
                      label: Text(_clearLabel(s.settings.language)),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerLeft,
              child: Text('生成后下次重绘使用',
                  style: Theme.of(context).textTheme.labelLarge),
            ),
            const SizedBox(height: 6),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(
                    value: 'original',
                    icon: Icon(Icons.push_pin_outlined),
                    label: Text('始终使用原图')),
                ButtonSegment(
                    value: 'latest',
                    icon: Icon(Icons.update),
                    label: Text('使用最新结果')),
              ],
              selected: {s.i2iSourceMode},
              onSelectionChanged: (selection) =>
                  s.setI2ISourceMode(selection.first),
            ),
            const SizedBox(height: 4),
            const AutomaticComparisonControl(surface:'generate:i2i'),
            _Slider(
                label: text.strength,
                value: s.i2i.strength,
                min: 0,
                max: 1,
                divisions: 20,
                display: s.i2i.strength.toStringAsFixed(2),
                onChanged: (v) {
                  s.i2i.strength = v;
                  s.markChanged();
                }),
            const SizedBox(height: 8),
            _SyncedNumberField(
              label: text.extraNoiseSeed,
              value: s.i2i.extraNoiseSeed,
              onChanged: (value) {
                s.i2i.extraNoiseSeed = value.clamp(0, 2147483647);
                s.markChanged();
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _OutputControls extends StatelessWidget {
  Future<void> _createGroup(BuildContext context, AppState state) async {
    final controller = TextEditingController();
    final language = state.settings.language;
    final name = await showManagedDialog<String>(
      context: context,
      disposables: [controller],
      builder: (dialogContext) => AlertDialog(
        title: Text(mobileUiTextFor(language, 'gallery.createGroup')),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: InputDecoration(
            labelText: mobileUiTextFor(language, 'gallery.groupName'),
            border: const OutlineInputBorder(),
          ),
          onSubmitted: (value) => Navigator.pop(dialogContext, value),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(mobileUiTextFor(language, 'common.cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, controller.text),
            child: Text(mobileUiTextFor(language, 'common.create')),
          ),
        ],
      ),
    );
    if (name != null && name.trim().isNotEmpty) {
      await state.createGenerationGroup(name);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final text = generateScreenTextFor(state.settings.language);
    final streamText = _streamPreviewText(state.settings.language);
    final selectedExists = state.generationGroupId.isEmpty ||
        state.groups.any((group) => group.id == state.generationGroupId);
    final selected = selectedExists ? state.generationGroupId : '';
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(text.output,
                style: const TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 10),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              secondary: const Icon(Icons.live_tv_outlined),
              title: Text(streamText.title),
              subtitle: Text(streamText.subtitle),
              value: state.settings.streamPreviewEnabled,
              onChanged: state.busy
                  ? null
                  : (value) => state.setSettings(
                        (settings) => settings.streamPreviewEnabled = value,
                      ),
            ),
            const SizedBox(height: 4),
            TextFormField(
              initialValue: state.params.fileNamePrefix,
              decoration: InputDecoration(
                labelText: text.imagePrefix,
                border: const OutlineInputBorder(),
              ),
              onChanged: (value) =>
                  state.setParam((params) => params.fileNamePrefix = value),
            ),
            const SizedBox(height: 10),
            StudioDropdownButtonFormField<String>(
              value: selected,
              isExpanded: true,
              decoration: InputDecoration(
                labelText: text.historyGroup,
                border: const OutlineInputBorder(),
              ),
              items: [
                DropdownMenuItem(value: '', child: Text(text.ungrouped)),
                ...state.groups.map(
                  (group) => DropdownMenuItem(
                    value: group.id,
                    child: Text(group.name, overflow: TextOverflow.ellipsis),
                  ),
                ),
              ],
              onChanged: (value) {
                state.setGenerationGroup(value ?? '');
              },
            ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: () => _createGroup(context, state),
              icon: const Icon(Icons.create_new_folder_outlined),
              label: Text(mobileUiTextFor(
                  state.settings.language, 'gallery.createGroup')),
            ),
          ],
        ),
      ),
    );
  }
}

class _SyncedNumberField extends StatefulWidget {
  final String label;
  final int value;
  final ValueChanged<int> onChanged;
  final bool commitOnly;
  final int Function(int value)? normalize;
  final String? helperText;

  const _SyncedNumberField({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
    this.commitOnly = false,
    this.normalize,
    this.helperText,
  });

  @override
  State<_SyncedNumberField> createState() => _SyncedNumberFieldState();
}

class _SyncedNumberFieldState extends State<_SyncedNumberField> {
  late final TextEditingController controller;
  late final FocusNode focusNode;

  @override
  void initState() {
    super.initState();
    controller = TextEditingController(text: '${widget.value}');
    focusNode = FocusNode()..addListener(_finishAfterEditing);
  }

  @override
  void didUpdateWidget(covariant _SyncedNumberField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!focusNode.hasFocus && controller.text != '${widget.value}') {
      controller.text = '${widget.value}';
    }
  }

  void _finishAfterEditing() {
    if (focusNode.hasFocus) return;
    if (widget.commitOnly) {
      final parsed = int.tryParse(controller.text);
      if (parsed != null) {
        final next = widget.normalize?.call(parsed) ?? parsed;
        controller.text = '$next';
        if (next != widget.value) widget.onChanged(next);
        return;
      }
    }
    if (controller.text != '${widget.value}') {
      controller.text = '${widget.value}';
    }
  }

  @override
  void dispose() {
    focusNode
      ..removeListener(_finishAfterEditing)
      ..dispose();
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => TextField(
        controller: controller,
        focusNode: focusNode,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(
          labelText: widget.label,
          helperText: widget.helperText,
          border: const OutlineInputBorder(),
        ),
        onChanged: (raw) {
          if (widget.commitOnly) return;
          final value = int.tryParse(raw);
          if (value != null) widget.onChanged(value);
        },
        onSubmitted: (_) => focusNode.unfocus(),
      );
}

/// Same role editor as the generation page, including full-screen prompts and positions.
class WorkbenchCharacterEditor extends StatelessWidget {
  const WorkbenchCharacterEditor({super.key});
  @override
  Widget build(BuildContext context) => const _CharacterPrompts(useGenerationInput: false);
}

class _CharacterPrompts extends StatefulWidget {
  const _CharacterPrompts({this.useGenerationInput=true});
  final bool useGenerationInput;
  @override
  State<_CharacterPrompts> createState() => _CharacterPromptsState();
}

class _CharacterPromptsState extends State<_CharacterPrompts> {
  List<CharCaptionItem>? orderBefore;
  List<CharCaptionItem>? slots;
  void reorder(AppState s, int from, int to) {
    final items = s.extras.charCaptions;
    final next = reorderCharacters(items, from, to);
    if (identical(items, next)) return;
    orderBefore ??= [...items];
    slots ??= items.map((c) => CharCaptionItem.fromJson(c.toJson())).toList();
    s.extras.charCaptions = next;
    s.markCharacterChanged();
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final language = s.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                    child: Text(t('generate.characterPrompts'),
                        style: const TextStyle(fontWeight: FontWeight.bold))),
                TextButton.icon(
                    onPressed: s.addCharacter,
                    icon: const Icon(Icons.add),
                    label: Text(t('common.add'))),
              ],
            ),
            if (s.extras.charCaptions.isNotEmpty) ...[
              const SizedBox(height: 8),
              _CharacterPositionEditor(source: widget.useGenerationInput ? s.i2iInputImage : null),
            ],
            Align(alignment: AlignmentDirectional.centerStart, child: TextButton.icon(
              key: const ValueKey('mobile-role-bulk'), icon: const Icon(Icons.playlist_add),
              onPressed: slots != null || s.params.maxCharacterPrompts < 1 ? null : () =>
                showDialog<void>(context: context, builder: (_) => const MobileRoleBulkDialog()),
              label: Text(mobileBulkLabels(language)[0]))),
            const CharacterPresetBar(),
            if (slots != null)
              Wrap(
                  spacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(characterEditLabels(language)[3]),
                    TextButton(
                        onPressed: () {
                          final items = s.extras.charCaptions;
                          if (items.length == slots!.length &&
                              items.every((c) => orderBefore!.contains(c))) {
                            for (var i = 0; i < items.length; i++) {
                              items[i].x = slots![i].x;
                              items[i].y = slots![i].y;
                              items[i].useCoords = slots![i].useCoords;
                            }
                            s.markCharacterChanged();
                          }
                          setState(() {
                            slots = null;
                            orderBefore = null;
                          });
                        },
                        child: Text(characterEditLabels(language)[1])),
                    TextButton(
                        onPressed: () => setState(() {
                              slots = null;
                              orderBefore = null;
                            }),
                        child: Text(characterEditLabels(language)[2])),
                  ]),
            CharacterReorderList(
              key: const ValueKey("character-sort-list"),
              count: s.extras.charCaptions.length,
              keyFor: (i) => ObjectKey(s.extras.charCaptions[i]),
              onReorder: (from, to) => reorder(s, from, to),
              itemBuilder: (context, i, fold, handle) => _CharCard(
                  key: ObjectKey(s.extras.charCaptions[i]),
                  index: i,
                  forceCollapsed: fold,
                  dragHandle: handle),
              dragLabel: characterEditLabels(language)[0],
            ),
          ],
        ),
      ),
    );
  }
}

class _CharacterPositionEditor extends StatefulWidget {
  const _CharacterPositionEditor({required this.source});
  final WorkingImage? source;
  @override
  State<_CharacterPositionEditor> createState() =>
      _CharacterPositionEditorState();
}

class _CharacterPositionEditorState extends State<_CharacterPositionEditor> {
  final Map<CharCaptionItem, Offset> draft = {};

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final language = state.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final captions = state.extras.charCaptions;
    final custom = captions.any((caption) => caption.useCoords);
    final source = widget.source;
    final size = source == null ? (state.params.width, state.params.height) : state.i2iOutputSize;
    final ratio = max(1, size.$1) / max(1, size.$2);

    void setMode(bool enabled) {
      for (final caption in captions) {
        caption.useCoords = enabled;
      }
      state.markCharacterChanged();
    }

    return DecoratedBox(
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: Theme.of(context).colorScheme.outlineVariant,
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(t('generate.positionMode'),
                style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 2),
            Text(t('generate.positionHint'),
                style: Theme.of(context).textTheme.bodySmall),
            const SizedBox(height: 10),
            SegmentedButton<bool>(
              segments: [
                ButtonSegment(
                  value: false,
                  icon: const Icon(Icons.auto_awesome_outlined),
                  label: Text(t('generate.positionAiChoice')),
                ),
                ButtonSegment(
                  value: true,
                  icon: const Icon(Icons.open_with),
                  label: Text(t('generate.positionCustom')),
                ),
              ],
              selected: {custom},
              showSelectedIcon: false,
              onSelectionChanged: (selection) => setMode(selection.first),
            ),
            StudioCollapse(
                open: custom,
                child: Column(children: [
                  const SizedBox(height: 12),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final maxCanvasHeight = min(
                        420.0,
                        MediaQuery.sizeOf(context).height * 0.45,
                      );
                      final canvasWidth = min(
                        constraints.maxWidth,
                        maxCanvasHeight * ratio,
                      );
                      final canvasHeight = canvasWidth / ratio;
                      return Center(
                        child: Container(
                          key: const ValueKey('character-position-canvas'),
                          width: canvasWidth,
                          height: canvasHeight,
                          clipBehavior: Clip.hardEdge,
                          decoration: BoxDecoration(
                            color: const Color(0xFF090B18),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          foregroundDecoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: Colors.white24),
                          ),
                          child: Stack(
                            clipBehavior: Clip.none,
                            children: [
                              if (custom && source != null)
                                Positioned.fill(child: IgnorePointer(child: ExcludeSemantics(child: Opacity(
                                  opacity: 0.55,
                                  child: imageFile(File(source.filePath),
                                    key: ValueKey('character-source:${source.filePath}'),
                                    fit: BoxFit.fill,
                                    cacheWidth: (canvasWidth * MediaQuery.devicePixelRatioOf(context)).ceil().clamp(1, 2048).toInt(),
                                    errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                                  ),
                                )))),
                              const Positioned.fill(
                                child: IgnorePointer(
                                  child: CustomPaint(
                                    painter: _CharacterPositionGridPainter(),
                                  ),
                                ),
                              ),
                              for (var index = 0;
                                  index < captions.length;
                                  index++)
                                if (captions[index].enabled) Positioned(
                                  left: ((draft[captions[index]]?.dx ??
                                              (captions[index].useCoords
                                                  ? captions[index].x
                                                  : 0.5)) *
                                          canvasWidth) -
                                      22,
                                  top: ((draft[captions[index]]?.dy ??
                                              (captions[index].useCoords
                                                  ? captions[index].y
                                                  : 0.5)) *
                                          canvasHeight) -
                                      22,
                                  width: 44,
                                  height: 44,
                                  child: Semantics(
                                    label: mobileUiFormatFor(
                                      language,
                                      'generate.positionMarker',
                                      {'index': index + 1},
                                    ),
                                    button: true,
                                    child: RawGestureDetector(
                                      key: ValueKey(
                                          'character-position-marker-$index'),
                                      behavior: HitTestBehavior.opaque,
                                      // Win the gesture arena immediately inside a
                                      // marker. The raw listener still receives the
                                      // exact deltas, while the parent ListView is
                                      // prevented from scrolling during placement.
                                      gestures: {
                                        EagerGestureRecognizer:
                                            GestureRecognizerFactoryWithHandlers<
                                                EagerGestureRecognizer>(
                                          EagerGestureRecognizer.new,
                                          (_) {},
                                        ),
                                      },
                                      child: Listener(
                                        behavior: HitTestBehavior.opaque,
                                        onPointerDown: (_) {
                                          final c = captions[index];
                                          draft[c] = Offset(c.x, c.y);
                                        },
                                        onPointerMove: (event) {
                                          final c = captions[index],
                                              p = draft[c];
                                          if (p == null) return;
                                          setState(() => draft[c] = Offset(
                                              (p.dx +
                                                      event.delta.dx /
                                                          canvasWidth)
                                                  .clamp(0.0, 1.0)
                                                  .toDouble(),
                                              (p.dy +
                                                      event.delta.dy /
                                                          canvasHeight)
                                                  .clamp(0.0, 1.0)
                                                  .toDouble()));
                                        },
                                        onPointerUp: (_) {
                                          final c = captions[index],
                                              p = draft.remove(c);
                                          if (p == null) return;
                                          c.x = p.dx;
                                          c.y = p.dy;
                                          c.useCoords = true;
                                          state.markCharacterChanged();
                                          setState(() {});
                                        },
                                        onPointerCancel: (_) => setState(() =>
                                            draft.remove(captions[index])),
                                        child: Center(
                                          child: Container(
                                            width: 34,
                                            height: 34,
                                            alignment: Alignment.center,
                                            decoration: BoxDecoration(
                                              color: Theme.of(context)
                                                  .colorScheme
                                                  .primary,
                                              shape: BoxShape.circle,
                                              border: Border.all(
                                                color: Colors.white,
                                                width: 3,
                                              ),
                                              boxShadow: const [
                                                BoxShadow(
                                                  color: Colors.black45,
                                                  blurRadius: 8,
                                                  offset: Offset(0, 3),
                                                ),
                                              ],
                                            ),
                                            child: Text(
                                              '${index + 1}',
                                              style: const TextStyle(
                                                color: Colors.white,
                                                fontWeight: FontWeight.w800,
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ])),
          ],
        ),
      ),
    );
  }
}

class _CharacterPositionGridPainter extends CustomPainter {
  const _CharacterPositionGridPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = Colors.white.withOpacity(0.09)
      ..strokeWidth = 1;
    for (final fraction in const [1 / 3, 2 / 3]) {
      canvas.drawLine(
        Offset(size.width * fraction, 0),
        Offset(size.width * fraction, size.height),
        paint,
      );
      canvas.drawLine(
        Offset(0, size.height * fraction),
        Offset(size.width, size.height * fraction),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _CharacterPositionGridPainter oldDelegate) =>
      false;
}

class _ReferenceControls extends StatelessWidget {
  Future<void> _importVibes(BuildContext context) async {
    final state = context.read<AppState>();
    try {
      final selected = await FilePicker.platform.pickFiles(
          type: FileType.custom,
          allowedExtensions: ['json', 'naiv4vibe', 'naiv4vibebundle']);
      final path = selected?.files.single.path;
      if (path == null || !context.mounted) return;
      final file = File(path);
      if (await file.length() > 50 * 1024 * 1024) {
        throw const FormatException('Vibe file exceeds 50 MB.');
      }
      final text = await file.readAsString();
      if (!context.mounted) return;
      final error = state.importVibeFile(text);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(error ?? vibeFileLabels(state.settings.language)[3])));
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(error.toString())));
      }
    }
  }

  Future<void> _exportVibes(BuildContext context) async {
    try {
      final text = exportVibeFile(context.read<AppState>().extras.vibeImages);
      await shareFilesSafely([
        XFile.fromData(Uint8List.fromList(utf8.encode(text)),
            mimeType: 'application/json', name: 'vibes.naiv4vibebundle')
      ],
          context: context,
          fileNameOverrides: [
            'vibes.naiv4vibebundle'
          ]);
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(error.toString())));
      }
    }
  }

  Future<void> _pick(BuildContext context, {required bool precise}) async {
    final picked = await ImagePicker()
        .pickImage(source: ImageSource.gallery, imageQuality: 100);
    if (picked == null || !context.mounted) return;
    final state = context.read<AppState>();
    final error = precise
        ? await state.addPreciseReference(picked.path)
        : await state.addVibeImage(picked.path);
    if (error != null && context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(error)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final language = state.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final extras = state.extras;
    return Card(
      child: ExpansionTile(
        leading: const Icon(Icons.auto_awesome_motion_outlined),
        title: Text(t('generate.referenceImages')),
        subtitle: Text(
          mobileUiFormatFor(language, 'generate.referenceSubtitle', {
            'vibe': extras.vibeImages.length,
            'precise': extras.preciseReferences.length
          }),
        ),
        childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        children: [
          ListTile(
            key: const ValueKey('reference-preset-library-open'),
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.collections_bookmark_outlined),
            title: Text(t('referencePresets.title')),
            subtitle: Text(t('referencePresets.subtitle')),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => showReferencePresetLibrary(context),
          ),
          const Divider(height: 20),
          Align(
            alignment: Alignment.centerLeft,
            child: Text(t('generate.vibeTransfer'),
                style: const TextStyle(fontWeight: FontWeight.bold)),
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: Text(t('generate.vibeHint')),
          ),
          if (!state.params.supportsVibeTransfer)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.info_outline),
              title: Text(t('generate.vibeUnsupportedV5')),
              subtitle: Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  onPressed: () => state.setParam((p) => p.model = p.v45VibeModel),
                  child: Text(t('generate.switchVibeModel')),
                ),
              ),
            ),
          Wrap(spacing: 8, children: [
            OutlinedButton(
                onPressed: () => _importVibes(context),
                child: Text(vibeFileLabels(language)[0])),
            OutlinedButton(
                onPressed: extras.vibeImages.isEmpty
                    ? null
                    : () => _exportVibes(context),
                child: Text(vibeFileLabels(language)[1])),
          ]),
          for (var index = 0; index < extras.vibeImages.length; index++)
            _VibeReferenceRow(index: index),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              onPressed: state.params.supportsVibeTransfer
                  ? () => _pick(context, precise: false)
                  : null,
              icon: const Icon(Icons.add_photo_alternate_outlined),
              label: Text(t('generate.addVibe')),
            ),
          ),
          const Divider(height: 28),
          Align(
            alignment: Alignment.centerLeft,
            child: Text(t('generate.preciseReference'),
                style: const TextStyle(fontWeight: FontWeight.bold)),
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: Text(
              t('generate.preciseHint'),
            ),
          ),
          if (!state.params.supportsPreciseReference)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.warning_amber_rounded),
              title: Text(t('generate.preciseUnsupportedTitle')),
              subtitle: Text(state.params.isMediumEffort ? runtimeTextFor(state.settings.language, 'error.preciseMedium') : t('generate.preciseUnsupportedSubtitle')),
            ),
          for (var index = 0; index < extras.preciseReferences.length; index++)
            _PreciseReferenceRow(index: index),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              onPressed: state.params.supportsPreciseReference
                  ? () => _pick(context, precise: true)
                  : null,
              icon: const Icon(Icons.person_search_outlined),
              label: Text(t('generate.addPrecise')),
            ),
          ),
        ],
      ),
    );
  }
}

class _ReferenceThumbnail extends StatelessWidget {
  final String path;
  static const double dimension = 64;
  const _ReferenceThumbnail({required this.path});

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(dimension > 80 ? 12 : 6),
        child: SizedBox.square(
          dimension: dimension,
          child: path.startsWith('asset:')
              ? Image.asset(
                  path.substring(6),
                  fit: BoxFit.contain,
                  cacheWidth: (dimension * 2.5).round(),
                  filterQuality: FilterQuality.low,
                )
              : path.isNotEmpty && ImageFiles.keepVisible(path)
                  ? imageFile(
                      File(path),
                      fit: BoxFit.contain,
                      cacheWidth: (dimension * 2.5).round(),
                      filterQuality: FilterQuality.low,
                    )
                  : const ColoredBox(
                      color: Colors.black12,
                      child: Icon(Icons.broken_image_outlined),
                    ),
        ),
      );
}

class _VibeReferenceRow extends StatelessWidget {
  final int index;
  const _VibeReferenceRow({required this.index});

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final language = state.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final item = state.extras.vibeImages[index];
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          item.base64.isEmpty
              ? SizedBox(width: 64, child: Text(vibeFileLabels(language)[2]))
              : item.sourcePath.isEmpty
                  ? Builder(builder: (_) {
                      final decoded =
                          MemoryImageBytesCache.decodeBase64(item.base64);
                      if (decoded == null) {
                        return const SizedBox(
                            width: 64,
                            height: 64,
                            child: Icon(Icons.broken_image_outlined));
                      }
                      return Image.memory(decoded,
                          width: 64,
                          height: 64,
                          cacheWidth: 160,
                          filterQuality: FilterQuality.low,
                          gaplessPlayback: true,
                          fit: BoxFit.contain,
                          errorBuilder: (_, __, ___) =>
                              const Icon(Icons.broken_image_outlined));
                    })
                  : _ReferenceThumbnail(path: item.sourcePath),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              children: [
                if (item.encodings.isNotEmpty)
                  Text(item.encodings.map((e) => e.model).toSet().join(', ')),
                if (item.base64.isEmpty &&
                    item.matchingEncoding(state.params.model) == null)
                  Text(
                      '${vibeFileLabels(language)[2]}: ${item.encodings.map((e) => '${e.model} (${e.infoExtracted})').toSet().join(', ')}',
                      style: TextStyle(
                          color: Theme.of(context).colorScheme.error)),
                if (item.base64.isEmpty)
                  Text('${t('generate.infoExtracted')}: ${item.infoExtracted}')
                else
                  _Slider(
                    label: t('generate.infoExtracted'),
                    help: t('generate.infoExtractedHelp'),
                    value: item.infoExtracted,
                    min: 0,
                    max: 1,
                    divisions: 100,
                    display: item.infoExtracted.toStringAsFixed(2),
                    onChanged: (value) =>
                        state.updateVibeImage(index, infoExtracted: value),
                  ),
                _Slider(
                  label: t('generate.referenceStrength'),
                  help: t('generate.vibeStrengthHelp'),
                  value: item.strength,
                  min: 0,
                  max: 1,
                  divisions: 100,
                  display: item.strength.toStringAsFixed(2),
                  onChanged: (value) =>
                      state.updateVibeImage(index, strength: value),
                ),
              ],
            ),
          ),
          Column(
            children: [
              if (item.sourcePath.isNotEmpty && item.encodings.isEmpty)
                IconButton(
                  tooltip: t('referencePresets.save'),
                  onPressed:
                      item.sourcePath.isEmpty || item.encodings.isNotEmpty
                          ? null
                          : () => _saveReferencePreset(
                                context,
                                kind: ReferencePresetKind.vibe,
                                index: index,
                              ),
                  icon: const Icon(Icons.bookmark_add_outlined),
                ),
              IconButton(
                tooltip: t('common.remove'),
                onPressed: () => state.removeVibeImage(index),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _PreciseReferenceRow extends StatelessWidget {
  final int index;
  const _PreciseReferenceRow({required this.index});

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final language = state.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final item = state.extras.preciseReferences[index];
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _ReferenceThumbnail(path: item.sourcePath),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                StudioDropdownButtonFormField<String>(
                  value: switch (item.type) {
                    'character_mainoutfit' => 'character',
                    'character&style_anyoutfit' => 'character&style',
                    _ => item.type,
                  },
                  isExpanded: true,
                  decoration: InputDecoration(
                    labelText: t('generate.referenceType'),
                    border: const OutlineInputBorder(),
                  ),
                  items: [
                    DropdownMenuItem(
                        value: 'character',
                        child: Text(t('generate.refType.character'))),
                    DropdownMenuItem(
                        value: 'style',
                        child: Text(t('generate.refType.style'))),
                    DropdownMenuItem(
                        value: 'character&style',
                        child: Text(t('generate.refType.both'))),
                    if (state.params.isV5 || item.type == 'costume')
                      DropdownMenuItem(value: 'costume', child: Text(t('generate.refType.costume'))),
                  ],
                  onChanged: (value) => value == null
                      ? null
                      : state.updatePreciseReference(index, type: value),
                ),
                const SizedBox(height: 5),
                Text(
                  t('generate.referenceTypeHelp'),
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                        height: 1.35,
                      ),
                ),
                if (state.params.isV5 && item.type.startsWith('character'))
                  SwitchListTile(
                    title: Text(t('generate.refType.preferSameOutfit')),
                    value: item.type == 'character_mainoutfit' || item.type == 'character&style',
                    onChanged: (enabled) => state.updatePreciseReference(index,
                      type: item.type.startsWith('character&style')
                        ? (enabled ? 'character&style' : 'character&style_anyoutfit')
                        : (enabled ? 'character_mainoutfit' : 'character')),
                  ),
                _Slider(
                  label: t('generate.strengthLabel'),
                  help: t('generate.preciseStrengthHelp'),
                  value: item.strength.clamp(0, state.params.isV5 ? 5 : 1).toDouble(),
                  min: 0,
                  max: state.params.isV5 ? 5 : 1,
                  divisions: 100,
                  display: item.strength.toStringAsFixed(2),
                  onChanged: (value) =>
                      state.updatePreciseReference(index, strength: value),
                ),
                if (!state.params.isV5) _Slider(
                  label: t('generate.fidelityLabel'),
                  help: t('generate.fidelityHelp'),
                  value: item.fidelity,
                  min: 0,
                  max: 1,
                  divisions: 100,
                  display: item.fidelity.toStringAsFixed(2),
                  onChanged: (value) =>
                      state.updatePreciseReference(index, fidelity: value),
                ),
                if (!state.params.isV5) Text(mobileUiFormatFor(language, 'generate.autoOfficialSize',
                    {'width': item.width, 'height': item.height})),
              ],
            ),
          ),
          Column(
            children: [
              IconButton(
                tooltip: t('referencePresets.save'),
                onPressed: () => _saveReferencePreset(
                  context,
                  kind: ReferencePresetKind.precise,
                  index: index,
                ),
                icon: const Icon(Icons.bookmark_add_outlined),
              ),
              IconButton(
                tooltip: t('common.remove'),
                onPressed: () => state.removePreciseReference(index),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

Future<void> _saveReferencePreset(
  BuildContext context, {
  required ReferencePresetKind kind,
  required int index,
}) async {
  final state = context.read<AppState>();
  final language = state.settings.language;
  String t(String key) => mobileUiTextFor(language, key);
  final nameController = TextEditingController();
  final groupController = TextEditingController();
  final navigator = Navigator.of(context, rootNavigator: true);
  final route = DialogRoute<(String, String)>(
    context: context,
    themes: InheritedTheme.capture(from: context, to: navigator.context),
    barrierColor: Theme.of(context).dialogTheme.barrierColor ?? Colors.black54,
    traversalEdgeBehavior: TraversalEdgeBehavior.closedLoop,
    builder: (dialogContext) => AlertDialog(
      title: Text(t('referencePresets.saveTitle')),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: nameController,
              autofocus: true,
              decoration: InputDecoration(
                labelText: t('referencePresets.name'),
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: groupController,
              decoration: InputDecoration(
                labelText: t('referencePresets.group'),
                border: const OutlineInputBorder(),
              ),
            ),
            if (state.referencePresetGroups.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final group in state.referencePresetGroups)
                    ActionChip(
                      label: Text(group),
                      onPressed: () => groupController.text = group,
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialogContext),
          child: Text(t('common.cancel')),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(
            dialogContext,
            (nameController.text, groupController.text),
          ),
          child: Text(t('common.save')),
        ),
      ],
    ),
  );
  final result = await navigator.push(route);
  // The dialog fields still listen to both controllers while popping.
  await route.completed;
  nameController.dispose();
  groupController.dispose();
  if (result == null || !context.mounted) return;
  final error = kind == ReferencePresetKind.vibe
      ? await state.saveVibeReferencePreset(
          index,
          name: result.$1,
          group: result.$2,
        )
      : await state.savePreciseReferencePreset(
          index,
          name: result.$1,
          group: result.$2,
        );
  if (!context.mounted) return;
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(content: Text(error ?? state.displayStatus)),
  );
}

typedef ReferencePresetApplyCallback = Future<String?> Function(
  ReferencePreset preset,
);

Future<void> showReferencePresetLibrary(
  BuildContext context, {
  ReferencePresetApplyCallback? onApplyPreset,
  ReferencePresetKind? allowedKind,
}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => ReferencePresetLibraryPanel(
        onApplyPreset: onApplyPreset,
        allowedKind: allowedKind,
      ),
    );

class ReferencePresetLibraryPanel extends StatefulWidget {
  final VoidCallback? onClose;
  final bool standalone;
  final bool showClose;
  final ReferencePresetApplyCallback? onApplyPreset;
  final ReferencePresetKind? allowedKind;
  const ReferencePresetLibraryPanel({
    super.key,
    this.onClose,
    this.standalone = false,
    this.showClose = true,
    this.onApplyPreset,
    this.allowedKind,
  });

  @override
  State<ReferencePresetLibraryPanel> createState() =>
      _ReferencePresetLibraryPanelState();
}

class _ReferencePresetLibraryPanelState
    extends State<ReferencePresetLibraryPanel> {
  static const _allGroups = '__all__';
  static const _ungrouped = '__ungrouped__';
  static const _presetPageSizeKey = 'reference_preset_page_size_v1';
  static const _presetPageSizes = [12, 24, 48, 60];
  String _group = _allGroups;
  ReferencePresetKind? _kind;
  bool _busy = false;
  String _query = '';
  int _section = 0;
  int _presetPage = 1;
  int _presetPageSize = 12;
  final Set<String> _selectedIds = <String>{};

  Widget _presetImage(String path) => path.startsWith('asset:')
      ? Image.asset(
          path.substring(6),
          fit: BoxFit.contain,
          cacheWidth: 384,
          filterQuality: FilterQuality.low,
        )
      : imageFile(
          File(path),
          fit: BoxFit.contain,
          cacheWidth: 384,
          filterQuality: FilterQuality.low,
          gaplessPlayback: true,
        );

  void _resetVisiblePresets() {
    _presetPage = 1;
  }

  @override
  void initState() {
    super.initState();
    _kind = widget.allowedKind;
    SharedPreferences.getInstance().then((prefs) {
      final stored = prefs.getInt(_presetPageSizeKey);
      if (mounted && stored != null && _presetPageSizes.contains(stored)) {
        setState(() => _presetPageSize = stored);
      }
    }).catchError((Object _) {});
  }

  String _fromLibrary(String lang)=>const {'zh-CN':'从图库添加','zh-TW':'從圖庫新增','en-US':'Add from workbench gallery','ja-JP':'作品一覧から追加','ko-KR':'작품 갤러리에서 추가'}[lang]??'Add from workbench gallery';

  Future<HistoryItem?> _pickHistory(BuildContext context,AppState app) async {
    final rows=List<HistoryItem>.of(app.history), lang=app.settings.language;
    var query='';
    return showDialog<HistoryItem>(context:context,builder:(dialog)=>StatefulBuilder(builder:(c,refresh){
      final visible=rows.where((h)=>[h.id,h.date,h.prompt,h.filePath.split(RegExp(r'[/\\]')).last].join(' ').toLowerCase().contains(query)).toList();
      return AlertDialog(title:Text(_fromLibrary(lang)),content:SizedBox(width:460,height:MediaQuery.sizeOf(c).height*.52,child:Column(children:[
        TextField(key:const ValueKey('reference-gallery-search'),decoration:InputDecoration(hintText:MaterialLocalizations.of(c).searchFieldLabel,prefixIcon:const Icon(Icons.search)),onChanged:(v)=>refresh(()=>query=v.trim().toLowerCase())),
        Expanded(child:visible.isEmpty?Center(child:Text(mobileUiTextFor(lang,'gallery.empty'))):ListView.builder(itemCount:visible.length,itemBuilder:(_,i){final h=visible[i];return ListTile(key:ValueKey('reference-gallery-${h.id}'),
          leading:SizedBox.square(dimension:52,child:imageFile(File(h.filePath),fit:BoxFit.contain,cacheWidth:112,errorBuilder:(_,__,___)=>const Icon(Icons.broken_image_outlined))),
          title:Text(h.filePath.split(RegExp(r'[/\\]')).last,maxLines:1,overflow:TextOverflow.ellipsis),subtitle:Text('${h.date} · ${h.prompt}',maxLines:1,overflow:TextOverflow.ellipsis),onTap:()=>Navigator.pop(dialog,h));}))
      ])),actions:[TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(mobileUiTextFor(lang,'common.cancel')))]);
    }));
  }

  Future<void> _addPreset(BuildContext context,{bool fromLibrary=false}) async {
    String? path;
    final app=context.read<AppState>();
    try{
      if(fromLibrary){final item=await _pickHistory(context,app);if(item==null || !context.mounted)return;
        if(!app.history.any((h)=>h.id==item.id && h.filePath==item.filePath) || !await File(item.filePath).exists())throw const FileSystemException('Image no longer available');
        path=item.filePath;
      }else{path=(await ImagePicker().pickImage(source:ImageSource.gallery,imageQuality:100))?.path;}
    }catch(e){if(context.mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));return;}
    if(path==null || !context.mounted)return;
    final sourcePath=path;
    final state = context.read<AppState>();
    final language = state.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final nameController = TextEditingController();
    final groupController = TextEditingController();
    if (_group != _allGroups && _group != _ungrouped) {
      groupController.text = _group;
    }
    var kind = widget.allowedKind ?? ReferencePresetKind.vibe;
    var infoExtracted = 1.0;
    var strength = 1.0;
    var fidelity = 1.0;
    var preciseType = 'character';
    final navigator = Navigator.of(context, rootNavigator: true);
    if (!navigator.mounted) {
      nameController.dispose();
      groupController.dispose();
      return;
    }
    final route = DialogRoute<ReferencePresetKind>(
      context: context,
      themes: InheritedTheme.capture(from: context, to: navigator.context),
      barrierColor: Theme.of(context).dialogTheme.barrierColor ?? Colors.black54,
      traversalEdgeBehavior: TraversalEdgeBehavior.closedLoop,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setDialogState) => AlertDialog(
          title: Text(t('referencePresets.add')),
          content: SizedBox(
            width: 460,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 220),
                    child: imageFile(File(sourcePath),
                        fit: BoxFit.contain,
                        cacheWidth: 480,
                        filterQuality: FilterQuality.low),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: nameController,
                    autofocus: true,
                    decoration: InputDecoration(
                      labelText: t('referencePresets.name'),
                      border: const OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: groupController,
                    decoration: InputDecoration(
                      labelText: t('referencePresets.group'),
                      border: const OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 10),
                  if (widget.allowedKind == null)
                    StudioDropdownButtonFormField<ReferencePresetKind>(
                      value: kind,
                      isExpanded: true,
                      decoration: InputDecoration(
                        labelText: t('referencePresets.kind'),
                        border: const OutlineInputBorder(),
                      ),
                      items: [
                        DropdownMenuItem(
                          value: ReferencePresetKind.vibe,
                          child: Text(t('referencePresets.vibe')),
                        ),
                        DropdownMenuItem(
                          value: ReferencePresetKind.precise,
                          child: Text(t('referencePresets.precise')),
                        ),
                      ],
                      onChanged: (value) => setDialogState(() {
                        kind = value ?? ReferencePresetKind.vibe;
                        strength = 1;
                      }),
                    ),
                  if (kind == ReferencePresetKind.precise) ...[
                    const SizedBox(height: 10),
                    StudioDropdownButtonFormField<String>(
                      value: preciseType,
                      isExpanded: true,
                      decoration: InputDecoration(
                        labelText: t('generate.referenceType'),
                        border: const OutlineInputBorder(),
                      ),
                      items: [
                        DropdownMenuItem(
                            value: 'character',
                            child: Text(t('generate.refType.character'))),
                        DropdownMenuItem(
                            value: 'style',
                            child: Text(t('generate.refType.style'))),
                        DropdownMenuItem(
                            value: 'character&style',
                            child: Text(t('generate.refType.both'))),
                        for (final type in ['costume', 'character_mainoutfit', 'character&style_anyoutfit'])
                          DropdownMenuItem(value: type, child: Text(t('generate.refType.$type'))),
                      ],
                      onChanged: (value) => setDialogState(
                        () => preciseType = value ?? 'character',
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      t('generate.referenceTypeHelp'),
                      style:
                          Theme.of(dialogContext).textTheme.bodySmall?.copyWith(
                                color: Theme.of(dialogContext)
                                    .colorScheme
                                    .onSurfaceVariant,
                                height: 1.35,
                              ),
                    ),
                  ],
                  _Slider(
                    label: kind == ReferencePresetKind.vibe
                        ? t('generate.infoExtracted')
                        : t('generate.strengthLabel'),
                    help: kind == ReferencePresetKind.vibe
                        ? t('generate.infoExtractedHelp')
                        : t('generate.preciseStrengthHelp'),
                    value: kind == ReferencePresetKind.vibe
                        ? infoExtracted
                        : strength,
                    min: 0,
                    max: kind == ReferencePresetKind.precise ? 5 : 1,
                    divisions: 100,
                    display: (kind == ReferencePresetKind.vibe
                            ? infoExtracted
                            : strength)
                        .toStringAsFixed(2),
                    onChanged: (value) => setDialogState(() {
                      if (kind == ReferencePresetKind.vibe) {
                        infoExtracted = value;
                      } else {
                        strength = value;
                      }
                    }),
                  ),
                  _Slider(
                    label: kind == ReferencePresetKind.vibe
                        ? t('generate.referenceStrength')
                        : t('generate.fidelityLabel'),
                    help: kind == ReferencePresetKind.vibe
                        ? t('generate.vibeStrengthHelp')
                        : t('generate.fidelityHelp'),
                    value:
                        kind == ReferencePresetKind.vibe ? strength : fidelity,
                    min: 0,
                    max: 1,
                    divisions: 100,
                    display:
                        (kind == ReferencePresetKind.vibe ? strength : fidelity)
                            .toStringAsFixed(2),
                    onChanged: (value) => setDialogState(() {
                      if (kind == ReferencePresetKind.vibe) {
                        strength = value;
                      } else {
                        fidelity = value;
                      }
                    }),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: Text(t('common.cancel')),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialogContext, kind),
              child: Text(t('common.save')),
            ),
          ],
        ),
      ),
    );
    final result = await navigator.push(route);
    // Both text fields remain mounted during the reverse route animation.
    await route.completed;
    if (result == null || !context.mounted) {
      nameController.dispose();
      groupController.dispose();
      return;
    }
    final error = await state.saveReferencePresetFromPath(
      sourcePath,
      kind: result,
      name: nameController.text,
      group: groupController.text,
      infoExtracted: infoExtracted,
      strength: strength,
      preciseType: preciseType,
      fidelity: fidelity,
      informationExtracted: 1,
    );
    nameController.dispose();
    groupController.dispose();
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(error ?? state.displayStatus)),
    );
  }

  Future<void> _createGroup(BuildContext context) async {
    final state = context.read<AppState>();
    final language = state.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final controller = TextEditingController();
    final navigator = Navigator.of(context, rootNavigator: true);
    final route = DialogRoute<String>(
      context: context,
      themes: InheritedTheme.capture(from: context, to: navigator.context),
      barrierColor: Theme.of(context).dialogTheme.barrierColor ?? Colors.black54,
      traversalEdgeBehavior: TraversalEdgeBehavior.closedLoop,
      builder: (dialogContext) => AlertDialog(
        title: Text(t('referencePresets.createGroup')),
        content: TextField(
          autofocus: true,
          controller: controller,
          decoration: InputDecoration(
            labelText: t('referencePresets.group'),
            border: const OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(t('common.cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, controller.text),
            child: Text(t('common.create')),
          ),
        ],
      ),
    );
    final value = await navigator.push(route);
    // Popping resolves before the animated dialog subtree is unmounted.
    // Keep its controller alive through teardown, not an arbitrary timer.
    await route.completed;
    controller.dispose();
    if (value == null || !context.mounted) return;
    final error = await state.addReferencePresetGroup(value);
    if (!context.mounted) return;
    if (error == null && value.trim().isNotEmpty) {
      setState(() => _group = value.trim());
    } else if (error != null) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(error)));
    }
  }

  Future<void> _deleteGroup(BuildContext context) async {
    if (_group == _allGroups || _group == _ungrouped) return;
    final state = context.read<AppState>();
    String t(String key) => mobileUiTextFor(state.settings.language, key);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(t('referencePresets.deleteGroupTitle')),
        content: Text(t('referencePresets.deleteGroupHint')),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(t('common.cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(t('referencePresets.deleteGroup')),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    final target = _group;
    try {
      await state.deleteReferencePresetGroup(target);
      if (mounted) setState(() => _group = _allGroups);
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(t('referencePresets.saveFailed'))),
        );
      }
    }
  }

  Future<void> _movePresetToGroup(
    BuildContext context,
    ReferencePreset preset,
  ) async {
    final state = context.read<AppState>();
    final language = state.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final value = await showModalBottomSheet<String>(
      context: context,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) => ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        children: [
          ListTile(
            title: Text(t('referencePresets.moveGroup')),
            subtitle: Text(preset.localizedName(language)),
          ),
          RadioListTile<String>(
            value: '',
            groupValue: preset.group,
            title: Text(t('referencePresets.ungrouped')),
            onChanged: (next) => Navigator.pop(sheetContext, next),
          ),
          for (final group in state.referencePresetGroups)
            RadioListTile<String>(
              value: group,
              groupValue: preset.group,
              title: Text(localizeReferencePresetGroup(group, language)),
              onChanged: (next) => Navigator.pop(sheetContext, next),
            ),
        ],
      ),
    );
    if (value == null || !context.mounted) return;
    final error = await state.moveReferencePresetToGroup(preset.id, value);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(error ?? state.displayStatus)),
    );
  }

  Future<void> _import(BuildContext context) async {
    final state = context.read<AppState>();
    // Document providers may not recognize the app's own .nairp extension.
    // On mobile select the document, then validate the ZIP/manifest in Storage;
    // desktop retains its extension filter. This also covers iPhone and iPad.
    final mobile = defaultTargetPlatform == TargetPlatform.android ||
        defaultTargetPlatform == TargetPlatform.iOS;
    final result = await FilePicker.platform.pickFiles(
      type: mobile ? FileType.any : FileType.custom,
      allowedExtensions: mobile ? null : const ['nairp', 'zip'],
    );
    final path = result?.files.single.path;
    if (path == null || !context.mounted) return;
    setState(() => _busy = true);
    final error = await state.importReferencePresets(path);
    if (!context.mounted) return;
    setState(() => _busy = false);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(error ?? state.displayStatus)),
    );
  }

  Future<void> _export(
    BuildContext context, {
    String? presetId,
    String? group,
  }) async {
    final state = context.read<AppState>();
    final language = state.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    setState(() => _busy = true);
    try {
      final file =
          await state.exportReferencePresets(presetId: presetId, group: group);
      if (!context.mounted) return;
      await shareFilesSafely(
        [XFile(file.path)],
        context: context,
        text: t('referencePresets.title'),
      );
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(t('referencePresets.exported'))),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _previewPreset(
      BuildContext context, ReferencePreset preset) async {
    await showGalleryImagePreview(context,
        images: [_presetImage(preset.filePath)], captions: [preset.name]);
  }

  Future<void> _deletePreset(
      BuildContext context, ReferencePreset preset) async {
    final state = context.read<AppState>();
    String t(String key) => mobileUiTextFor(state.settings.language, key);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(t('referencePresets.deleteTitle')),
        content: Text(t('referencePresets.deleteConfirm')),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(t('common.cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(t('common.remove')),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    try {
      await state.deleteReferencePreset(preset.id);
      if (mounted) setState(() => _selectedIds.remove(preset.id));
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(t('referencePresets.saveFailed'))),
        );
      }
    }
  }

  Future<void> _applySelected(BuildContext context) async {
    if (_selectedIds.isEmpty || _busy) return;
    final state = context.read<AppState>();
    setState(() => _busy = true);
    String? lastError;
    var applied = 0;
    try {
      for (final preset in state.referencePresets
          .where((item) => _selectedIds.contains(item.id))) {
        String? error;
        try {
          error = widget.onApplyPreset == null
              ? await state.applyReferencePreset(preset.id)
              : await widget.onApplyPreset!(preset);
        } catch (_) {
          error = mobileUiTextFor(
              state.settings.language, 'referencePresets.applyFailed');
        }
        if (error == null) {
          applied += 1;
        } else {
          lastError = error;
        }
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted || !context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(lastError ?? '${state.displayStatus} · $applied')),
    );
    if (applied > 0 && lastError == null && context.mounted) {
      Navigator.maybePop(context);
    }
  }

  Widget _selectionFooter(BuildContext context) {
    final language = context.read<AppState>().settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    return Material(
      elevation: 12,
      color: Theme.of(context).colorScheme.surface,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          child: LayoutBuilder(
            builder: (context, constraints) {
              final compact = constraints.maxWidth < 460;
              final applyButton = FilledButton.icon(
                key: const ValueKey('reference-preset-apply-fixed'),
                onPressed: _selectedIds.isEmpty || _busy
                    ? null
                    : () => _applySelected(context),
                icon: const Icon(Icons.done_all),
                label: Text(t('referencePresets.applySelected')),
              );
              return Row(
                children: [
                  if (compact)
                    Padding(
                      padding: const EdgeInsets.only(right: 4),
                      child: Text(
                        '${_selectedIds.length}',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    )
                  else
                    Expanded(
                      child: Text(
                        '${t('referencePresets.selected')} ${_selectedIds.length}',
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                    ),
                  if (compact)
                    IconButton(
                      tooltip: t('referencePresets.clearSelection'),
                      onPressed: _selectedIds.isEmpty
                          ? null
                          : () => setState(_selectedIds.clear),
                      icon: const Icon(Icons.clear_all),
                    )
                  else
                    TextButton(
                      onPressed: _selectedIds.isEmpty
                          ? null
                          : () => setState(_selectedIds.clear),
                      child: Text(t('referencePresets.clearSelection')),
                    ),
                  const SizedBox(width: 8),
                  if (compact) Expanded(child: applyButton) else applyButton,
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final (allReferencePresets, _, language) = context.select<AppState,
        (List<ReferencePreset>, List<String>, String)>(
      (s) => (s.referencePresets, s.referencePresetGroups, s.settings.language),
    );
    final state = context.read<AppState>();
    String t(String key) => mobileUiTextFor(language, key);
    String countText(String key, int count) =>
        t(key).replaceAll('{count}', '$count');
    String presetName(ReferencePreset preset) => preset.localizedName(language);
    String groupName(String group) =>
        localizeReferencePresetGroup(group, language);
    final normalizedQuery = _query.trim().toLowerCase();
    final presets = allReferencePresets.where((preset) {
      final matchesGroup = _group == _allGroups ||
          (_group == _ungrouped
              ? preset.group.isEmpty
              : preset.group == _group);
      final matchesAllowed =
          widget.allowedKind == null || preset.kind == widget.allowedKind;
      final matchesQuery = normalizedQuery.isEmpty ||
          preset.localizedSearchText.contains(normalizedQuery);
      return matchesGroup &&
          matchesAllowed &&
          (_kind == null || preset.kind == _kind) &&
          matchesQuery;
    }).toList()
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    final presetPageCount = max(1, (presets.length / _presetPageSize).ceil());
    final safePresetPage = _presetPage.clamp(1, presetPageCount).toInt();
    final presetStart = (safePresetPage - 1) * _presetPageSize;
    final visiblePresets =
        presets.skip(presetStart).take(_presetPageSize).toList(growable: false);

    Widget presetCard(ReferencePreset preset) {
      final detail = preset.kind == ReferencePresetKind.vibe
          ? '${t('referencePresets.vibe')} · ${preset.infoExtracted.toStringAsFixed(2)} / ${preset.strength.toStringAsFixed(2)}'
          : '${t('referencePresets.precise')} · ${preset.preciseType} · ${preset.strength.toStringAsFixed(2)} / ${preset.fidelity.toStringAsFixed(2)}';
      final presetGroupName = preset.group.isEmpty
          ? t('referencePresets.ungrouped')
          : groupName(preset.group);
      final selected = _selectedIds.contains(preset.id);
      return Card(
        clipBehavior: Clip.antiAlias,
        margin: EdgeInsets.zero,
        color: selected ? Theme.of(context).colorScheme.primaryContainer : null,
        child: InkWell(
          onTap: widget.standalone
              ? null
              : () => setState(() {
                    if (selected) {
                      _selectedIds.remove(preset.id);
                    } else {
                      _selectedIds.add(preset.id);
                    }
                  }),
          onDoubleTap: () => _previewPreset(context, preset),
          onLongPress: () => _previewPreset(context, preset),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    Container(
                      color: Theme.of(context).colorScheme.surfaceContainerLow,
                      child: _presetImage(preset.filePath),
                    ),
                    Positioned(
                      left: 8,
                      top: 8,
                      child: Chip(
                        visualDensity: VisualDensity.compact,
                        label: Text(preset.kind == ReferencePresetKind.vibe
                            ? t('referencePresets.vibe')
                            : t('referencePresets.precise')),
                      ),
                    ),
                    if (!widget.standalone)
                      Positioned(
                        right: 8,
                        top: 8,
                        child: Checkbox(
                          value: selected,
                          onChanged: (_) => setState(() {
                            if (selected) {
                              _selectedIds.remove(preset.id);
                            } else {
                              _selectedIds.add(preset.id);
                            }
                          }),
                        ),
                      ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(10, 9, 10, 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(presetName(preset),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context)
                            .textTheme
                            .titleSmall
                            ?.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 3),
                    Text(presetGroupName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodySmall),
                    Text(detail,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodySmall),
                    if (widget.standalone) ...[
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _busy
                                  ? null
                                  : () => _movePresetToGroup(context, preset),
                              child: Text(t('referencePresets.moveGroup')),
                            ),
                          ),
                          IconButton(
                            tooltip: t('common.remove'),
                            onPressed: _busy
                                ? null
                                : () => _deletePreset(context, preset),
                            icon: const Icon(Icons.delete_outline),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      );
    }

    return SizedBox(
      height: widget.standalone
          ? double.infinity
          : MediaQuery.sizeOf(context).height * 0.9,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= 760;
          final columns = constraints.maxWidth >= 1180
              ? 5
              : constraints.maxWidth >= 920
                  ? 4
                  : constraints.maxWidth >= 620
                      ? 3
                      : 2;
          final selectedGroupName = _group == _allGroups
              ? t('referencePresets.allGroups')
              : _group == _ungrouped
                  ? t('referencePresets.ungrouped')
                  : groupName(_group);
          final content = SingleChildScrollView(
            child: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                  child: Card(
                    margin: EdgeInsets.zero,
                    color: Theme.of(context).colorScheme.secondaryContainer,
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 24,
                            backgroundColor:
                                Theme.of(context).colorScheme.primaryContainer,
                            child: Icon(
                              Icons.collections_bookmark_outlined,
                              color: Theme.of(context).colorScheme.primary,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  t('referencePresets.title'),
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleLarge
                                      ?.copyWith(fontWeight: FontWeight.w800),
                                ),
                                const SizedBox(height: 2),
                                Text(t('referencePresets.importHint')),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 6,
                                  children: [
                                    Chip(
                                      avatar: const Icon(Icons.image_outlined,
                                          size: 16),
                                      label: Text(countText(
                                          'referencePresets.presetCount',
                                          state.referencePresets.length)),
                                    ),
                                    Chip(
                                      avatar: const Icon(Icons.folder_outlined,
                                          size: 16),
                                      label: Text(countText(
                                          'referencePresets.groupCount',
                                          state.referencePresetGroups.length)),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                          if (!widget.standalone && widget.showClose)
                            IconButton.filledTonal(
                              onPressed: widget.onClose ??
                                  () => Navigator.pop(context),
                              icon: const Icon(Icons.close),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
                if (widget.standalone)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                    child: SizedBox(
                      width: double.infinity,
                      child: SegmentedButton<int>(
                        segments: [
                          ButtonSegment(
                            value: 0,
                            icon: const Icon(Icons.cloud_download_outlined),
                            label: Text(t('referencePresets.online')),
                          ),
                          ButtonSegment(
                            value: 1,
                            icon:
                                const Icon(Icons.collections_bookmark_outlined),
                            label: Text(t('referencePresets.local')),
                          ),
                        ],
                        selected: {_section},
                        onSelectionChanged: (value) =>
                            setState(() => _section = value.first),
                      ),
                    ),
                  ),
                if (!widget.standalone || _section == 1) ...[
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Card(
                      margin: EdgeInsets.zero,
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            TextField(
                              decoration: InputDecoration(
                                labelText: t('referencePresets.search'),
                                prefixIcon: const Icon(Icons.search),
                                border: const OutlineInputBorder(),
                                suffixIcon: _query.isEmpty
                                    ? null
                                    : IconButton(
                                        onPressed: () => setState(() {
                                          _query = '';
                                          _resetVisiblePresets();
                                        }),
                                        icon: const Icon(Icons.close),
                                      ),
                              ),
                              onChanged: (value) => setState(() {
                                _query = value;
                                _resetVisiblePresets();
                              }),
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  child: StudioDropdownButtonFormField<String>(
                                    value: _group,
                                    isExpanded: true,
                                    decoration: InputDecoration(
                                      labelText:
                                          t('referencePresets.currentGroup'),
                                      prefixIcon: const Icon(
                                          Icons.folder_open_outlined),
                                      border: const OutlineInputBorder(),
                                    ),
                                    items: [
                                      DropdownMenuItem(
                                        value: _allGroups,
                                        child: Text(
                                            t('referencePresets.allGroups')),
                                      ),
                                      DropdownMenuItem(
                                        value: _ungrouped,
                                        child: Text(
                                            t('referencePresets.ungrouped')),
                                      ),
                                      for (final group
                                          in state.referencePresetGroups)
                                        DropdownMenuItem(
                                          value: group,
                                          child: Text(groupName(group)),
                                        ),
                                    ],
                                    onChanged: (value) => setState(() {
                                      _group = value ?? _allGroups;
                                      _resetVisiblePresets();
                                    }),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                if (widget.standalone)
                                  IconButton.filledTonal(
                                    tooltip: t('referencePresets.createGroup'),
                                    onPressed: _busy
                                        ? null
                                        : () => _createGroup(context),
                                    icon: const Icon(
                                        Icons.create_new_folder_outlined),
                                  ),
                                if (widget.standalone &&
                                    _group != _allGroups &&
                                    _group != _ungrouped)
                                  IconButton.filledTonal(
                                    tooltip: t('referencePresets.deleteGroup'),
                                    onPressed: _busy
                                        ? null
                                        : () => _deleteGroup(context),
                                    icon: const Icon(
                                        Icons.folder_delete_outlined),
                                  ),
                              ],
                            ),
                            if (widget.standalone) ...[
                              const SizedBox(height: 8),
                              Text(
                                t('referencePresets.createHint'),
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                              const SizedBox(height: 10),
                            ],
                            if (widget.allowedKind == null) ...[
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: [
                                  ChoiceChip(
                                    label:
                                        Text(t('referencePresets.filterAll')),
                                    selected: _kind == null,
                                    onSelected: (_) => setState(() {
                                      _kind = null;
                                      _resetVisiblePresets();
                                    }),
                                  ),
                                  ChoiceChip(
                                    label: Text(t('referencePresets.vibe')),
                                    selected: _kind == ReferencePresetKind.vibe,
                                    onSelected: (_) => setState(() {
                                      _kind = ReferencePresetKind.vibe;
                                      _resetVisiblePresets();
                                    }),
                                  ),
                                  ChoiceChip(
                                    label: Text(t('referencePresets.precise')),
                                    selected:
                                        _kind == ReferencePresetKind.precise,
                                    onSelected: (_) => setState(() {
                                      _kind = ReferencePresetKind.precise;
                                      _resetVisiblePresets();
                                    }),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                            ],
                            if (widget.standalone)
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: [
                                  FilledButton.icon(
                                    onPressed: _busy
                                        ? null
                                        : () => _addPreset(context),
                                    icon: const Icon(
                                        Icons.add_photo_alternate_outlined),
                                    label: Text(t('referencePresets.add')),
                                  ),
                                  OutlinedButton.icon(key:const ValueKey('reference-add-gallery'),onPressed:_busy || state.history.isEmpty?null:()=>_addPreset(context,fromLibrary:true),
                                    icon:const Icon(Icons.collections_outlined),label:Text(_fromLibrary(language))),
                                  OutlinedButton.icon(
                                    onPressed:
                                        _busy ? null : () => _import(context),
                                    icon: const Icon(
                                        Icons.file_download_outlined),
                                    label: Text(t('referencePresets.import')),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed: _busy || _group == _allGroups
                                        ? null
                                        : () => _export(
                                              context,
                                              group: _group == _ungrouped
                                                  ? ''
                                                  : _group,
                                            ),
                                    icon: const Icon(Icons.folder_zip_outlined),
                                    label:
                                        Text(t('referencePresets.exportGroup')),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed:
                                        _busy ? null : () => _export(context),
                                    icon: const Icon(Icons.archive_outlined),
                                    label:
                                        Text(t('referencePresets.exportAll')),
                                  ),
                                ],
                              ),
                            if (!widget.standalone)
                              OutlinedButton.icon(
                                onPressed:
                                    _busy ? null : () => _import(context),
                                icon: const Icon(Icons.file_download_outlined),
                                label: Text(t('referencePresets.import')),
                              ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  if (_busy) const LinearProgressIndicator(),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(18, 12, 18, 8),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            selectedGroupName,
                            style: Theme.of(context)
                                .textTheme
                                .titleMedium
                                ?.copyWith(fontWeight: FontWeight.w700),
                          ),
                        ),
                        Text(countText(
                            'referencePresets.presetCount', presets.length)),
                        const SizedBox(width: 8),
                        StudioDropdownButton<int>(
                          value: _presetPageSize,
                          underline: const SizedBox.shrink(),
                          items: _presetPageSizes
                              .map((value) => DropdownMenuItem(
                                    value: value,
                                    child: Text(t('referencePresets.pageSize')
                                        .replaceAll('{count}', '$value')),
                                  ))
                              .toList(),
                          onChanged: (value) {
                            if (value == null) return;
                            setState(() {
                              _presetPageSize = value;
                              _presetPage = 1;
                            });
                            SharedPreferences.getInstance()
                                .then((prefs) =>
                                    prefs.setInt(_presetPageSizeKey, value))
                                .catchError((Object _) => false);
                          },
                        ),
                      ],
                    ),
                  ),
                  if (presets.isEmpty)
                    SizedBox(
                      height: 220,
                      child: Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.collections_bookmark_outlined,
                                  size: 48,
                                  color: Theme.of(context).colorScheme.outline),
                              const SizedBox(height: 10),
                              Text(t('referencePresets.empty')),
                              const SizedBox(height: 12),
                            ],
                          ),
                        ),
                      ),
                    )
                  else ...[
                    GridView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      padding: EdgeInsets.fromLTRB(
                          16, 0, 16, widget.standalone ? 24 : 12),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: columns,
                        crossAxisSpacing: 10,
                        mainAxisSpacing: 10,
                        mainAxisExtent: wide ? 300 : 270,
                      ),
                      itemCount: visiblePresets.length,
                      itemBuilder: (_, index) =>
                          presetCard(visiblePresets[index]),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 18),
                      child: Wrap(
                        alignment: WrapAlignment.center,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          OutlinedButton(
                            onPressed: safePresetPage <= 1
                                ? null
                                : () => setState(
                                    () => _presetPage = safePresetPage - 1),
                            child: Text(t('referencePresets.previousPage')),
                          ),
                          OutlinedButton(
                            onPressed: () async {
                              final controller = TextEditingController(
                                  text: '$safePresetPage');
                              final chosen = await showManagedDialog<int>(
                                context: context,
                                disposables: [controller],
                                builder: (dialogContext) => AlertDialog(
                                  title: Text(t('referencePresets.pageRange')
                                      .replaceAll(
                                          '{pages}', '$presetPageCount')),
                                  content: TextField(
                                    controller: controller,
                                    autofocus: true,
                                    keyboardType: TextInputType.number,
                                    inputFormatters: [
                                      FilteringTextInputFormatter.digitsOnly
                                    ],
                                    decoration: InputDecoration(
                                        labelText:
                                            t('referencePresets.choosePage')),
                                    onSubmitted: (value) => Navigator.pop(
                                        dialogContext, int.tryParse(value)),
                                  ),
                                  actions: [
                                    TextButton(
                                        onPressed: () =>
                                            Navigator.pop(dialogContext),
                                        child: Text(t('common.cancel'))),
                                    FilledButton(
                                        onPressed: () => Navigator.pop(
                                            dialogContext,
                                            int.tryParse(controller.text)),
                                        child: Text(
                                            t('referencePresets.jumpPage'))),
                                  ],
                                ),
                              );
                              if (chosen != null && mounted) {
                                setState(() => _presetPage =
                                    chosen.clamp(1, presetPageCount).toInt());
                              }
                            },
                            child: Text(t('referencePresets.pagePosition')
                                .replaceAll('{page}', '$safePresetPage')
                                .replaceAll('{pages}', '$presetPageCount')),
                          ),
                          OutlinedButton(
                            onPressed: safePresetPage >= presetPageCount
                                ? null
                                : () => setState(
                                    () => _presetPage = safePresetPage + 1),
                            child: Text(t('referencePresets.nextPage')),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
                if (widget.standalone && _section == 0)
                  const ReferenceCatalogPanel(autoLoad: true),
              ],
            ),
          );
          if (widget.standalone) return content;
          return Column(
            children: [
              Expanded(child: content),
              _selectionFooter(context),
            ],
          );
        },
      ),
    );
  }
}

class _CharCard extends StatefulWidget {
  final int index;
  final bool forceCollapsed;
  final Widget dragHandle;
  const _CharCard(
      {super.key,
      required this.index,
      this.forceCollapsed = false,
      required this.dragHandle});

  @override
  State<_CharCard> createState() => _CharCardState();
}

class _CharCardState extends State<_CharCard> {
  final _positive = TextEditingController();

  @override
  void dispose() {
    _positive.dispose();
    super.dispose();
  }

  bool _collapsed = false;

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    final language = s.settings.language;
    String t(String key) => mobileUiTextFor(language, key);
    final collapsed = _collapsed || widget.forceCollapsed;
    final c = s.extras.charCaptions[widget.index];
    final fullscreenPositive = isAndroidRedesign(context) ||
        defaultTargetPlatform == TargetPlatform.iOS || defaultTargetPlatform == TargetPlatform.android;
    if (!fullscreenPositive && _positive.text != c.prompt) {
      _positive.value = TextEditingValue(text: c.prompt,
          selection: TextSelection.collapsed(offset: c.prompt.length));
    }
    final enabledText = characterEnabledLabels(language);
    final characterLabel = mobileUiFormatFor(
      language,
      'generate.characterLabel',
      {'index': widget.index + 1},
    );
    final positionSummary = !c.enabled ? enabledText[2] : c.useCoords
        ? '${t('generate.positionCustom')} · '
            'X ${c.x.toStringAsFixed(2)} · Y ${c.y.toStringAsFixed(2)}'
        : t('generate.positionAiChoice');

    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border.all(
            color: Theme.of(context).colorScheme.outlineVariant,
          ),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
              child: Row(
                children: [
                  widget.dragHandle,
                  Expanded(child: CharacterNameControl(editKey: ValueKey('character-name-edit-${widget.index}'), name: c.name, fallback: characterLabel, subtitle: positionSummary, language: language, onSave: (name) {
                    final index = s.extras.charCaptions.indexOf(c);
                    if (index >= 0) s.renameCharacter(index, name);
                  })),
                  Tooltip(
                    message: '${enabledText[0]} · ${widget.index + 1}',
                    child: Switch(
                      key: ValueKey('character-enabled-${widget.index}'),
                      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      value: c.enabled,
                      onChanged: (value) {
                        c.enabled = value;
                        s.markCharacterChanged();
                      },
                    ),
                  ),
                  IconButton(
                    key: ValueKey('character-card-toggle-${widget.index}'),
                    tooltip: t(collapsed
                        ? 'generate.characterExpand'
                        : 'generate.characterCollapse'),
                    onPressed: () => setState(() => _collapsed = !_collapsed),
                    icon: AnimatedRotation(
                        turns: collapsed ? 0 : .5,
                        duration: AppMotion.standard,
                        child: const Icon(Icons.expand_more)),
                  ),
                  IconButton(
                    key: ValueKey('character-card-delete-${widget.index}'),
                    tooltip: t('common.delete'),
                    icon: const Icon(Icons.delete_outline),
                    onPressed: () => s.removeCharacter(widget.index),
                  ),
                ],
              ),
            ),
            StudioCollapse(
                instant: widget.forceCollapsed,
                open: !collapsed,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 4, 12, 12),
                  child: Column(
                    children: [
                      PositivePromptPresetButton(
                          applySingleOnTap: true,
                          currentPrompt: c.prompt,
                          currentCaptions: [c],
                          onApply: (prompt) {
                            c.prompt = prompt;
                            s.markCharacterChanged();
                          },
                          onApplyCharacters: (captions) {
                            if (captions.length == 1) {
                              s.extras.charCaptions[widget.index] =
                                  captions.single;
                            } else {
                              s.extras.charCaptions = captions;
                            }
                            s.markCharacterChanged();
                          }),
                      if (fullscreenPositive)
                        PromptEditor(
                          key: ValueKey('character-prompt-field-${widget.index}'),
                          label: '$characterLabel · ${generateScreenTextFor(language).positivePrompt}',
                          value: c.prompt,
                          onChanged: (v) {
                            c.prompt = v;
                            s.markCharacterChanged();
                          },
                        )
                      else TextFormField(
                        key: ValueKey('character-prompt-field-${widget.index}'),
                        controller: _positive,
                        decoration: InputDecoration(
                          labelText: characterLabel,
                          border: const OutlineInputBorder(),
                        ),
                        onChanged: (v) {
                          c.prompt = v;
                          s.markCharacterChanged();
                        },
                      ),
                      const SizedBox(height: 8),
                      PromptEditor(
                        key: ValueKey('character-negative-field-${widget.index}'),
                        label: t('generate.characterNegative'),
                        value: c.negativePrompt,
                        negativeLibrary: true,
                        onChanged: (v) {
                          c.negativePrompt = v;
                          s.markCharacterChanged();
                        },
                      ),
                      if (c.useCoords)
                        ExpansionTile(
                          tilePadding: EdgeInsets.zero,
                          title: Text(t('generate.positionExact')),
                          subtitle: Text(
                              'X ${c.x.toStringAsFixed(2)} · Y ${c.y.toStringAsFixed(2)}'),
                          children: [
                            Row(children: [
                              Expanded(
                                  child: _Slider(
                                      label: 'X',
                                      value: c.x,
                                      min: 0,
                                      max: 1,
                                      divisions: 100,
                                      display: c.x.toStringAsFixed(2),
                                      onChanged: (v) {
                                        c.x = v;
                                        s.markCharacterChanged();
                                      })),
                              Expanded(
                                  child: _Slider(
                                      label: 'Y',
                                      value: c.y,
                                      min: 0,
                                      max: 1,
                                      divisions: 100,
                                      display: c.y.toStringAsFixed(2),
                                      onChanged: (v) {
                                        c.y = v;
                                        s.markCharacterChanged();
                                      })),
                            ]),
                          ],
                        ),
                    ],
                  ),
                )),
          ],
        ),
      ),
    );
  }
}

class _Slider extends StatelessWidget {
  final String label;
  final String? help;
  final double value;
  final double min;
  final double max;
  final int divisions;
  final String display;
  final ValueChanged<double> onChanged;
  final ValueChanged<double>? onChangeEnd;
  const _Slider(
      {required this.label,
      this.help,
      required this.value,
      required this.min,
      required this.max,
      required this.divisions,
      required this.display,
      required this.onChanged,
      this.onChangeEnd});
  @override
  Widget build(BuildContext context) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Text(label, softWrap: true)),
          const SizedBox(width: 8),
          Text(display, style: const TextStyle(fontWeight: FontWeight.bold)),
        ]),
        Slider(
            value: value.clamp(min, max),
            min: min,
            max: max,
            divisions: divisions,
            label: display,
            onChanged: onChanged,
            onChangeEnd: onChangeEnd),
        if (help?.isNotEmpty == true)
          Padding(
            padding: const EdgeInsets.only(left: 4, right: 4, bottom: 6),
            child: Text(
              help!,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                    height: 1.35,
                  ),
            ),
          ),
      ]);
}

class _RunBar extends StatelessWidget {
  const _RunBar();

  @override
  Widget build(BuildContext context) {
    // Only ever built in portrait — landscape phones use compact AppBar
    // controls instead (see GenerateScreen.build) since this bar's full
    // stacked layout is too tall to dock as a bottomNavigationBar there.
    final state = context.watch<AppState>();
    final text = generateScreenTextFor(state.settings.language);
    final runButton = _PrimaryRunButton(state: state);
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _AnlasQuoteBar(state: state),
            const SizedBox(height: 6),
            if (state.generationQueueRunning) ...[
              _GenerationQueuePanel(state: state),
              const SizedBox(height: 6),
              Row(
                children: [
                  if (state.workbenchImage == null) ...[
                    Expanded(
                      child: FilledButton.icon(
                        onPressed:
                            state.queueAdding || state.stationWait!=null ? null : state.enqueueGeneration,
                        icon: state.queueAdding
                            ? const SizedBox.square(
                                dimension: 16,
                                child:
                                    CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Icon(Icons.add_to_photos_outlined),
                        label: Text(
                          state.queueAdding
                              ? text.quoting
                              : '${text.addToQueue}（${text.waiting} ${state.generationQueue.length}）',
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                  ] else
                    const Spacer(),
                  IconButton.filledTonal(
                    tooltip: state.queuePaused ? text.resume : text.pause,
                    onPressed: state.toggleQueuePause,
                    icon: Icon(
                      state.queuePaused ? Icons.play_arrow : Icons.pause,
                    ),
                  ),
                  const SizedBox(width: 4),
                  IconButton.filled(
                    tooltip: text.cancelAndClear,
                    onPressed: state.cancelGeneration,
                    icon: const Icon(Icons.stop),
                  ),
                ],
              ),
            ] else
              SizedBox(
                width: double.infinity,
                child: runButton,
              ),
            const SizedBox(height: 4),
            Align(
              alignment: Alignment.centerLeft,
              child: Text(
                state.displayStatus,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PrimaryRunButton extends StatelessWidget {
  final AppState state;

  const _PrimaryRunButton({required this.state});

  @override
  Widget build(BuildContext context) {
    final text = generateScreenTextFor(state.settings.language);
    if (state.preparingGeneration) {
      return FilledButton.icon(onPressed:state.cancelGeneration,icon:const Icon(Icons.stop),label:Text(text.cancelAndClear));
    }
    return FilledButton.icon(
      onPressed:
          state.busy || !state.account.hasToken ? null : () {
            final warning = state.mediumPreciseWarning;
            if (warning != null) {
              ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(warning)));
              return;
            }
            state.runTextOrImage();
          },
      icon: Icon(
          state.workbenchImage == null ? Icons.play_arrow : Icons.image_search),
      label: Text(
        state.workbenchImage == null
            ? (state.batchCount > 1
                ? '${text.generateCountPrefix}${state.batchCount}${text.generateCountSuffix}'
                : text.generateImage)
            : (state.batchCount > 1
                ? '${text.useCurrentImage} ×${state.batchCount}'
                : text.useCurrentImage),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}

String _stationHeadline(AppState s,{bool short=false}){
  final p=s.stationPerImage;
  return p==null ? runtimeTextFor(s.settings.language,s.quoteLoading?'station.loading':'station.unavailable')
    :runtimeFormatFor(s.settings.language,short?'station.short':'station.points',{'amount':p*s.stationCount});
}
class _StationWaitNotice extends StatelessWidget{
  final AppState state;
  const _StationWaitNotice({required this.state});
  @override Widget build(BuildContext context){
    final wait=state.stationWait;
    if(wait==null)return const SizedBox.shrink();
    final lang=state.settings.language,seconds=state.stationSeconds;
    String t(String k)=>runtimeTextFor(lang,'station.$k');
    return Wrap(spacing:8,crossAxisAlignment:WrapCrossAlignment.center,children:[
      Text('${t(wait.code)} · ${seconds==0?t('ready'):runtimeFormatFor(lang,'station.wait',{'seconds':seconds})} ${t('manual')}'),
      TextButton(onPressed:seconds==0 && !state.queuePaused?state.retryStationManually:null,child:Text(t('retry'))),
      TextButton(onPressed:state.cancelGeneration,child:Text(t('cancel')))
    ]);
  }
}
class _AnlasQuoteBar extends StatelessWidget {
  final AppState state;

  final bool expanded;
  const _AnlasQuoteBar({required this.state,this.expanded=false});

  @override
  Widget build(BuildContext context) {
    final quote = state.generationQuote;
    final text = generateScreenTextFor(state.settings.language);
    final scheme = Theme.of(context).colorScheme;
    if(state.stationBilling){
      final language=state.settings.language;
      final p=state.stationParams;
      final price=state.stationPerImage;
      String t(String k)=>runtimeTextFor(language,'station.$k');
      final info=[
        '${t(state.workbenchImage==null?'t2i':'i2i')} · ${p.model} · ${p.width} × ${p.height}',
        runtimeFormatFor(language,'station.params',{'steps':p.steps,'refs':state.extras.preciseReferences.length,'vibes':state.extras.vibeImages.length}),
        if(price!=null)runtimeFormatFor(language,'station.per',{'amount':price,'count':state.stationCount}),
        t('source')
      ];
      return Column(crossAxisAlignment:CrossAxisAlignment.start,mainAxisSize:MainAxisSize.min,children:[
        Wrap(crossAxisAlignment:WrapCrossAlignment.center,spacing:8,children:[
          Text(_stationHeadline(state),style:const TextStyle(fontWeight:FontWeight.w600)),
          if(!expanded) TextButton(onPressed:()=>_androidCreateSheet(context,t('detail'),
            Consumer<AppState>(builder:(_,s,__)=>_AnlasQuoteBar(state:s,expanded:true))),child:Text(t('detail'))),
          if(!state.quoteLoading && price==null) TextButton(onPressed:state.refreshGenerationQuote,child:Text(t('refresh')))
        ]),
        if(expanded)for(final line in info) Padding(padding:const EdgeInsets.symmetric(vertical:3),child:Text(line))
      ]);
    }
    if (quote?.referenceOnly == true) {
      final billing = relayAnlasBillingText(state.settings.language, quote!.referenceAmount);
      return DecoratedBox(
        decoration: BoxDecoration(color: scheme.secondaryContainer.withOpacity(0.55), borderRadius: BorderRadius.circular(8)),
        child: Padding(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Icon(Icons.help_outline, size: 18), const SizedBox(width: 7),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(billing.actualUnknown, style: const TextStyle(fontWeight: FontWeight.w600)),
              Text(billing.reference),
              Text(billing.noSharedOpus, style: Theme.of(context).textTheme.bodySmall),
            ])),
          ])),
      );
    }
    final source = quote?.source == AnlasQuoteSource.officialApi
        ? text.officialQuote
        : quote?.source == AnlasQuoteSource.estimateFormula
            ? text.formulaQuote
            : text.pendingQuote;
    final amount = quote?.amount;
    final warning = quote?.insufficient == true;
    final capacity = amount == 0 && state.params.isV5
        ? estimateOpusImages(state.params, state.account.opusUsage?.percent ?? 0)
        : amount != null && amount > 0 && state.account.anlasBalance != null
            ? (state.account.anlasBalance! * state.batchCount / amount).floor()
            : null;
    final totalCapacity = estimateOpusImages(state.params, 100);
    final usageEstimate = amount == 0 && totalCapacity > 0
        ? ' · ≈${(100 * state.batchCount / totalCapacity).toStringAsFixed(2)}%'
        : '';
    return DecoratedBox(
      decoration: BoxDecoration(
        color: warning
            ? scheme.errorContainer
            : scheme.secondaryContainer.withOpacity(0.55),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
        child: Row(
          children: [
            Icon(
              warning ? Icons.warning_amber_rounded : Icons.toll_outlined,
              size: 18,
              color: warning ? scheme.onErrorContainer : scheme.secondary,
            ),
            const SizedBox(width: 7),
            Expanded(
              child: Text(
                amount == null
                    ? '${text.precharge}: ${state.account.hasToken ? text.reading : text.configureToken}'
                    : '${anlasPreviewHeading(state.settings.language, official: quote?.source == AnlasQuoteSource.officialApi)}: $amount Anlas · $source$usageEstimate${capacity == null ? '' : '\n${effortRemainingTitle(state.settings.language)} ≈$capacity'}',
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
            ),
            if (state.quoteLoading)
              const Padding(
                padding: EdgeInsets.only(right: 8),
                child: SizedBox.square(
                  dimension: 14,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            Text(
              '${text.balance} ${state.account.anlasBalance ?? text.unknown}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
  }
}

class _GenerationQueuePanel extends StatelessWidget {
  final AppState state;

  const _GenerationQueuePanel({required this.state});

  @override
  Widget build(BuildContext context) {
    final progress = state.queueProgress ?? const GenerationQueueProgress();
    final text = generateScreenTextFor(state.settings.language);
    final finished = progress.done + progress.failed;
    final pending = (progress.total - finished - 1).clamp(0, progress.total);
    final manuallyQueued = state.generationQueue.length;
    final batchPending = (pending - manuallyQueued).clamp(0, pending);
    final scheme = Theme.of(context).colorScheme;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(StudioRadii.control),
        border: Border.all(
          color: scheme.outlineVariant.withOpacity(0.55),
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          StudioSpacing.md,
          StudioSpacing.sm,
          StudioSpacing.sm,
          StudioSpacing.sm,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    '${text.queue} · ${text.running}${pending > 0 ? ' / $pending ${text.queued}' : ''}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w600,
                      fontFeatures: StudioTheme.tabularFigures,
                    ),
                  ),
                ),
                if (pending > 0)
                  IconButton(
                    tooltip: text.clearPending,
                    visualDensity: VisualDensity.compact,
                    onPressed: state.clearPendingGenerationQueue,
                    icon: const Icon(Icons.playlist_remove, size: 20),
                  ),
                IconButton(
                  tooltip: state.queueCollapsed
                      ? text.expandQueue
                      : text.collapseQueue,
                  visualDensity: VisualDensity.compact,
                  onPressed: state.toggleQueueCollapsed,
                  icon: Icon(
                    state.queueCollapsed
                        ? Icons.keyboard_arrow_down
                        : Icons.keyboard_arrow_up,
                    size: 20,
                  ),
                ),
              ],
            ),
            if(state.stationWait!=null) _StationWaitNotice(state:state),
            const SizedBox(height: StudioSpacing.xs),
            LinearProgressIndicator(
              value: progress.total <= 0 ? null : finished / progress.total,
              minHeight: 6,
              borderRadius: BorderRadius.circular(StudioRadii.pill),
            ),
            if (!state.queueCollapsed) ...[
              const SizedBox(height: StudioSpacing.sm),
              Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  state.queuePaused
                      ? text.pauseAfterCurrent
                      : text.runningCurrent,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
              if (batchPending > 0)
                _QueueLine(
                    label:
                        '${text.batchPendingPrefix}$batchPending${text.batchPendingSuffix}'),
              for (final job in state.generationQueue)
                _QueueLine(
                  label: job.quotePending
                      ? '${job.label} · ${text.quoting}'
                      : job.label,
                  pending: job.quotePending,
                  trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                    if (state.generationQueue.length > 1) PopupMenuButton<int>(
                      icon: const Icon(Icons.swap_vert), tooltip: styleLibraryText(state.settings.language)['sort'],
                      onSelected: (delta) => state.movePendingQueueJob(job.id, delta),
                      itemBuilder: (_) => [
                        if (job != state.generationQueue.first) PopupMenuItem(value: -1, child: Text(styleLibraryText(state.settings.language)['moveUp']!)),
                        if (job != state.generationQueue.last) PopupMenuItem(value: 1, child: Text(styleLibraryText(state.settings.language)['moveDown']!)),
                      ]),
                    IconButton(
                    tooltip: text.removeFromQueue,
                    visualDensity: VisualDensity.compact,
                    onPressed: () => state.removeQueueJob(job.id),
                    icon: const Icon(Icons.close, size: 18),
                  )]),
                ),
            ],
          ],
        ),
      ),
    );
  }
}

class _QueueLine extends StatelessWidget {
  final String label;
  final Widget? trailing;
  final bool pending;

  const _QueueLine({required this.label, this.trailing, this.pending = false});

  @override
  Widget build(BuildContext context) => SizedBox(
        height: 30,
        child: Row(
          children: [
            if (pending)
              const SizedBox(
                width: 15,
                height: 15,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            else
              const Icon(Icons.schedule, size: 15),
            const SizedBox(width: 6),
            Expanded(
              child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
            if (trailing != null) trailing!,
          ],
        ),
      );
}

extension _FirstOrNull<T> on Iterable<T> {
  T? get firstOrNull => isEmpty ? null : first;
}
