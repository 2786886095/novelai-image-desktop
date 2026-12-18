import '../ui/global_typography.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:provider/provider.dart';
import '../state/app_state.dart';
import '../services/novelai_accounts.dart';
import '../services/novelai_official_auth.dart';
import '../services/relay_account_import.dart';
import '../ui/studio_theme.dart';
import '../i18n/studio_agent_text.dart';

String relayImportNoticeText(String language, RelayImportStatus status) {
  final key = switch (status) {
    RelayImportStatus.imported => 'accountRelayImported',
    RelayImportStatus.savedBusy => 'accountRelaySavedBusy',
    RelayImportStatus.invalidLink => 'accountRelayInvalidLink',
    RelayImportStatus.unavailable => 'accountRelayUnavailable',
    RelayImportStatus.failed => 'accountRelayImportFailed',
  };
  return studioAgentText(language, key);
}

bool relayImportNoticeIsError(RelayImportStatus status) =>
    status == RelayImportStatus.invalidLink ||
    status == RelayImportStatus.unavailable ||
    status == RelayImportStatus.failed;

String _accountText(BuildContext context, String key, {String? name}) =>
    studioAgentText(context.read<AppState>().settings.language, key,
        name: name);
String _accountMethod(BuildContext context, NovelAiAccount p) => _accountText(
    context,
    p.method == 'relay'
        ? 'accountMethodRelay'
        : p.method == 'official-login'
            ? 'accountMethodEmail'
            : 'accountMethodKey');

const novelAiRelayRecommendationUrl = 'https://nai.langbai.cc';

class NovelAiRelayRecommendation extends StatelessWidget {
  final bool compact;
  final bool iconOnly;
  const NovelAiRelayRecommendation({super.key, this.compact = false, this.iconOnly = false});

  @override
  Widget build(BuildContext context) => iconOnly ? IconButton(
    key: const ValueKey('novelai-relay-recommendation'),
    tooltip: _accountText(context, 'accountRelayRecommendation'),
    constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
    onPressed: () => _openRelayRecommendation(context),
    icon: Image.asset('assets/relay-brand/logo.png', width: 24, height: 24,
      key: const ValueKey('novelai-relay-logo'), semanticLabel: _accountText(context, 'accountRelayRecommendation')),
  ) : Semantics(
    button: true,
    child: Card(
      key: const ValueKey('novelai-relay-recommendation'),
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        dense: compact,
        leading: Image.asset('assets/relay-brand/logo.png',
            key: const ValueKey('novelai-relay-logo'),
            width: 24, height: 24, fit: BoxFit.contain,
            excludeFromSemantics: true),
        title: Text(_accountText(context, 'accountRelayRecommendation'), maxLines: compact ? 1 : 2, overflow: TextOverflow.ellipsis),
        subtitle: Text(compact ? 'nai.langbai.cc' : 'nai.langbai.cc · ${_accountText(context, 'accountRelayBrowserHint')}', maxLines: compact ? 1 : 3, overflow: TextOverflow.ellipsis),
        trailing: const Icon(Icons.open_in_new, size: 18),
        onTap: () => _openRelayRecommendation(context),
      ),
    ),
  );
}

class _RelayIntroSession { bool decisionMade = false; }
_RelayIntroSession? _relayIntroSession;

