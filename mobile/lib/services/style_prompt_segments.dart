import '../i18n/app_locales.dart';
import '../models/nai_models.dart';

const double defaultStyleWeightStep = 0.05;

final _weightBlockRe = RegExp(r'^(-?\d+(?:\.\d+)?)\s*::([\s\S]*?)\s*::$');
final _leadingWeightRe = RegExp(r'^(-?\d+(?:\.\d+)?)\s*::\s*([\s\S]+)$');
final _trailingColonRe = RegExp(r'\s*::$');
final _openerBeforeColonRe = RegExp(r'(?:^|[\s,，])(-?\d+(?:\.\d+)?)\s*$');
final _nestedNumOnlyRe = RegExp(r'^\s*-?\d+(?:\.\d+)?\s*$');
final _artistPrefixRe = RegExp(r'^artist\s*:\s*(.+)$', caseSensitive: false);
final _artistAnyRe = RegExp(r'\bartist\s*:', caseSensitive: false);
final _edgeBracketsRe = RegExp(r'^[{[(]+|[}\])]+$');
final _spacesRe = RegExp(r'\s+');

class StylePromptSubItem {
  final String id;
  final String raw;
  final String content;
  final double? weight;
  final String label;
  final bool isArtistTag;

  const StylePromptSubItem({
    required this.id,
    required this.raw,
    required this.content,
    required this.weight,
    required this.label,
    required this.isArtistTag,
  });
}

class StylePromptSegment {
  final String id;
  final String raw;
  final String content;
  final double? weight;
  final String label;
  final bool isArtistTag;
  final StylePromptPreset? preset;
  final String? coverPath;
  final List<StylePromptSubItem> children;
  final bool outerWrapped;

  const StylePromptSegment({
    required this.id,
    required this.raw,
    required this.content,
    required this.weight,
    required this.label,
    required this.isArtistTag,
    this.preset,
    this.coverPath,
    required this.children,
    required this.outerWrapped,
  });
}

double _round2(double value) => (value * 100).round() / 100.0;

String _normalizeAtom(String value) =>
    value.trim().replaceAll(_spacesRe, ' ').toLowerCase();

String formatStyleWeight(double weight) {
  final clamped = _round2(weight.clamp(0.05, 3.0).toDouble());
  return clamped.toStringAsFixed(2).replaceFirst(RegExp(r'\.?0+$'), '');
}

({double? weight, String content}) unwrapStyleWeight(String raw) {
  var current = raw.trim();
  if (current.isEmpty) return (weight: null, content: '');

  double? lastWeight;
  for (var depth = 0; depth < 4; depth += 1) {
    final match = _weightBlockRe.firstMatch(current);
    if (match == null) break;
    final weight = double.tryParse(match.group(1) ?? '');
    final inner = (match.group(2) ?? '').trim();
    if (weight == null || !weight.isFinite || inner.isEmpty) break;
    final commaOutside = splitStylePromptAtoms(inner).length > 1;
    if (commaOutside && inner.contains('::')) break;
    lastWeight = weight;
    current = inner;
    final nested = _leadingWeightRe.firstMatch(current);
    if (nested != null &&
        !current.contains(',') &&
        !_trailingColonRe.hasMatch(current)) {
      final innerWeight = double.tryParse(nested.group(1) ?? '');
      final rest = (nested.group(2) ?? '').trim();
      if (innerWeight != null && innerWeight.isFinite && rest.isNotEmpty) {
        current = rest;
        lastWeight = _round2(weight * innerWeight);
      }
      break;
    }
  }

  if (lastWeight == null && !current.contains(',') && !current.contains('，')) {
    final leading = _leadingWeightRe.firstMatch(current);
    if (leading != null) {
      final w1 = double.tryParse(leading.group(1) ?? '');
      final rest =
          (leading.group(2) ?? '').replaceFirst(_trailingColonRe, '').trim();
      if (w1 != null && w1.isFinite && rest.isNotEmpty) {
        final leading2 = _leadingWeightRe.firstMatch(rest);
        if (leading2 != null) {
          final w2 = double.tryParse(leading2.group(1) ?? '');
          final rest2 = (leading2.group(2) ?? '')
              .replaceFirst(_trailingColonRe, '')
              .trim();
          if (w2 != null && w2.isFinite && rest2.isNotEmpty) {
            return (weight: _round2(w1 * w2), content: rest2);
          }
        }
        return (weight: w1, content: rest);
      }
    }
  }

  final cleaned = current.replaceAll(RegExp(r'^::+|::+$'), '').trim();
  return (weight: lastWeight, content: cleaned.isEmpty ? current : cleaned);
}

