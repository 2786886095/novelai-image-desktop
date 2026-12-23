import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../billing/anlas.dart';
import '../i18n/app_locales.dart';
import '../screens/novelai_accounts_screen.dart';
import '../state/app_state.dart';
import 'studio_theme.dart';

/// Test hook allowing widget tests to verify external recharge URL launches
/// without calling platform channels.
Future<bool> Function(Uri uri)? insufficientBalanceUrlLauncherOverride;

typedef _BalanceUiCopy = ({
  String relayExhaustedTitle,
  String officialExhaustedTitle,
  String relayZeroTitle,
  String officialZeroTitle,
  String relayBelowQuoteTitle,
  String officialBelowQuoteTitle,
  String relayUnit,
  String officialUnit,
  String remainingPrefix,
  String requiredPrefix,
  String unknown,
  String recharge,
  String accounts,
  String refresh,
  String close,
  String gotIt,
  String browserFailedPrefix,
  String imagesUnit,
  String v5SemanticsPrefix,
});

_BalanceUiCopy _balanceUiCopy(Object? language) =>
    switch (normalizeAppLocaleCode(language)) {
      'zh-TW' => (
          relayExhaustedTitle: '站內點數已用完（未扣點）',
          officialExhaustedTitle: 'Anlas 餘額不足',
          relayZeroTitle: '目前站內點數為 0',
          officialZeroTitle: '目前 Anlas 餘額為 0',
          relayBelowQuoteTitle: '站內點數低於目前單次報價',
          officialBelowQuoteTitle: 'Anlas 餘額低於目前單次報價',
          relayUnit: '點數',
          officialUnit: 'Anlas',
          remainingPrefix: '目前剩餘：',
          requiredPrefix: '本次需要：',
          unknown: '未知',
          recharge: '前往儲值',
          accounts: '帳號管理',
          refresh: '重新整理餘額',
          close: '關閉',
          gotIt: '知道了',
          browserFailedPrefix: '無法開啟瀏覽器，請手動造訪 ',
          imagesUnit: '張',
          v5SemanticsPrefix: 'V5 免費額度',
        ),
      'en-US' => (
          relayExhaustedTitle: 'Relay points depleted (not charged)',
          officialExhaustedTitle: 'Insufficient Anlas balance',
          relayZeroTitle: 'Relay balance is 0',
          officialZeroTitle: 'Anlas balance is 0',
          relayBelowQuoteTitle: 'Relay points below single-image quote',
          officialBelowQuoteTitle: 'Anlas balance below single-image quote',
          relayUnit: 'pts',
          officialUnit: 'Anlas',
          remainingPrefix: 'Remaining: ',
          requiredPrefix: 'Required: ',
          unknown: 'Unknown',
          recharge: 'Top up',
          accounts: 'Accounts',
          refresh: 'Refresh',
          close: 'Close',
          gotIt: 'Got it',
          browserFailedPrefix: 'Could not open browser. Please visit ',
          imagesUnit: 'imgs',
          v5SemanticsPrefix: 'V5 free allowance',
        ),
      'ja-JP' => (
          relayExhaustedTitle: 'サイト内ポイント不足（未消費）',
          officialExhaustedTitle: 'Anlas 残高不足',
          relayZeroTitle: '現在のポイント残高は 0 です',
          officialZeroTitle: '現在の Anlas 残高は 0 です',
          relayBelowQuoteTitle: 'ポイント残高が1回の見積もり未満です',
          officialBelowQuoteTitle: 'Anlas 残高が1回の見積もり未満です',
          relayUnit: 'pt',
          officialUnit: 'Anlas',
          remainingPrefix: '現在の残高：',
          requiredPrefix: '必要数：',
          unknown: '不明',
          recharge: 'チャージ',
          accounts: 'アカウント管理',
          refresh: '残高を更新',
          close: '閉じる',
          gotIt: '了解',
          browserFailedPrefix: 'ブラウザを開けませんでした。手動でアクセスしてください：',
          imagesUnit: '枚',
          v5SemanticsPrefix: 'V5 無料枠',
        ),
      'ko-KR' => (
          relayExhaustedTitle: '사이트 포인트 소진(미차감)',
          officialExhaustedTitle: 'Anlas 잔액 부족',
          relayZeroTitle: '현재 포인트 잔액이 0입니다',
          officialZeroTitle: '현재 Anlas 잔액이 0입니다',
          relayBelowQuoteTitle: '포인트 잔액이 1회 견적보다 적습니다',
          officialBelowQuoteTitle: 'Anlas 잔액이 1회 견적보다 적습니다',
          relayUnit: '포인트',
          officialUnit: 'Anlas',
          remainingPrefix: '현재 잔액: ',
          requiredPrefix: '필요 수량: ',
          unknown: '알 수 없음',
          recharge: '충전하기',
          accounts: '계정 관리',
          refresh: '잔액 새로고침',
          close: '닫기',
          gotIt: '확인',
          browserFailedPrefix: '브라우저를 열 수 없습니다. 직접 방문하세요: ',
          imagesUnit: '장',
          v5SemanticsPrefix: 'V5 무료 한도',
        ),
      _ => (
          relayExhaustedTitle: '站内积分已耗尽（未扣分）',
          officialExhaustedTitle: 'Anlas 余额不足',
          relayZeroTitle: '当前站内积分为 0',
          officialZeroTitle: '当前 Anlas 余额为 0',
          relayBelowQuoteTitle: '站内积分低于当前单次报价',
          officialBelowQuoteTitle: 'Anlas 余额低于当前单次报价',
          relayUnit: '积分',
          officialUnit: 'Anlas',
          remainingPrefix: '当前剩余：',
          requiredPrefix: '本次需要：',
          unknown: '未知',
          recharge: '前往充值',
          accounts: '账号管理',
          refresh: '刷新余额',
          close: '关闭',
          gotIt: '知道了',
          browserFailedPrefix: '无法打开浏览器，请手动访问 ',
          imagesUnit: '张',
          v5SemanticsPrefix: 'V5 免费额度',
        ),
    };