Future<void> _openRelayRecommendation(BuildContext context) async {
  if (_relayIntroSession != null) return;
  final session = _RelayIntroSession();
  _relayIntroSession = session;
  try {
    FocusManager.instance.primaryFocus?.unfocus();
    final app = context.read<AppState>();
    final reduce = app.settings.reduceMotion || MediaQuery.disableAnimationsOf(context);
    final enter = await showGeneralDialog<bool>(
      context: context, barrierDismissible: true,
      barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
      transitionDuration: reduce ? Duration.zero : const Duration(milliseconds: 180),
      pageBuilder: (dialogContext, _, __) => SafeArea(child: _RelayIntroductionDialog(
        onDecision: () => session.decisionMade = true,
        onDisposed: () { if (!session.decisionMade && identical(_relayIntroSession, session)) _relayIntroSession = null; },
      )),
      transitionBuilder: (dialogContext, animation, _, child) {
        if (app.settings.reduceMotion || MediaQuery.disableAnimationsOf(dialogContext)) return child;
        final curved = CurvedAnimation(parent: animation, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
        return FadeTransition(opacity: curved, child: ScaleTransition(
          scale: Tween<double>(begin: .97, end: 1).animate(curved), child: child));
      },
    );
    if (enter != true || !context.mounted) return;
    final opened = await launchUrl(Uri.parse(novelAiRelayRecommendationUrl), mode: LaunchMode.externalApplication);
    if (!opened) throw StateError('browser unavailable');
  } catch (_) {
    if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_accountText(context, 'accountRelayOpenFailed'))));
  } finally {
    if (identical(_relayIntroSession, session)) _relayIntroSession = null;
  }
}

class _RelayIntroductionDialog extends StatefulWidget {
  final VoidCallback onDecision, onDisposed;
  const _RelayIntroductionDialog({required this.onDecision, required this.onDisposed});
  @override
  State<_RelayIntroductionDialog> createState() => _RelayIntroductionDialogState();
}

class _RelayIntroductionDialogState extends State<_RelayIntroductionDialog> {
  bool settled = false;
  void finish(bool enter) {
    if (settled || !mounted) return;
    settled = true; widget.onDecision(); Navigator.of(context).pop(enter);
  }
  @override
  void dispose() { widget.onDisposed(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final language = context.watch<AppState>().settings.language;
    String t(String key) => studioAgentText(language, key);
    return AlertDialog(
      key: const ValueKey('relay-intro-dialog'), scrollable: true,
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      title: Row(children: [
        Image.asset('assets/relay-brand/logo.png', width: 40, height: 40, excludeFromSemantics: true),
        const SizedBox(width: 12),
        Expanded(child: Text(t('accountRelayRecommendation'))),
      ]),
      content: SizedBox(width: 400, child: Column(mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('nai.langbai.cc', style: Theme.of(context).textTheme.labelLarge),
          const SizedBox(height: 12), Text(t('accountRelayIntro')),
          const SizedBox(height: 16),
          ClipRRect(borderRadius: BorderRadius.circular(12), child: AspectRatio(
            aspectRatio: 1193 / 766, child: Image.asset('assets/relay-brand/site-preview.png',
              key: const ValueKey('relay-intro-preview'), fit: BoxFit.contain,
              semanticLabel: t('accountRelayPreviewAlt')))),
          const SizedBox(height: 6),
          Text(t('accountRelayPreviewCaption'), style: Theme.of(context).textTheme.bodySmall),
        ])),
      actions: [
        TextButton(key: const ValueKey('relay-intro-back'), autofocus: true,
          onPressed: () => finish(false), child: Text(t('accountRelayBack'))),
        FilledButton.icon(key: const ValueKey('relay-intro-visit'),
          onPressed: () => finish(true), icon: const Icon(Icons.open_in_new, size: 18),
          label: Text(t('accountRelayVisit'))),
      ],
    );
  }
}