String wrapStyleWeight(String content, double? weight) {
  final clean = content.trim();
  if (clean.isEmpty) return '';
  if (weight == null || !weight.isFinite) return clean;
  final rounded = _round2(weight.clamp(0.05, 3.0).toDouble());
  if ((rounded - 1.0).abs() < 0.001) return clean;
  return '${formatStyleWeight(rounded)}::$clean::';
}

List<String> splitStylePromptAtoms(String prompt) {
  final source = prompt.trim();
  if (source.isEmpty) return const [];
  final atoms = <String>[];
  var start = 0;
  var braceDepth = 0;
  var bracketDepth = 0;
  var parenDepth = 0;
  var inWeightBlock = false;

  for (var i = 0; i < source.length; i += 1) {
    final ch = source[i];
    if (ch == ':' && i + 1 < source.length && source[i + 1] == ':') {
      if (!inWeightBlock) {
        final before = source.substring(start, i);
        if (_openerBeforeColonRe.hasMatch(before)) {
          inWeightBlock = true;
          i += 1;
          continue;
        }
      } else {
        final between = source.substring(start, i);
        final lastIdx = between.lastIndexOf('::');
        final afterPrev = lastIdx >= 0 ? between.substring(lastIdx + 2) : '';
        if (_nestedNumOnlyRe.hasMatch(afterPrev)) {
          i += 1;
          continue;
        }
        inWeightBlock = false;
        i += 1;
        continue;
      }
    }
    if (!inWeightBlock) {
      if (ch == '{') {
        braceDepth += 1;
      } else if (ch == '}' && braceDepth > 0) {
        braceDepth -= 1;
      } else if (ch == '[') {
        bracketDepth += 1;
      } else if (ch == ']' && bracketDepth > 0) {
        bracketDepth -= 1;
      } else if (ch == '(') {
        parenDepth += 1;
      } else if (ch == ')' && parenDepth > 0) {
        parenDepth -= 1;
      }
    }
    if ((ch == ',' || ch == '，') &&
        !inWeightBlock &&
        braceDepth == 0 &&
        bracketDepth == 0 &&
        parenDepth == 0) {
      final token = source.substring(start, i).trim();
      if (token.isNotEmpty) atoms.add(token);
      start = i + 1;
    }
  }
  final tail = source.substring(start).trim();
  if (tail.isNotEmpty) atoms.add(tail);
  return atoms;
}

String? _presetCoverPath(StylePromptPreset preset) {
  if (preset.previewImages.isEmpty) return null;
  final idx = preset.coverIndex;
  return preset.previewImages[idx >= 0 ? idx : 0].filePath;
}

({String label, bool isArtistTag}) _displayLabel(String content) {
  final cleaned = content.replaceAll(_edgeBracketsRe, '').trim();
  final match = _artistPrefixRe.firstMatch(cleaned);
  if (match != null) {
    return (label: (match.group(1) ?? '').trim(), isArtistTag: true);
  }
  return (
    label: cleaned.isEmpty ? content.trim() : cleaned,
    isArtistTag: _artistAnyRe.hasMatch(cleaned),
  );
}

StylePromptSubItem _buildSubItem(String raw, String prefix) {
  final unwrapped = unwrapStyleWeight(raw);
  final display = _displayLabel(unwrapped.content);
  return StylePromptSubItem(
    id: '$prefix:${display.label}:$raw',
    raw: raw.trim(),
    content: unwrapped.content,
    weight: unwrapped.weight,
    label: display.label,
    isArtistTag: display.isArtistTag,
  );
}

String _normalizeCoreAtom(String atom) =>
    _normalizeAtom(unwrapStyleWeight(atom).content);

double? _summarizeGroupWeight(List<StylePromptSubItem> children) {
  if (children.isEmpty) return null;
  if (children.length == 1) return children.first.weight;
  final weights = children.map((c) => c.weight ?? 1.0).toList();
  final first = weights.first;
  if (weights.every((w) => (w - first).abs() < 0.001)) {
    return (first - 1.0).abs() < 0.001 ? null : first;
  }
  return null;
}

