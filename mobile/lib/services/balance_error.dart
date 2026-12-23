import 'dart:convert';
import 'novelai_accounts.dart';

const int _maxBalanceBodyBytes = 8192;
const int _maxSafeBalanceInt = 9007199254740991;

final RegExp _htmlStartPattern = RegExp(
  r'^\s*(?:<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>])',
  caseSensitive: false,
);

final RegExp _insufficientTextPattern = RegExp(
  r'not\s+enough\s+anlas|insufficient\s+(?:balance|anlas|points?|credits?)|余额不足|积分不足|餘額不足|積分不足',
  caseSensitive: false,
);

const List<String> _remainingKeys = [
  'balance',
  'remaining',
  'remainingPoints',
  'remaining_points',
  'available',
  'availablePoints',
  'available_points',
  'currentBalance',
  'current_balance',
  'pointsLeft',
  'points_left',
  'anlas',
  'anlasBalance',
  'anlas_balance',
];

const List<String> _requiredKeys = [
  'required',
  'requiredPoints',
  'required_points',
  'needed',
  'neededPoints',
  'needed_points',
  'cost',
  'price',
  'amount',
  'requiredAnlas',
  'required_anlas',
];

/// Safe, redacted classification of a balance/points exhaustion error.
/// Never contains raw response text, HTML, or credentials.
class InsufficientBalanceDetail {
  final bool isRelay;
  final int? statusCode;
  final String? code;
  final int? remaining;
  final int? required;
  final String message;

  const InsufficientBalanceDetail({
    required this.isRelay,
    required this.message,
    this.statusCode,
    this.code,
    this.remaining,
    this.required,
  });
}

/// UI-facing alert state shown in a prominent dialog and persistent banner.
class InsufficientBalanceAlert {
  final bool isRelay;
  final int? statusCode;
  final String message;
  final int? remainingBalance;
  final int? requiredPoints;
  final String? relayRechargeUrl;
  final String? accountLabel;

  const InsufficientBalanceAlert({
    required this.isRelay,
    required this.message,
    this.statusCode,
    this.remainingBalance,
    this.requiredPoints,
    this.relayRechargeUrl,
    this.accountLabel,
  });

  InsufficientBalanceAlert copyWith({
    int? remainingBalance,
    int? requiredPoints,
  }) =>
      InsufficientBalanceAlert(
        isRelay: isRelay,
        statusCode: statusCode,
        message: message,
        remainingBalance: remainingBalance ?? this.remainingBalance,
        requiredPoints: requiredPoints ?? this.requiredPoints,
        relayRechargeUrl: relayRechargeUrl,
        accountLabel: accountLabel,
      );
}

int? _safeNonNegativeInt(Object? value) {
  if (value is bool || value == null) return null;
  if (value is int) {
    return value >= 0 && value <= _maxSafeBalanceInt ? value : null;
  }
  if (value is num) {
    if (!value.isFinite || value < 0 || value > _maxSafeBalanceInt) return null;
    final rounded = value.round();
    return (value - rounded).abs() < 1e-6 ? rounded : null;
  }
  if (value is String) {
    final trimmed = value.trim();
    if (!RegExp(r'^\d{1,16}$').hasMatch(trimmed)) return null;
    final parsed = int.tryParse(trimmed);
    return parsed != null && parsed >= 0 && parsed <= _maxSafeBalanceInt
        ? parsed
        : null;
  }
  return null;
}

int? _extractSafeNumber(List<Map<dynamic, dynamic>> maps, List<String> keys) {
  for (final map in maps) {
    for (final key in keys) {
      if (!map.containsKey(key)) continue;
      final parsed = _safeNonNegativeInt(map[key]);
      if (parsed != null) return parsed;
    }
  }
  return null;
}

String formatInsufficientBalanceMessage({
  required bool isRelay,
  int? remaining,
  int? required,
}) {
  final base = isRelay
      ? '站内积分已耗尽/不足，未扣分，请前往中转站充值后再试'
      : 'Anlas 余额不足，请补充后再试';
  final unit = isRelay ? '积分' : 'Anlas';
  if (remaining != null && required != null) {
    return '$base（当前剩余 $remaining $unit，本次需要 $required $unit）';
  }
  if (remaining != null) {
    return '$base（当前剩余 $remaining $unit）';
  }
  if (required != null) {
    return '$base（本次需要 $required $unit）';
  }
  return base;
}