class NovelAiAccountSelector extends StatelessWidget {
  const NovelAiAccountSelector({super.key, this.showManage = true});
  final bool showManage;
  @override
  Widget build(BuildContext context) {
    final (_, _, _, language) =
        context.select<AppState, (String?, String, bool, String)>(
      (s) => (
        s.naiAccounts.active?.profile.id,
        s.naiAccounts.profiles
            .map((p) => '${p.id}:${p.label}:${p.method}')
            .join('|'),
        s.naiAccountLocked,
        s.settings.language,
      ),
    );
    String t(String key) => studioAgentText(language, key);
    final state = context.read<AppState>(),
        profiles = state.naiAccounts.profiles;
    final active = state.naiAccounts.active?.profile,
        color = Theme.of(context).colorScheme;
    return Material(
        color: color.surfaceContainerLow,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            child: Row(children: [
              Icon(Icons.account_circle_outlined,
                  color: color.primary, size: 20),
              const SizedBox(width: 8),
              Expanded(
                  child: DropdownButton<String>(
                      isExpanded: true,
                      underline: const SizedBox.shrink(),
                      value: active?.id ?? '',
                      borderRadius: BorderRadius.circular(12),
                      items: [
                        DropdownMenuItem(
                            value: '',
                            child: Text(t('accountLoggedOut'),
                                overflow: TextOverflow.ellipsis)),
                        ...profiles.map((p) => DropdownMenuItem(
                            value: p.id,
                            child: Text(
                                '${p.label} · ${_accountMethod(context, p)}',
                                overflow: TextOverflow.ellipsis)))
                      ],
                      onChanged: state.naiAccountLocked
                          ? null
                          : (id) async {
                              try {
                                await state
                                    .activateNaiAccount(id == '' ? null : id);
                              } catch (_) {
                                if (context.mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                          content:
                                              Text(t('accountSwitchBusy'))));
                                }
                              }
                            })),
              if (state.naiAccountLocked)
                Tooltip(
                    message: t('accountLocked'),
                    child: const Icon(Icons.lock_outline, size: 18)),
              if (showManage)
                TextButton.icon(
                    icon: const Icon(Icons.manage_accounts_outlined, size: 18),
                    label: Text(t('accountManage')),
                    onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                            builder: (_) => const NovelAiAccountsScreen())))
            ])));
  }
}

class _VerificationMessage {
  final bool ok;
  final String title, detail;
  _VerificationMessage(this.ok, this.title, this.detail);
}

class NovelAiAccountsScreen extends StatefulWidget {
  const NovelAiAccountsScreen({super.key});
  @override
  State<NovelAiAccountsScreen> createState() => _NovelAiAccountsScreenState();
}