class _IndexedPreset {
  final StylePromptPreset preset;
  final List<String> exactAtoms;
  final List<String> coreAtoms;
  final String normalized;

  const _IndexedPreset({
    required this.preset,
    required this.exactAtoms,
    required this.coreAtoms,
    required this.normalized,
  });
}

class _PresetIndex {
  final List<_IndexedPreset> all;
  final Map<String, List<_IndexedPreset>> byFirstCore;
  final Map<String, List<_IndexedPreset>> byContainedCore;
  final List<StylePromptPreset> sourceRef;
  final int length;
  final List<StylePromptPreset> refs;
  final List<String> prompts;
  final List<String> names;
  final List<String?> covers;

  const _PresetIndex({
    required this.all,
    required this.byFirstCore,
    required this.byContainedCore,
    required this.sourceRef,
    required this.length,
    required this.refs,
    required this.prompts,
    required this.names,
    required this.covers,
  });

  bool matches(List<StylePromptPreset> presets) {
    if (length != presets.length) return false;
    for (var i = 0; i < length; i += 1) {
      final preset = presets[i];
      if (!identical(preset, refs[i]) ||
          preset.prompt != prompts[i] ||
          preset.name != names[i] ||
          _presetCoverPath(preset) != covers[i]) {
        return false;
      }
    }
    return true;
  }
}

_PresetIndex? _cachedPresetIndex;
String _lastParsePrompt = '';
_PresetIndex? _lastParseIndex;
List<StylePromptSegment> _lastParseResult = const [];

_PresetIndex _getPresetIndex(List<StylePromptPreset> presets) {
  final cached = _cachedPresetIndex;
  if (cached != null && cached.matches(presets)) {
    return cached;
  }

  final refs = List<StylePromptPreset>.of(presets, growable: false);
  final prompts = <String>[];
  final names = <String>[];
  final covers = <String?>[];
  final entries = <_IndexedPreset>[];

  for (final preset in presets) {
    prompts.add(preset.prompt);
    names.add(preset.name);
    covers.add(_presetCoverPath(preset));
    final atoms = splitStylePromptAtoms(preset.prompt);
    if (atoms.isEmpty) continue;
    entries.add(_IndexedPreset(
      preset: preset,
      exactAtoms: atoms.map(_normalizeAtom).toList(growable: false),
      coreAtoms: atoms.map(_normalizeCoreAtom).toList(growable: false),
      normalized: _normalizeAtom(preset.prompt),
    ));
  }
  entries.sort((a, b) {
    final byLen = b.exactAtoms.length.compareTo(a.exactAtoms.length);
    return byLen != 0 ? byLen : b.normalized.length.compareTo(a.normalized.length);
  });

  final byFirstCore = <String, List<_IndexedPreset>>{};
  final byContainedCore = <String, List<_IndexedPreset>>{};
  for (final entry in entries) {
    (byFirstCore[entry.coreAtoms.first] ??= <_IndexedPreset>[]).add(entry);
    if (entry.coreAtoms.length >= 2) {
      final seen = <String>{};
      for (final core in entry.coreAtoms) {
        if (seen.add(core)) {
          (byContainedCore[core] ??= <_IndexedPreset>[]).add(entry);
        }
      }
    }
  }

  final index = _PresetIndex(
    all: entries,
    byFirstCore: byFirstCore,
    byContainedCore: byContainedCore,
    sourceRef: presets,
    length: presets.length,
    refs: refs,
    prompts: prompts,
    names: names,
    covers: covers,
  );
  _cachedPresetIndex = index;
  return index;
}