String _proactiveSubtitle(
  Object? language, {
  required int balance,
  required int? required,
  required bool isRelay,
}) {
  final copy = _balanceUiCopy(language);
  final unit = isRelay ? copy.relayUnit : copy.officialUnit;
  return switch (normalizeAppLocaleCode(language)) {
    'zh-TW' => required != null && required > 0
        ? '目前剩餘 $balance $unit，單次生成需 $required $unit，${isRelay ? "請先前往中轉站儲值後再試。" : "請先補充 Anlas 後再試。"}'
        : '目前剩餘 $balance $unit，${isRelay ? "請先前往中轉站儲值後再試。" : "請先補充 Anlas 後再試。"}',
    'en-US' => required != null && required > 0
        ? 'Remaining $balance $unit; single generation needs $required $unit. ${isRelay ? "Please top up on the relay site first." : "Please add Anlas before retrying."}'
        : 'Remaining $balance $unit. ${isRelay ? "Please top up on the relay site first." : "Please add Anlas before retrying."}',
    'ja-JP' => required != null && required > 0
        ? '現在の残高 $balance $unit（1回あたり $required $unit 必要）。${isRelay ? "中継サイトでチャージしてから再試行してください。" : "Anlas を補充してから再試行してください。"}'
        : '現在の残高 $balance $unit。${isRelay ? "中継サイトでチャージしてから再試行してください。" : "Anlas を補充してから再試行してください。"}',
    'ko-KR' => required != null && required > 0
        ? '현재 잔액 $balance $unit, 1회 생성에 $required $unit 필요. ${isRelay ? "중계 사이트에서 충전 후 다시 시도하세요." : "Anlas를 충전한 후 다시 시도하세요."}'
        : '현재 잔액 $balance $unit. ${isRelay ? "중계 사이트에서 충전 후 다시 시도하세요." : "Anlas를 충전한 후 다시 시도하세요."}',
    _ => required != null && required > 0
        ? '当前剩余 $balance $unit，单次生成需 $required $unit，${isRelay ? "请先前往中转站充值后再试。" : "请先补充 Anlas 后再试。"}'
        : '当前剩余 $balance $unit，${isRelay ? "请先前往中转站充值后再试。" : "请先补充 Anlas 后再试。"}',
  };
}

