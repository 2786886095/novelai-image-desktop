import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:path_provider/path_provider.dart';

import 'relay_account_import.dart';

const relayImportJournalMaxEntries = 10000;
const relayImportQueueMaxLength = 16;
const relayImportCodeMaxAge = Duration(seconds: 90);
const relayImportJournalFileName = 'relay-import-seen-v1.json';

final _sha256HexPattern = RegExp(r'^[a-f0-9]{64}$');

/// Persists only SHA-256 hex digests of seen high-entropy import codes before
/// any network I/O. Fails closed if the journal is corrupt, full, or unwritable;
/// never auto-clears history and never writes raw URLs, codes, or API keys.
Future<bool> Function(String digest) createRelayCodeJournal({
  FutureOr<File> Function()? resolveFile,
}) {
  Future<File> defaultFile() async {
    final dir = await getApplicationSupportDirectory();
    return File('${dir.path}${Platform.pathSeparator}$relayImportJournalFileName');
  }

  return (String digest) async {
    if (!_sha256HexPattern.hasMatch(digest)) {
      throw const FormatException('Invalid import code digest');
    }
    final file = await (resolveFile != null ? resolveFile() : defaultFile());
    var entries = <String>[];
    if (await file.exists()) {
      final raw = await file.readAsString();
      final parsed = jsonDecode(raw);
      if (parsed is! List ||
          parsed.length > relayImportJournalMaxEntries ||
          !parsed.every(
            (item) => item is String && _sha256HexPattern.hasMatch(item),
          )) {
        throw const FormatException('Import journal unavailable');
      }
      entries = List<String>.from(parsed);
    }
    if (entries.contains(digest)) {
      return false;
    }
    if (entries.length >= relayImportJournalMaxEntries) {
      throw StateError('Import journal full');
    }
    await file.parent.create(recursive: true);
    final tmp = File('${file.path}.${generateRelayImportId()}.tmp');
    try {
      await tmp.writeAsString(
        jsonEncode([...entries, digest]),
        mode: FileMode.writeOnly,
        flush: true,
      );
      await tmp.rename(file.path);
    } finally {
      try {
        if (await tmp.exists()) {
          await tmp.delete();
        }
      } catch (_) {
        // Best-effort cleanup of temp file.
      }
    }
    return true;
  };
}

class _QueuedRelayCode {
  String code;
  final DateTime receivedAt;

  _QueuedRelayCode(this.code, this.receivedAt);
}

/// Serializes incoming OS protocol deliveries, buffers links received before
/// app initialization completes, deduplicates repeated deliveries by SHA-256,
/// marks codes durably before network I/O, and never logs or leaks secrets.
class RelayLinkInbox {
  final FutureOr<bool> Function(String digest) markSeen;
  final Future<RelayImportNotice> Function(RelayExchangeAccount account) save;
  final void Function(RelayImportNotice notice) notify;
  final Future<RelayExchangeAccount> Function(String code) exchange;
  final DateTime Function() now;
  final String Function() nextId;

  final Set<String> _seen = <String>{};
  final List<_QueuedRelayCode> _pending = <_QueuedRelayCode>[];
  bool _ready = false;
  bool _running = false;
  bool _disposed = false;
  Completer<void>? _drainCompleter;

  RelayLinkInbox({
    required this.markSeen,
    required this.save,
    required this.notify,
    Future<RelayExchangeAccount> Function(String code)? exchange,
    DateTime Function()? now,
    String Function()? nextId,
  })  : exchange = exchange ?? ((code) => exchangeRelayCode(code)),
        now = now ?? DateTime.now,
        nextId = nextId ?? generateRelayImportId;

  bool get hasPending => _pending.isNotEmpty || _running;

  void _emitStatus(RelayImportStatus status) {
    if (_disposed) return;
    try {
      notify(RelayImportNotice(
        id: nextId(),
        status: status,
        selected: false,
      ));
    } catch (_) {
      // Never forward untrusted errors to logs.
    }
  }

  void receive(Object? value) {
    if (_disposed) return;
    final code = relayImportCode(value);
    if (code == null) {
      _emitStatus(RelayImportStatus.invalidLink);
      return;
    }
    final digest = sha256.convert(utf8.encode(code)).toString();
    if (_seen.contains(digest)) {
      return;
    }
    if (_seen.length >= relayImportJournalMaxEntries ||
        _pending.length >= relayImportQueueMaxLength) {
      _emitStatus(RelayImportStatus.failed);
      return;
    }
    rememberRelaySecret(code);
    _seen.add(digest);
    _pending.add(_QueuedRelayCode(code, now()));
    unawaited(_drain());
  }

  void ready() {
    if (_disposed) return;
    _ready = true;
    unawaited(_drain());
  }

  void dispose() {
    _disposed = true;
    for (final item in _pending) {
      item.code = '';
    }
    _pending.clear();
  }

  Future<void> settled() async {
    while (_running || (_ready && _pending.isNotEmpty && !_disposed)) {
      final completer = _drainCompleter;
      if (completer != null) {
        await completer.future;
      } else {
        await Future<void>.delayed(const Duration(milliseconds: 1));
      }
    }
  }

  Future<void> _drain() async {
    if (!_ready || _running || _disposed) return;
    _running = true;
    final completer = Completer<void>();
    _drainCompleter = completer;
    try {
      while (_pending.isNotEmpty && !_disposed) {
        final item = _pending.removeAt(0);
        try {
          if (now().difference(item.receivedAt) > relayImportCodeMaxAge) {
            _emitStatus(RelayImportStatus.failed);
            continue;
          }
          final digest = sha256.convert(utf8.encode(item.code)).toString();
          final fresh = await markSeen(digest);
          if (!fresh) {
            _emitStatus(RelayImportStatus.failed);
            continue;
          }
          final account = await exchange(item.code);
          try {
            final notice = await save(account);
            if (!_disposed) {
              try {
                notify(notice);
              } catch (_) {
                // Never forward untrusted errors to logs.
              }
            }
          } finally {
            account.token = '';
          }
        } on RelayExchangeUnavailableException {
          _emitStatus(RelayImportStatus.unavailable);
        } catch (_) {
          _emitStatus(RelayImportStatus.failed);
        } finally {
          item.code = '';
        }
      }
    } finally {
      _running = false;
      _drainCompleter = null;
      if (!completer.isCompleted) {
        completer.complete();
      }
    }
  }
}