List<StylePromptSegment> parseStylePromptSegments(
  String stylePrompt, [
  List<StylePromptPreset> presets = const [],
]) {
  if (stylePrompt.trim().isEmpty) return const [];
  final index = _getPresetIndex(presets);
  if (identical(_lastParseIndex, index) && _lastParsePrompt == stylePrompt) {
    return List<StylePromptSegment>.of(_lastParseResult);
  }

  final rawAtoms = splitStylePromptAtoms(stylePrompt);
  if (rawAtoms.isEmpty) return const [];
  final exactAtoms = rawAtoms.map(_normalizeAtom).toList(growable: false);
  final coreAtoms = rawAtoms.map(_normalizeCoreAtom).toList(growable: false);
  final segments = <StylePromptSegment>[];

  var i = 0;
  while (i < rawAtoms.length) {
    StylePromptSegment? matched;
    var span = 1;

    // 1. Exact or weight-tweaked full-sequence preset match
    final firstCandidates = index.byFirstCore[coreAtoms[i]];
    if (firstCandidates != null) {
      for (final candidate in firstCandidates) {
        final len = candidate.exactAtoms.length;
        if (i + len > rawAtoms.length) continue;
        var exactOk = true;
        var coreOk = true;
        for (var j = 0; j < len; j += 1) {
          if (exactAtoms[i + j] != candidate.exactAtoms[j]) exactOk = false;
          if (coreAtoms[i + j] != candidate.coreAtoms[j]) coreOk = false;
          if (!exactOk && !coreOk) break;
        }
        if (exactOk || coreOk) {
          final slice = rawAtoms.sublist(i, i + len);
          final raw = slice.join(', ');
          final children = [
            for (var idx = 0; idx < slice.length; idx += 1)
              _buildSubItem(slice[idx], '${segments.length}-$idx')
          ];
          final outerWrapped =
              len == 1 && splitStylePromptAtoms(children.first.content).length > 1;
          final expandedChildren = outerWrapped
              ? [
                  for (final entry in splitStylePromptAtoms(children.first.content)
                      .indexed)
                    _buildSubItem(entry.$2, '${segments.length}-${entry.$1}')
                ]
              : children;
          matched = StylePromptSegment(
            id: '${segments.length}:${candidate.preset.id}',
            raw: raw,
            content: outerWrapped ? children.first.content : raw,
            weight: outerWrapped
                ? children.first.weight
                : _summarizeGroupWeight(expandedChildren),
            label: candidate.preset.name,
            isArtistTag: expandedChildren.any((c) => c.isArtistTag),
            preset: candidate.preset,
            coverPath: _presetCoverPath(candidate.preset),
            children: expandedChildren,
            outerWrapped: outerWrapped,
          );
          span = len;
          break;
        }
      }
    }

    // 2. Outer weight-wrapped single block matching a multi-atom preset
    if (matched == null) {
      final unwrapped = unwrapStyleWeight(rawAtoms[i]);
      if (unwrapped.weight != null) {
        final innerAtoms = splitStylePromptAtoms(unwrapped.content);
        if (innerAtoms.length > 1) {
          final innerCores = innerAtoms.map(_normalizeCoreAtom).toList(growable: false);
          final wrappedCandidates = index.byFirstCore[innerCores.first];
          if (wrappedCandidates != null) {
            for (final candidate in wrappedCandidates) {
              if (candidate.coreAtoms.length == innerCores.length) {
                var allMatch = true;
                for (var idx = 0; idx < innerCores.length; idx += 1) {
                  if (candidate.coreAtoms[idx] != innerCores[idx]) {
                    allMatch = false;
                    break;
                  }
                }
                if (allMatch) {
                  final children = [
                    for (var idx = 0; idx < innerAtoms.length; idx += 1)
                      _buildSubItem(innerAtoms[idx], '${segments.length}-$idx')
                  ];
                  matched = StylePromptSegment(
                    id: '${segments.length}:${candidate.preset.id}',
                    raw: rawAtoms[i],
                    content: unwrapped.content,
                    weight: unwrapped.weight,
                    label: candidate.preset.name,
                    isArtistTag: children.any((c) => c.isArtistTag),
                    preset: candidate.preset,
                    coverPath: _presetCoverPath(candidate.preset),
                    children: children,
                    outerWrapped: true,
                  );
                  span = 1;
                  break;
                }
              }
            }
          }
        }
      }
    }

    // 3. Ordered contiguous subset match (after removing 1+ child artists)
    if (matched == null) {
      _IndexedPreset? bestCandidate;
      var bestSpan = 0;
      final subsetCandidates = index.byContainedCore[coreAtoms[i]];
      if (subsetCandidates != null) {
        for (final candidate in subsetCandidates) {
          final firstAt = candidate.coreAtoms.indexOf(coreAtoms[i]);
          if (firstAt < 0) continue;
          var count = 1;
          var scanPreset = firstAt + 1;
          while (i + count < rawAtoms.length &&
              scanPreset < candidate.coreAtoms.length) {
            final nextAt =
                candidate.coreAtoms.indexOf(coreAtoms[i + count], scanPreset);
            if (nextAt < 0) break;
            count += 1;
            scanPreset = nextAt + 1;
          }
          if (count >= 2 && count > bestSpan) {
            bestCandidate = candidate;
            bestSpan = count;
          }
        }
      }
      if (bestCandidate != null) {
        final slice = rawAtoms.sublist(i, i + bestSpan);
        final raw = slice.join(', ');
        final children = [
          for (var idx = 0; idx < slice.length; idx += 1)
            _buildSubItem(slice[idx], '${segments.length}-$idx')
        ];
        matched = StylePromptSegment(
          id: '${segments.length}:${bestCandidate.preset.id}',
          raw: raw,
          content: raw,
          weight: _summarizeGroupWeight(children),
          label: bestCandidate.preset.name,
          isArtistTag: children.any((c) => c.isArtistTag),
          preset: bestCandidate.preset,
          coverPath: _presetCoverPath(bestCandidate.preset),
          children: children,
          outerWrapped: false,
        );
        span = bestSpan;
      }
    }

    if (matched != null) {
      segments.add(matched);
      i += span;
      continue;
    }

    // 4. Unmatched single atom (possibly weight-wrapped multi-tag block)
    final raw = rawAtoms[i];
    final unwrapped = unwrapStyleWeight(raw);
    final innerAtoms = splitStylePromptAtoms(unwrapped.content);
    final outerWrapped = unwrapped.weight != null && innerAtoms.length > 1;
    final children = outerWrapped
        ? [
            for (var idx = 0; idx < innerAtoms.length; idx += 1)
              _buildSubItem(innerAtoms[idx], '${segments.length}-$idx')
          ]
        : [_buildSubItem(raw, '${segments.length}-0')];
    final display = _displayLabel(outerWrapped ? innerAtoms.first : unwrapped.content);
    segments.add(StylePromptSegment(
      id: '${segments.length}:$raw',
      raw: raw,
      content: unwrapped.content,
      weight: unwrapped.weight,
      label: outerWrapped
          ? '${display.label} (+${innerAtoms.length - 1})'
          : display.label,
      isArtistTag: outerWrapped
          ? children.any((c) => c.isArtistTag)
          : display.isArtistTag,
      children: children,
      outerWrapped: outerWrapped,
    ));
    i += 1;
  }

  _lastParsePrompt = stylePrompt;
  _lastParseIndex = index;
  _lastParseResult = segments;
  return List<StylePromptSegment>.of(segments);
}

