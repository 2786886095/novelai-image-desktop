import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';

import 'novelai_bounded_http.dart';

const relayOrigin = 'https://nai.langbai.cc';
const relayExchangeUrl = '$relayOrigin/api/workbench/import/exchange';
const relayAccountName = 'Langbai Novelai生图';

enum RelayImportStatus {
  imported,
  savedBusy,
  invalidLink,
  unavailable,
  failed,
}

class RelayImportNotice {
  final String id;
  final RelayImportStatus status;
  final bool selected;
  final bool reused;
  final bool? balanceRefreshed;

  const RelayImportNotice({
    required this.id,
    required this.status,
    required this.selected,
    this.reused = false,
    this.balanceRefreshed,
  });
}

class RelayExchangeAccount {
  final String label;
  final String apiBaseUrl;
  final String imageBaseUrl;
  String token;

  RelayExchangeAccount({
    required this.label,
    required this.apiBaseUrl,
    required this.imageBaseUrl,
    required this.token,
  });
}

class RelayExchangeUnavailableException implements Exception {
  const RelayExchangeUnavailableException();

  @override
  String toString() => 'Relay exchange unavailable';
}

class RelayExchangeFailedException implements Exception {
  final String message;
  const RelayExchangeFailedException([this.message = 'Relay exchange failed']);

  @override
  String toString() => message;
}

final _relayLinkPattern =
    RegExp(r'^langbai-novelai://relay/import\?code=([A-Za-z0-9_-]{43})$');
final _relayCodePattern = RegExp(r'^[A-Za-z0-9_-]{43}$');
final _controlOrSpacePattern = RegExp(r'[\x00-\x20\x7f]');
final _jsonContentTypePattern =
    RegExp(r'^application/json(?:\s*;|$)', caseSensitive: false);
final _relaySchemeRedactPattern =
    RegExp(r'''langbai-novelai:[^\s"'<>]*''', caseSensitive: false);
final _codeQueryRedactPattern =
    RegExp(r'([?&]code=)[A-Za-z0-9_-]{20,}', caseSensitive: false);

final _rememberedRelaySecrets = <String>[];
const _maxRememberedRelaySecrets = 64;

/// Registers a short-lived import code or API token for process-wide redaction.
void rememberRelaySecret(String value) {
  final secret = value.trim();
  if (secret.length < 8) return;
  _rememberedRelaySecrets.remove(secret);
  _rememberedRelaySecrets.add(secret);
  while (_rememberedRelaySecrets.length > _maxRememberedRelaySecrets) {
    _rememberedRelaySecrets.removeAt(0);
  }
}

/// Scrubs any `langbai-novelai://` URI, import code query parameter, or
/// remembered relay token before text reaches logs or UI surfaces.
String redactRelayImportSecrets(String value) {
  if (value.isEmpty) return value;
  var safe = value
      .replaceAll(_relaySchemeRedactPattern, '[relay-import-link]')
      .replaceAllMapped(
          _codeQueryRedactPattern, (match) => '${match.group(1)}[redacted]');
  for (final secret in _rememberedRelaySecrets) {
    if (safe.contains(secret)) {
      safe = safe.replaceAll(secret, '[redacted]');
    }
  }
  return safe;
}

String generateRelayImportId() {
  final rand = Random.secure();
  final hex = List.generate(
    16,
    (_) => rand.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}

/// Deliberately exact syntax. No alternative hosts, extra parameters, ports,
/// userinfo, fragments, percent-encoded aliases, or embedded API keys.
String? relayImportCode(Object? value) {
  if (value is! String) return null;
  return _relayLinkPattern.firstMatch(value)?.group(1);
}

RelayExchangeAccount parseRelayExchange(Object? value) {
  Never fail() => throw const FormatException('Invalid relay exchange response');
  if (value is! Map) fail();
  final version = value['version'];
  final type = value['type'];
  final name = value['name'];
  final apiToken = value['apiToken'];
  final apiUrl = value['apiUrl'];
  final imageApiUrl = value['imageApiUrl'];
  if (version is! int ||
      version != 1 ||
      type != 'novelai-relay' ||
      name != relayAccountName ||
      apiToken is! String ||
      apiToken.trim().isEmpty ||
      apiToken != apiToken.trim() ||
      apiToken.length > 16384 ||
      _controlOrSpacePattern.hasMatch(apiToken)) {
    fail();
  }
  for (final field in [apiUrl, imageApiUrl]) {
    if (field != relayOrigin && field != '$relayOrigin/') {
      fail();
    }
  }
  rememberRelaySecret(apiToken);
  return RelayExchangeAccount(
    label: relayAccountName,
    apiBaseUrl: relayOrigin,
    imageBaseUrl: relayOrigin,
    token: apiToken,
  );
}

const _okStatuses = <int>{
  200,
  201,
  202,
  203,
  204,
  205,
  206,
  207,
  208,
  226,
};

/// Exactly one fixed JSON POST. No cookies, Origin, Authorization, query
/// parameters, redirects, response-body error disclosure, or retries.
Future<RelayExchangeAccount> exchangeRelayCode(
  String code, {
  FutureOr<http.Client> Function(Uri uri)? openClient,
  Duration timeout = const Duration(seconds: 15),
}) async {
  if (!_relayCodePattern.hasMatch(code)) {
    throw const RelayExchangeFailedException('Invalid import code');
  }
  final uri = Uri.parse(relayExchangeUrl);
  final request = http.Request('POST', uri)
    ..headers['Content-Type'] = 'application/json'
    ..headers['Accept'] = 'application/json'
    ..bodyBytes = utf8.encode(jsonEncode({'code': code}))
    ..followRedirects = false
    ..maxRedirects = 0;

  final http.Response response;
  try {
    response = await novelAiBoundedRequest(
      openClient: () => openClient != null
          ? openClient(uri)
          : IOClient(HttpClient()..idleTimeout = const Duration(seconds: 20)),
      request: request,
      timeout: timeout,
      maxResponseBytes: 64 * 1024,
      bodyStatuses: _okStatuses,
    );
  } on RelayExchangeUnavailableException {
    rethrow;
  } catch (_) {
    throw const RelayExchangeFailedException();
  }

  if (response.statusCode < 200 || response.statusCode >= 300) {
    if (response.statusCode == 404 ||
        response.statusCode == 501 ||
        response.statusCode == 503) {
      throw const RelayExchangeUnavailableException();
    }
    throw const RelayExchangeFailedException();
  }

  final contentType = response.headers['content-type'] ?? '';
  if (!_jsonContentTypePattern.hasMatch(contentType)) {
    throw const RelayExchangeUnavailableException();
  }

  final Object? decoded;
  try {
    decoded = jsonDecode(utf8.decode(response.bodyBytes));
  } catch (_) {
    throw const FormatException('Invalid relay exchange response');
  }
  return parseRelayExchange(decoded);
}