/// Strictly classifies non-2xx balance/points exhaustion responses without
/// echoing raw upstream prose, tokens, or HTML.
InsufficientBalanceDetail? parseInsufficientBalance(
  int? statusCode,
  List<int>? bodyBytes, {
  required bool isRelay,
}) {
  if (statusCode != null && statusCode >= 200 && statusCode < 300) {
    return null;
  }
  final bounded = bodyBytes == null || bodyBytes.isEmpty
      ? const <int>[]
      : (bodyBytes.length <= _maxBalanceBodyBytes
          ? bodyBytes
          : bodyBytes.sublist(0, _maxBalanceBodyBytes));
  final text =
      bounded.isEmpty ? '' : utf8.decode(bounded, allowMalformed: true).trim();
  final isHtml = text.isNotEmpty && _htmlStartPattern.hasMatch(text);

  String? code;
  int? remaining;
  int? required;
  var matched = false;

  if (text.isNotEmpty && !isHtml) {
    try {
      final decoded = jsonDecode(text);
      if (decoded is Map) {
        final errorMap = decoded['error'] is Map ? decoded['error'] as Map : null;
        final dataMap = decoded['data'] is Map ? decoded['data'] as Map : null;
        final detailsMap =
            decoded['details'] is Map ? decoded['details'] as Map : null;
        final errorDetailsMap = errorMap?['details'] is Map
            ? errorMap!['details'] as Map
            : null;
        final rawCode = errorMap?['code'] ?? decoded['code'];
        if (rawCode is String && rawCode.trim().isNotEmpty) {
          code = rawCode.trim().toUpperCase();
        }
        // Preserve upstream station capacity wait contract (not user balance).
        if (code == 'UPSTREAM_ANLAS_INSUFFICIENT') {
          return null;
        }
        final maps = <Map<dynamic, dynamic>>[
          decoded,
          if (errorMap != null) errorMap,
          if (detailsMap != null) detailsMap,
          if (errorDetailsMap != null) errorDetailsMap,
          if (dataMap != null) dataMap,
        ];
        remaining = _extractSafeNumber(maps, _remainingKeys);
        required = _extractSafeNumber(maps, _requiredKeys);

        if (code == 'INSUFFICIENT_BALANCE') {
          matched = true;
        } else {
          final candidates = <Object?>[
            errorMap?['message'],
            decoded['message'],
            decoded['detail'],
            if (decoded['error'] is String) decoded['error'],
          ];
          for (final item in candidates) {
            if (item is String && _insufficientTextPattern.hasMatch(item)) {
              matched = true;
              break;
            }
          }
        }
      }
    } on FormatException {
      if (_insufficientTextPattern.hasMatch(text)) {
        matched = true;
      }
    }
  }

  if (statusCode == 402) {
    matched = true;
  }

  if (!matched) return null;

  return InsufficientBalanceDetail(
    isRelay: isRelay,
    statusCode: statusCode,
    code: code,
    remaining: remaining,
    required: required,
    message: formatInsufficientBalanceMessage(
      isRelay: isRelay,
      remaining: remaining,
      required: required,
    ),
  );
}

/// Returns a safe HTTPS origin for opening the relay's recharge page.
String? safeRelayRechargeUrl(NovelAiAccount? profile) {
  if (profile == null || !profile.relay) return null;
  for (final raw in [profile.apiBaseUrl, profile.imageBaseUrl]) {
    final uri = Uri.tryParse(raw.trim());
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      continue;
    }
    final host = uri.host.toLowerCase();
    if (host == 'novelai.net' || host.endsWith('.novelai.net')) continue;
    return Uri(
      scheme: 'https',
      host: uri.host,
      port: uri.hasPort && uri.port != 443 ? uri.port : null,
    ).toString();
  }
  return null;
}