String composeStylePromptSegments(List<String> rawSegments) =>
    rawSegments.map((s) => s.trim()).where((s) => s.isNotEmpty).join(', ');

String removeStylePromptSegment(
  String stylePrompt,
  int index, [
  List<StylePromptPreset> presets = const [],
]) {
  final segments = parseStylePromptSegments(stylePrompt, presets);
  if (index < 0 || index >= segments.length) return stylePrompt;
  final raws = segments.map((s) => s.raw).toList()..removeAt(index);
  return composeStylePromptSegments(raws);
}

String adjustStyleSegmentWeight(
  String stylePrompt,
  int index,
  double delta, [
  List<StylePromptPreset> presets = const [],
]) {
  final segments = parseStylePromptSegments(stylePrompt, presets);
  if (index < 0 || index >= segments.length) return stylePrompt;
  final target = segments[index];
  final raws = segments.map((s) => s.raw).toList();

  if (target.children.length > 1 && !target.outerWrapped) {
    raws[index] = target.children
        .map((child) {
          final current = child.weight ?? 1.0;
          final nextWeight =
              _round2((current + delta).clamp(0.05, 3.0).toDouble());
          return wrapStyleWeight(child.content, nextWeight);
        })
        .where((s) => s.isNotEmpty)
        .join(', ');
    return composeStylePromptSegments(raws);
  }

  final current = target.weight ?? 1.0;
  final nextWeight = _round2((current + delta).clamp(0.05, 3.0).toDouble());
  raws[index] = wrapStyleWeight(target.content, nextWeight);
  return composeStylePromptSegments(raws);
}