Future<void> _openExternalRechargeUrl(
  BuildContext? context,
  String url,
  String language, {
  ScaffoldMessengerState? messenger,
}) async {
  final uri = Uri.tryParse(url);
  if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) return;
  var opened = false;
  try {
    final override = insufficientBalanceUrlLauncherOverride;
    opened = override != null
        ? await override(uri)
        : await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    opened = false;
  }
  if (!opened) {
    final activeMessenger = messenger ??
        (context != null && context.mounted
            ? ScaffoldMessenger.maybeOf(context)
            : null);
    if (activeMessenger != null && activeMessenger.mounted) {
      final copy = _balanceUiCopy(language);
      activeMessenger.showSnackBar(
        SnackBar(content: Text('${copy.browserFailedPrefix}${uri.host}')),
      );
    }
  }
}

void _openAccountsScreen(NavigatorState navigator) {
  navigator.push(
    MaterialPageRoute<void>(builder: (_) => const NovelAiAccountsScreen()),
  );
}

/// Schedules the prominent insufficient-balance AlertDialog once per alert
/// sequence across both HomeShell and standalone screens.
void scheduleInsufficientBalanceDialogIfNeeded(
  BuildContext context,
  AppState state,
) {
  final seq = state.insufficientBalanceAlertSequence;
  final alert = state.insufficientBalanceAlert;
  if (alert == null || seq <= 0) return;
  if (!state.claimInsufficientBalanceDialog(seq)) return;
  WidgetsBinding.instance.addPostFrameCallback((_) {
    if (!context.mounted) return;
    showInsufficientBalanceDialog(context, state);
  });
}

Future<void> showInsufficientBalanceDialog(
  BuildContext context,
  AppState state,
) async {
  final hostNavigator = Navigator.of(context);
  final hostMessenger = ScaffoldMessenger.maybeOf(context);
  var autoPopScheduled = false;
  await showDialog<void>(
    context: context,
    barrierDismissible: true,
    builder: (dialogContext) => ChangeNotifierProvider.value(
      value: state,
      child: Consumer<AppState>(
        builder: (context, live, _) {
          final alert = live.insufficientBalanceAlert;
          if (alert == null) {
            if (!autoPopScheduled) {
              autoPopScheduled = true;
              WidgetsBinding.instance.addPostFrameCallback((_) {
                if (dialogContext.mounted) {
                  Navigator.of(dialogContext).maybePop();
                }
              });
            }
            return const SizedBox.shrink();
          }
          final language = live.settings.language;
          final copy = _balanceUiCopy(language);
          final scheme = Theme.of(context).colorScheme;
          final unit = alert.isRelay ? copy.relayUnit : copy.officialUnit;
          final currentBalance =
              live.account.anlasBalance ?? alert.remainingBalance;
          final required = alert.requiredPoints;
          final title = alert.isRelay
              ? copy.relayExhaustedTitle
              : copy.officialExhaustedTitle;
          return AlertDialog(
            key: const ValueKey('insufficient-balance-dialog'),
            icon: Icon(
              Icons.account_balance_wallet_outlined,
              color: scheme.error,
              size: 28,
            ),
            title: Text(title),
            content: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(alert.message),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: scheme.errorContainer.withOpacity(0.65),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${copy.remainingPrefix}${currentBalance ?? copy.unknown}${currentBalance == null ? "" : " $unit"}',
                          key: const ValueKey('insufficient-balance-remaining'),
                          style:
                              Theme.of(context).textTheme.titleSmall?.copyWith(
                                    color: scheme.onErrorContainer,
                                    fontWeight: FontWeight.w700,
                                  ),
                        ),
                        if (required != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            '${copy.requiredPrefix}$required $unit',
                            style: Theme.of(context)
                                .textTheme
                                .bodySmall
                                ?.copyWith(color: scheme.onErrorContainer),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton.icon(
                key: const ValueKey('insufficient-balance-refresh'),
                onPressed: live.refreshAnlas,
                icon: const Icon(Icons.refresh, size: 18),
                label: Text(copy.refresh),
              ),
              OutlinedButton(
                key: const ValueKey('insufficient-balance-open-accounts'),
                onPressed: () {
                  Navigator.of(dialogContext).pop();
                  if (hostNavigator.mounted) {
                    _openAccountsScreen(hostNavigator);
                  }
                },
                child: Text(copy.accounts),
              ),
              if (alert.relayRechargeUrl != null)
                FilledButton.icon(
                  key: const ValueKey('insufficient-balance-open-recharge'),
                  onPressed: () {
                    final url = alert.relayRechargeUrl!;
                    Navigator.of(dialogContext).pop();
                    _openExternalRechargeUrl(
                      null,
                      url,
                      language,
                      messenger: hostMessenger,
                    );
                  },
                  icon: const Icon(Icons.open_in_new, size: 18),
                  label: Text(copy.recharge),
                ),
              TextButton(
                key: const ValueKey('insufficient-balance-dialog-close'),
                onPressed: () => Navigator.of(dialogContext).pop(),
                child: Text(copy.gotIt),
              ),
            ],
          );
        },
      ),
    ),
  );
}