class _NovelAiAccountsScreenState extends State<NovelAiAccountsScreen> {
  final label = TextEditingController(),
      token = TextEditingController(),
      email = TextEditingController(),
      password = TextEditingController(),
      api = TextEditingController(),
      image = TextEditingController();
  String t(String key, {String? name}) =>
      _accountText(context, key, name: name);
  String method = 'token', relayProtocol = 'native';
  final relayModel = TextEditingController();
  bool submitting = false, showInputKey = false, initialized = false;
  final visibleKeys = <String>{};
  final results = <String, _VerificationMessage>{};
  _VerificationMessage? message;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!initialized) {
      label.text = context.read<AppState>().naiAccounts.nextLabel;
      initialized = true;
    }
  }

  @override
  void dispose() {
    for (final c in [label, token, email, password, api, image, relayModel]) {
      c.dispose();
    }
    super.dispose();
  }

  _VerificationMessage failure(Object error) {
    if (error is NovelAiOfficialAuthFailure) {
      final key = switch (error.code) {
        'otp-unsupported' => 'accountLoginOtp',
        'challenge' => 'accountLoginChallenge',
        'rate-limited' => 'accountLoginRateLimited',
        'invalid-response' => 'accountLoginInvalidResponse',
        'network' => 'accountLoginNetwork',
        _ => 'accountLoginRejected'
      };
      return _VerificationMessage(false, t('accountFailed'),
          '${error.status != null ? 'HTTP ${error.status} · ' : ''}${t(key)}');
    }
    final text = error is FormatException ? error.message.toString() : '';
    final match =
        RegExp(r'NAI_ACCOUNT_VALIDATION:([a-z-]+):(\d+)(?::(/user/data|/user/subscription|/v1/models))?').firstMatch(text);
    final detail = match == null
        ? t('accountSaveFailed')
        : '${match.group(3) != null ? 'GET ${match.group(3)} · ' : ''}${match.group(2) != '0' ? 'HTTP ${match.group(2)} · ' : ''}${switch (match.group(1)) {
            'unsupported' => t('accountUnsupported'),
            'auth' => t('accountAuthFailed'),
            'invalid-response' => t('accountInvalidResponse'),
            'network' => t('accountValidationNetwork'),
            _ => t('accountValidationFailed')
          }}';
    return _VerificationMessage(false, t('accountFailed'), detail);
  }

  Future<void> save() async {
    if (submitting) return;
    final state = context.read<AppState>(), secret = password.text;
    password.clear();
    setState(() => submitting = true);
    try {
      await state.addNaiAccount(
          label: label.text,
          method: method,
          token: token.text,
          email: email.text,
          password: secret,
          apiBaseUrl: api.text,
          imageBaseUrl: image.text,
          relayProtocol: method == 'relay' ? relayProtocol : null,
          relayModel: method == 'relay' && relayProtocol == 'openai-images' ? relayModel.text : null);
      if (!mounted) return;
      setState(() {
        message = _VerificationMessage(
            true, t('accountSaved'), t('accountSavedDetail'));
        token.clear();
        email.clear();
        label.text = state.naiAccounts.nextLabel;
      });
    } catch (error) {
      if (mounted) setState(() => message = failure(error));
    } finally {
      if (mounted) setState(() => submitting = false);
    }
  }

  Widget status(_VerificationMessage value) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final fg = value.ok
        ? (dark ? Colors.greenAccent.shade100 : Colors.green.shade800)
        : Theme.of(context).colorScheme.error;
    return Container(
        margin: const EdgeInsets.only(top: 10),
        decoration: BoxDecoration(
            color: fg.withOpacity(.08),
            border: Border.all(color: fg.withOpacity(.4)),
            borderRadius: BorderRadius.circular(12)),
        child: ExpansionTile(
            iconColor: fg,
            textColor: fg,
            collapsedIconColor: fg,
            collapsedTextColor: fg,
            leading: Icon(
                value.ok ? Icons.check_circle_outline : Icons.error_outline,
                color: fg),
            title: Text(value.title),
            childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            children: [
              Align(
                  alignment: Alignment.centerLeft,
                  child: Text(value.detail, style: TextStyle(color: fg)))
            ]));
  }

  Widget account(NovelAiAccount p, bool locked, AppState state) {
    final active = state.naiAccounts.active?.profile.id == p.id,
        cache = active ? state.account : state.naiAccounts.cachedSummary(p.id);
    return Card(
        child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(p.label, style: Theme.of(context).textTheme.titleMedium),
                  Text(_accountMethod(context, p),
                      style: Theme.of(context).textTheme.bodySmall),
                  if(p.relay && NovelAiAccount.operationMismatch(p.relayProtocol,p.apiBaseUrl,p.imageBaseUrl)) Text(t('accountOperationMismatch')),
                  if(p.relay) SelectableText("${t('accountGenerationEndpoint')}: POST ${NovelAiAccount.preview(p.relayProtocol,p.apiBaseUrl,p.imageBaseUrl)}") else Text(p.imageBaseUrl,
                      maxLines: 2, overflow: TextOverflow.ellipsis),
                  if (cache.anlasBalance != null)
                    Text(
                        'Anlas: ${cache.anlasBalance}${cache.stale ? t('accountCached') : ''}'),
                  const SizedBox(height: 8),
                  Row(children: [
                    Expanded(
                        child: InputDecorator(
                            decoration: const InputDecoration(
                                labelText: 'API Token',
                                border: OutlineInputBorder()),
                            child: visibleKeys.contains(p.id)
                                ? SelectableText(state.naiAccounts.reveal(p.id),
                                    maxLines: 2)
                                : const Text('••••••••••'))),
                    IconButton(
                        tooltip: visibleKeys.contains(p.id)
                            ? t('accountHideKey')
                            : t('accountViewKey'),
                        icon: Icon(visibleKeys.contains(p.id)
                            ? Icons.visibility_off_outlined
                            : Icons.visibility_outlined),
                        onPressed: () => setState(() =>
                            visibleKeys.contains(p.id)
                                ? visibleKeys.remove(p.id)
                                : visibleKeys.add(p.id))),
                    IconButton(
                        tooltip: t('accountCopyKey'),
                        icon: const Icon(Icons.copy_outlined),
                        onPressed: () async {
                          await Clipboard.setData(ClipboardData(
                              text: state.naiAccounts.reveal(p.id)));
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text(t('accountKeyCopied'))));
                          }
                        })
                  ]),
                  Wrap(spacing: 8, children: [
                    TextButton(
                        onPressed: locked || active
                            ? null
                            : () async {
                                try {
                                  await state.activateNaiAccount(p.id);
                                } catch (_) {
                                  if (mounted) {
                                    setState(() => message =
                                        _VerificationMessage(
                                            false,
                                            t('accountNotSwitched'),
                                            t('accountBusy')));
                                  }
                                }
                              },
                        child: Text(
                            active ? t('accountCurrent') : t('accountUse'))),
                    TextButton(
                        onPressed: locked
                            ? null
                            : () async {
                                setState(() => submitting = true);
                                try {
                                  final summary =
                                      await state.verifyNaiAccount(p.id);
                                  if (mounted) {
                                    setState(() => results[
                                        p
                                            .id] = _VerificationMessage(
                                        true,
                                        t('accountVerified'),
                                        summary.anlasBalance == null
                                            ? t('accountNoBalance')
                                            : t('accountBalanceVerified',
                                                name:
                                                    '${summary.anlasBalance}')));
                                  }
                                } catch (error) {
                                  if (mounted) {
                                    setState(
                                        () => results[p.id] = failure(error));
                                  }
                                } finally {
                                  if (mounted) {
                                    setState(() => submitting = false);
                                  }
                                }
                              },
                        child: Text(t('accountVerify'))),
                    TextButton(
                        onPressed: locked
                            ? null
                            : () async {
                                final yes = await showDialog<bool>(
                                    context: context,
                                    builder: (ctx) => AlertDialog(
                                            title: Text(t('accountDeleteTitle',
                                                name: p.label)),
                                            content:
                                                Text(t('accountDeleteDetail')),
                                            actions: [
                                              TextButton(
                                                  onPressed: () =>
                                                      Navigator.pop(ctx, false),
                                                  child:
                                                      Text(t('accountCancel'))),
                                              TextButton(
                                                  onPressed: () =>
                                                      Navigator.pop(ctx, true),
                                                  child:
                                                      Text(t('accountDelete')))
                                            ]));
                                if (yes != true) return;
                                try {
                                  await state.removeNaiAccount(p.id);
                                  visibleKeys.remove(p.id);
                                  results.remove(p.id);
                                } catch (_) {
                                  if (mounted) {
                                    setState(() => message =
                                        _VerificationMessage(
                                            false,
                                            t('accountNotDeleted'),
                                            t('accountDeleteFailed')));
                                  }
                                }
                              },
                        child: Text(t('accountDelete')))
                  ]),
                  if (results[p.id] != null) status(results[p.id]!)
                ])));
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>(),
        locked = state.naiAccountLocked || submitting;
    final invalidRoute=method=='relay' && NovelAiAccount.operationMismatch(relayProtocol,api.text,image.text);
    final draft=method=='relay'?NovelAiAccount.preview(relayProtocol,api.text,image.text):'';
    Widget field(TextEditingController c, String title,
            {bool secret = false, String? hint}) =>
        Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: TextField(
                controller: c,
                onChanged: c==api||c==image ? (_) => setState(() {}) : null,
                enabled: !locked,
                obscureText: secret && !showInputKey,
                autocorrect: false,
                enableSuggestions: !secret,
                decoration: InputDecoration(
                    labelText: title,
                    hintText: hint,
                    border: const OutlineInputBorder(),
                    suffixIcon: secret
                        ? IconButton(
                            tooltip: showInputKey
                                ? t('accountHideKey')
                                : t('accountViewKey'),
                            onPressed: () =>
                                setState(() => showInputKey = !showInputKey),
                            icon: Icon(showInputKey
                                ? Icons.visibility_off_outlined
                                : Icons.visibility_outlined))
                        : null)));
    return Scaffold(
        appBar: AppBar(title: studioAppBarTitle(context, Text(t('accountManager')))),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          const NovelAiRelayRecommendation(),
          const SizedBox(height: 12),
          if (state.lastRelayImportNotice case final relayNotice?) ...[
            status(_VerificationMessage(
              !relayImportNoticeIsError(relayNotice.status),
              relayImportNoticeIsError(relayNotice.status)
                  ? t('accountFailed')
                  : t('accountSaved'),
              relayImportNoticeText(state.settings.language, relayNotice.status),
            )),
            const SizedBox(height: 12),
          ],
          const NovelAiAccountSelector(showManage: false),
          const SizedBox(height: 12),
          Text(t('accountSecurityHint')),
          for (final p in state.naiAccounts.profiles) account(p, locked, state),
          const Divider(),
          Text(t('accountAdd')),
          Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: SegmentedButton<String>(
                  segments: [
                    ButtonSegment(
                        value: 'token',
                        icon: MediaQuery.sizeOf(context).width < 370
                            ? null
                            : const Icon(Icons.key_outlined, size: 16),
                        label: Text(t('accountOfficialShort'))),
                    ButtonSegment(
                        value: 'official-login',
                        icon: MediaQuery.sizeOf(context).width < 370
                            ? null
                            : const Icon(Icons.mail_outline, size: 16),
                        label: Text(t('accountEmailShort'))),
                    ButtonSegment(
                        value: 'relay',
                        icon: MediaQuery.sizeOf(context).width < 370
                            ? null
                            : const Icon(Icons.public, size: 16),
                        label: Text(t('accountRelayShort')))
                  ],
                  selected: {
                    method
                  },
                  onSelectionChanged: locked
                      ? null
                      : (values) {
                          FocusManager.instance.primaryFocus?.unfocus();
                          password.clear();
                          token.clear();
                          setState(() => method = values.single);
                        })),
          AnimatedSwitcher(
              duration: MediaQuery.of(context).disableAnimations
                  ? Duration.zero
                  : AppMotion.standard,
              child: Align(
                  key: ValueKey(method),
                  alignment: Alignment.centerLeft,
                  child: Text(method == 'relay'
                      ? t('accountRelayHint')
                      : method == 'official-login'
                          ? t('accountEmailHint')
                          : t('accountOfficialHint')))),
          field(label, t('accountLabel')),
          if (method == 'official-login') ...[
            field(email, t('accountEmail')),
            field(password, t('accountPassword'), secret: true)
          ] else
            field(
                token,
                method == 'relay'
                    ? t('accountRelayKey')
                    : t('accountMethodKey'),
                secret: true),
          if (method == 'relay') ...[
            DropdownButtonFormField<String>(
              key: const ValueKey('account-relay-protocol'),
              decoration: InputDecoration(labelText: t('accountRelayProtocol')),
              isExpanded: true, value: relayProtocol,
              items: [
                DropdownMenuItem(value: 'native', child: Text(t('accountRelayNative'))),
                DropdownMenuItem(value: 'models', child: Text(t('accountRelayModels'))),
                DropdownMenuItem(value: 'openai-images', child: Text(t('accountRelayOpenAi'))),
              ],
              onChanged: submitting ? null : (v) => setState(() { relayProtocol = v!; message = null; }),
            ),
            if (relayProtocol != 'native') Text(t(relayProtocol == 'models'
                ? 'accountRelayModelsHelp' : 'accountRelayOpenAiHelp')),
            field(api, t('accountApiAddress'), hint: 'https://relay.example'),
            Text(t('accountAddressHint')),
            if (relayProtocol == 'openai-images') field(relayModel, t('accountRelayModel')) else field(image, t('accountImageAddress'),
                hint: 'https://images.relay.example'),
            if(invalidRoute) Text(t('accountOperationMismatch')) else if(draft.isNotEmpty) SelectableText("${t('accountGenerationEndpoint')}: POST $draft")
          ],
          FilledButton(
              onPressed: locked || invalidRoute ? null : save,
              child: Text(
                  submitting ? t('accountVerifying') : t('accountVerifySave'))),
          if (message != null) status(message!)
        ]));
  }
}