String adjustStyleSubItemWeight(
  String stylePrompt,
  int segmentIndex,
  int subIndex,
  double delta, [
  List<StylePromptPreset> presets = const [],
]) {
  final segments = parseStylePromptSegments(stylePrompt, presets);
  if (segmentIndex < 0 || segmentIndex >= segments.length) return stylePrompt;
  final target = segments[segmentIndex];
  if (subIndex < 0 || subIndex >= target.children.length) return stylePrompt;

  final baseOuter = target.outerWrapped ? (target.weight ?? 1.0) : 1.0;
  final raws = segments.map((s) => s.raw).toList();
  raws[segmentIndex] = [
    for (var idx = 0; idx < target.children.length; idx += 1)
      () {
        final child = target.children[idx];
        final effectiveCurrent = target.outerWrapped
            ? _round2((child.weight ?? 1.0) * baseOuter)
            : (child.weight ?? 1.0);
        final nextWeight = idx == subIndex
            ? _round2((effectiveCurrent + delta).clamp(0.05, 3.0).toDouble())
            : effectiveCurrent;
        return wrapStyleWeight(child.content, nextWeight);
      }()
  ].where((s) => s.isNotEmpty).join(', ');
  return composeStylePromptSegments(raws);
}

String removeStyleSubItem(
  String stylePrompt,
  int segmentIndex,
  int subIndex, [
  List<StylePromptPreset> presets = const [],
]) {
  final segments = parseStylePromptSegments(stylePrompt, presets);
  if (segmentIndex < 0 || segmentIndex >= segments.length) return stylePrompt;
  final target = segments[segmentIndex];
  if (subIndex < 0 || subIndex >= target.children.length) return stylePrompt;

  final raws = segments.map((s) => s.raw).toList();
  final remaining = [
    for (var idx = 0; idx < target.children.length; idx += 1)
      if (idx != subIndex) target.children[idx]
  ];
  if (remaining.isEmpty) {
    raws.removeAt(segmentIndex);
    return composeStylePromptSegments(raws);
  }
  final inner = remaining.map((c) => c.raw).join(', ');
  raws[segmentIndex] = target.outerWrapped && target.weight != null
      ? wrapStyleWeight(inner, target.weight)
      : inner;
  return composeStylePromptSegments(raws);
}

bool isPresetInStylePrompt(
  String stylePrompt,
  StylePromptPreset preset, [
  List<StylePromptPreset> presets = const [],
]) {
  final all = presets.isNotEmpty ? presets : [preset];
  return parseStylePromptSegments(stylePrompt, all)
      .any((s) => s.preset?.id == preset.id);
}

String removePresetFromStylePrompt(
  String stylePrompt,
  StylePromptPreset preset, [
  List<StylePromptPreset> presets = const [],
]) {
  final all = presets.isNotEmpty ? presets : [preset];
  final segments = parseStylePromptSegments(stylePrompt, all);
  final kept = segments
      .where((s) => s.preset?.id != preset.id)
      .map((s) => s.raw)
      .toList();
  if (kept.length == segments.length) return stylePrompt;
  return composeStylePromptSegments(kept);
}

class StyleComposerUiCopy {
  final String segmentCount;
  final String artistCount;
  final String clearAll;
  final String removeSegment;
  final String removeSubItem;
  final String expand;
  final String collapse;
  final String expandAllArtists;
  final String collapseAllArtists;
  final String weightUp;
  final String weightDown;
  final String wheelHint;
  final String addedBadge;
  final String removeFromPrompt;
  final String searchPlaceholder;
  final String noSearchMatch;

  const StyleComposerUiCopy({
    required this.segmentCount,
    required this.artistCount,
    required this.clearAll,
    required this.removeSegment,
    required this.removeSubItem,
    required this.expand,
    required this.collapse,
    required this.expandAllArtists,
    required this.collapseAllArtists,
    required this.weightUp,
    required this.weightDown,
    required this.wheelHint,
    required this.addedBadge,
    required this.removeFromPrompt,
    required this.searchPlaceholder,
    required this.noSearchMatch,
  });
}