/// Persistent prominent banner on the Create screen shown both after an
/// insufficient-balance error and proactively whenever known balance is 0 or
/// below the current single-request quote.
class CreateInsufficientBalanceBanner extends StatelessWidget {
  final AppState state;

  const CreateInsufficientBalanceBanner({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    final alert = state.insufficientBalanceAlert;
    final proactive = state.createPageLowBalanceWarning;
    if (alert == null && proactive == null) return const SizedBox.shrink();

    final language = state.settings.language;
    final copy = _balanceUiCopy(language);
    final scheme = Theme.of(context).colorScheme;
    final isRelay = alert?.isRelay ?? proactive!.isRelay;
    final balance = state.account.anlasBalance ??
        alert?.remainingBalance ??
        proactive?.balance;
    final required = alert?.requiredPoints ?? proactive?.required;
    final rechargeUrl = alert?.relayRechargeUrl ?? proactive?.relayRechargeUrl;

    final title = alert != null
        ? (isRelay ? copy.relayExhaustedTitle : copy.officialExhaustedTitle)
        : (balance != null && balance <= 0
            ? (isRelay ? copy.relayZeroTitle : copy.officialZeroTitle)
            : (isRelay
                ? copy.relayBelowQuoteTitle
                : copy.officialBelowQuoteTitle));
    final subtitle = alert != null
        ? alert.message
        : _proactiveSubtitle(
            language,
            balance: balance ?? 0,
            required: required,
            isRelay: isRelay,
          );

    return Material(
      key: const ValueKey('create-insufficient-balance-banner'),
      color: scheme.errorContainer,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Icon(
                    Icons.warning_amber_rounded,
                    size: 20,
                    color: scheme.onErrorContainer,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                              color: scheme.onErrorContainer,
                              fontWeight: FontWeight.w700,
                            ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: scheme.onErrorContainer,
                            ),
                      ),
                    ],
                  ),
                ),
                if (alert != null)
                  IconButton(
                    key: const ValueKey('create-insufficient-balance-dismiss'),
                    tooltip: copy.close,
                    visualDensity: VisualDensity.compact,
                    onPressed: state.clearInsufficientBalanceAlert,
                    icon: Icon(
                      Icons.close,
                      size: 18,
                      color: scheme.onErrorContainer,
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                if (rechargeUrl != null)
                  FilledButton.tonalIcon(
                    key: const ValueKey('create-balance-banner-recharge'),
                    onPressed: () =>
                        _openExternalRechargeUrl(context, rechargeUrl, language),
                    icon: const Icon(Icons.open_in_new, size: 16),
                    label: Text(copy.recharge),
                  ),
                OutlinedButton(
                  key: const ValueKey('create-balance-banner-accounts'),
                  onPressed: () => _openAccountsScreen(Navigator.of(context)),
                  child: Text(copy.accounts),
                ),
                TextButton.icon(
                  key: const ValueKey('create-balance-banner-refresh'),
                  onPressed: state.refreshAnlas,
                  icon: const Icon(Icons.refresh, size: 16),
                  label: Text(copy.refresh),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Compact, glanceable V5 Opus free-generation allowance progress bar placed
/// directly on the main Create screen so users do not have to tap into a dialog
/// just to check their V5 quota.
class MobileV5AllowanceBar extends StatelessWidget {
  final AppState state;
  final VoidCallback onTap;

  const MobileV5AllowanceBar({
    super.key,
    required this.state,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isRelay = state.naiAccounts.active?.profile.relay == true;
    final showV5Allowance =
        ((!isRelay && state.account.tierLevel == 3) ||
                state.account.opusUsage != null) &&
            state.params.model.startsWith('nai-diffusion-5-');
    if (!showV5Allowance) return const SizedBox.shrink();

    final copy = _balanceUiCopy(state.settings.language);
    final scheme = Theme.of(context).colorScheme;
    final usage = state.account.opusUsage;
    final percent = usage == null
        ? null
        : (usage.isNegative ? 0.0 : usage.percent.clamp(0, 100).toDouble());
    final images =
        percent == null ? null : estimateOpusImages(state.params, percent);
    final depleted =
        usage?.isNegative == true || (percent != null && percent <= 0);
    final low = !depleted && percent != null && percent <= 10;
    final barColor = depleted
        ? scheme.error
        : low
            ? scheme.tertiary
            : scheme.primary;
    final percentText = percent == null
        ? '--'
        : '${percent.toStringAsFixed(percent % 1 == 0 ? 0 : 1)}%';
    final imagesSuffix =
        images == null ? '' : ' · ≈$images ${copy.imagesUnit}';

    return Material(
      key: const ValueKey('mobile-v5-allowance-bar'),
      color: depleted
          ? scheme.errorContainer.withOpacity(0.55)
          : scheme.surfaceContainerLow,
      borderRadius: BorderRadius.circular(12),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: barColor.withOpacity(0.14),
                  borderRadius: BorderRadius.circular(StudioRadii.pill),
                ),
                child: Text(
                  'V5',
                  style: Theme.of(context).textTheme.labelSmall?.copyWith(
                        color: barColor,
                        fontWeight: FontWeight.w700,
                      ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Semantics(
                  label: '${copy.v5SemanticsPrefix} $percentText',
                  value: percentText,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(StudioRadii.pill),
                    child: LinearProgressIndicator(
                      key: const ValueKey('mobile-v5-allowance-progress'),
                      value: percent == null ? 0 : percent / 100,
                      minHeight: 7,
                      color: barColor,
                      backgroundColor: scheme.outlineVariant.withOpacity(0.45),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Text(
                '$percentText$imagesSuffix',
                key: const ValueKey('mobile-v5-allowance-percent'),
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: depleted ? scheme.error : scheme.onSurface,
                    ),
              ),
              if (state.account.stale) ...[
                const SizedBox(width: 4),
                Icon(
                  Icons.sync_problem_outlined,
                  size: 15,
                  color: scheme.error,
                ),
              ],
              const SizedBox(width: 2),
              Icon(
                Icons.chevron_right,
                size: 16,
                color: scheme.onSurfaceVariant,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