StyleComposerUiCopy styleComposerCopy(String? language) =>
    switch (normalizeAppLocaleCode(language)) {
      'zh-TW' => const StyleComposerUiCopy(
          segmentCount: '已選 {count} 組風格',
          artistCount: '{count} 位畫師',
          clearAll: '清空',
          removeSegment: '刪除此段風格',
          removeSubItem: '刪除此畫師',
          expand: '展開畫師串',
          collapse: '收合畫師串',
          expandAllArtists: '展開畫師串 ({count})',
          collapseAllArtists: '收合畫師串',
          weightUp: '提高權重 (+0.05)',
          weightDown: '降低權重 (-0.05)',
          wheelHint: '點擊權重選中後可滑動或滾輪微調（±0.05），再點解除',
          addedBadge: '已加入',
          removeFromPrompt: '移出',
          searchPlaceholder: '搜尋風格或畫師…',
          noSearchMatch: '沒有符合的風格或畫師',
        ),
      'en-US' => const StyleComposerUiCopy(
          segmentCount: '{count} styles',
          artistCount: '{count} artists',
          clearAll: 'Clear',
          removeSegment: 'Remove style segment',
          removeSubItem: 'Remove artist',
          expand: 'Expand artists',
          collapse: 'Collapse artists',
          expandAllArtists: 'Expand artists ({count})',
          collapseAllArtists: 'Collapse artists',
          weightUp: 'Increase weight (+0.05)',
          weightDown: 'Decrease weight (-0.05)',
          wheelHint: 'Tap weight badge to adjust by scroll/swipe (±0.05); tap again to exit',
          addedBadge: 'Added',
          removeFromPrompt: 'Remove',
          searchPlaceholder: 'Search styles or artists…',
          noSearchMatch: 'No matching styles or artists',
        ),
      'ja-JP' => const StyleComposerUiCopy(
          segmentCount: '{count} 件のスタイル',
          artistCount: '{count} 人の作家',
          clearAll: 'クリア',
          removeSegment: 'このスタイルを削除',
          removeSubItem: 'この作家を削除',
          expand: '作家一覧を展開',
          collapse: '作家一覧を折りたたむ',
          expandAllArtists: '作家一覧を展開 ({count})',
          collapseAllArtists: '作家一覧を折りたたむ',
          weightUp: '重みを上げる (+0.05)',
          weightDown: '重みを下げる (-0.05)',
          wheelHint: '重みをタップ選択後にスワイプ／ホイール調整（±0.05）、再タップで解除',
          addedBadge: '追加済',
          removeFromPrompt: '外す',
          searchPlaceholder: 'スタイルや作家を検索…',
          noSearchMatch: '一致するスタイルがありません',
        ),
      'ko-KR' => const StyleComposerUiCopy(
          segmentCount: '스타일 {count}개',
          artistCount: '작가 {count}명',
          clearAll: '비우기',
          removeSegment: '이 스타일 삭제',
          removeSubItem: '이 작가 삭제',
          expand: '작가 펼치기',
          collapse: '작가 접기',
          expandAllArtists: '작가 펼치기 ({count})',
          collapseAllArtists: '작가 접기',
          weightUp: '가중치 올리기 (+0.05)',
          weightDown: '가중치 내리기 (-0.05)',
          wheelHint: '가중치를 탭해 선택한 뒤 스와이프/휠 조절 (±0.05), 다시 탭해 해제',
          addedBadge: '추가됨',
          removeFromPrompt: '제거',
          searchPlaceholder: '스타일 또는 작가 검색…',
          noSearchMatch: '일치하는 스타일이 없습니다',
        ),
      _ => const StyleComposerUiCopy(
          segmentCount: '已选 {count} 组风格',
          artistCount: '{count} 个画师',
          clearAll: '清空',
          removeSegment: '删除这段风格',
          removeSubItem: '删除该画师',
          expand: '展开画师串',
          collapse: '收起画师串',
          expandAllArtists: '展开画师串 ({count})',
          collapseAllArtists: '收起画师串',
          weightUp: '提高权重 (+0.05)',
          weightDown: '降低权重 (-0.05)',
          wheelHint: '点击权重选中后可滑动或滚轮微调（±0.05），再点退出',
          addedBadge: '已加入',
          removeFromPrompt: '移出',
          searchPlaceholder: '搜索风格或画师…',
          noSearchMatch: '没有匹配的风格或画师',
        ),
    };
