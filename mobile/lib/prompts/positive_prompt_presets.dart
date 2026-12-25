import '../models/nai_models.dart';

const positivePromptPresetImageLimit = 3;
const positivePromptPresetGroupMaxLength = 60;
const positivePresetFilterAll = '__all__';
const positivePresetFilterUngrouped = '__ungrouped__';

String positivePromptPresetStorageId(String id) =>
    'positive-prompt-${id.trim()}';

String normalizePositivePromptPresetGroup(String? raw) {
  final clean = (raw ?? '').replaceAll(RegExp(r'\s+'), ' ').trim();
  if (clean.isEmpty) return '';
  return clean.length > positivePromptPresetGroupMaxLength
      ? clean.substring(0, positivePromptPresetGroupMaxLength)
      : clean;
}

List<String> collectPositivePromptPresetGroups(
  Iterable<String> savedGroups,
  Iterable<PositivePromptPreset> presets,
) {
  final result = <String>[];
  final seen = <String>{};
  void push(String? raw) {
    final clean = normalizePositivePromptPresetGroup(raw);
    if (clean.isEmpty) return;
    if (seen.add(clean.toLowerCase())) result.add(clean);
  }

  for (final group in savedGroups) {
    push(group);
  }
  for (final preset in presets) {
    push(preset.group);
  }
  return result;
}

bool matchesPositivePromptPresetQuery(
  PositivePromptPreset preset,
  String query,
) {
  final needle = query.trim().toLowerCase();
  if (needle.isEmpty) return true;
  if (preset.name.toLowerCase().contains(needle)) return true;
  if (preset.prompt.toLowerCase().contains(needle)) return true;
  if (normalizePositivePromptPresetGroup(preset.group)
      .toLowerCase()
      .contains(needle)) {
    return true;
  }
  return preset.captions.any((c) => [c.name, c.prompt, c.negativePrompt]
      .any((value) => value.toLowerCase().contains(needle)));
}

class PositivePromptPresetFolderSection {
  final String name;
  final List<PositivePromptPreset> presets;
  final int totalCount;
  final List<StylePromptPreviewImage> previewImages;

  const PositivePromptPresetFolderSection({
    required this.name,
    required this.presets,
    required this.totalCount,
    required this.previewImages,
  });
}

class GroupedPositivePromptPresets {
  final List<String> groups;
  final List<PositivePromptPresetFolderSection> sections;
  final List<PositivePromptPreset> ungrouped;
  final int ungroupedTotal;
  final List<PositivePromptPreset> visiblePresets;

  const GroupedPositivePromptPresets({
    required this.groups,
    required this.sections,
    required this.ungrouped,
    required this.ungroupedTotal,
    required this.visiblePresets,
  });
}

GroupedPositivePromptPresets groupPositivePromptPresets(
  List<PositivePromptPreset> presets,
  List<String> savedGroups, {
  String query = '',
  String activeGroup = positivePresetFilterAll,
}) {
  final groups = collectPositivePromptPresetGroups(savedGroups, presets);
  final trimmedQuery = query.trim();
  final canonicalByKey = <String, String>{
    for (final g in groups) g.toLowerCase(): g,
  };
  final allByGroup = <String, List<PositivePromptPreset>>{
    for (final g in groups) g: <PositivePromptPreset>[],
  };
  final matchedByGroup = <String, List<PositivePromptPreset>>{
    for (final g in groups) g: <PositivePromptPreset>[],
  };
  final ungroupedAll = <PositivePromptPreset>[];
  final ungroupedMatched = <PositivePromptPreset>[];

  for (final preset in presets) {
    final rawGroup = normalizePositivePromptPresetGroup(preset.group);
    final canonical = rawGroup.isEmpty
        ? ''
        : (canonicalByKey[rawGroup.toLowerCase()] ?? rawGroup);
    final matches = matchesPositivePromptPresetQuery(preset, trimmedQuery);
    if (canonical.isNotEmpty) {
      allByGroup[canonical]?.add(preset);
      if (matches) matchedByGroup[canonical]?.add(preset);
    } else {
      ungroupedAll.add(preset);
      if (matches) ungroupedMatched.add(preset);
    }
  }

  final sections = <PositivePromptPresetFolderSection>[];
  for (final group in groups) {
    if (activeGroup != positivePresetFilterAll && activeGroup != group) {
      continue;
    }
    final items = matchedByGroup[group] ?? const <PositivePromptPreset>[];
    final total = allByGroup[group]?.length ?? 0;
    final folderMatches = trimmedQuery.isNotEmpty &&
        group.toLowerCase().contains(trimmedQuery.toLowerCase());
    if (trimmedQuery.isNotEmpty && items.isEmpty && !folderMatches) continue;
    final previews = <StylePromptPreviewImage>[];
    for (final preset in allByGroup[group] ?? const <PositivePromptPreset>[]) {
      if (preset.previewImages.isNotEmpty) {
        previews.add(preset.previewImages.first);
      }
      if (previews.length >= 3) break;
    }
    sections.add(PositivePromptPresetFolderSection(
      name: group,
      presets: items,
      totalCount: total,
      previewImages: previews,
    ));
  }

  final showUngrouped = activeGroup == positivePresetFilterAll ||
      activeGroup == positivePresetFilterUngrouped;
  final ungrouped =
      showUngrouped ? ungroupedMatched : const <PositivePromptPreset>[];
  final visiblePresets = <PositivePromptPreset>[
    for (final section in sections) ...section.presets,
    ...ungrouped,
  ];

  return GroupedPositivePromptPresets(
    groups: groups,
    sections: sections,
    ungrouped: ungrouped,
    ungroupedTotal: ungroupedAll.length,
    visiblePresets: visiblePresets,
  );
}

String defaultPositivePromptPresetName(String prompt, [int fallbackIndex = 1]) {
  final compact = prompt.replaceAll(RegExp(r'\s+'), ' ').trim().replaceAll(
        RegExp(r'^[,，、;；]+|[,，、;；]+$'),
        '',
      );
  if (compact.isEmpty) return '正面提示词 ${fallbackIndex < 1 ? 1 : fallbackIndex}';
  final parts = compact
      .split(RegExp(r'[,，、;；]+'))
      .map((part) => part.trim())
      .where((part) => part.isNotEmpty)
      .toList();
  var candidate = parts.isEmpty ? compact : parts.first;
  for (final part in parts.skip(1)) {
    final next = '$candidate, $part';
    if (next.length > 28) break;
    candidate = next;
  }
  if (candidate.length > 28) candidate = candidate.substring(0, 28).trimRight();
  return candidate.isEmpty
      ? '正面提示词 ${fallbackIndex < 1 ? 1 : fallbackIndex}'
      : candidate;
}

String uniquePositivePromptPresetName(
  Iterable<PositivePromptPreset> presets,
  String requested, {
  String excludeId = '',
}) {
  final base = requested.trim().isEmpty ? '正面提示词' : requested.trim();
  final names = presets
      .where((preset) => preset.id != excludeId)
      .map((preset) => preset.name.trim().toLowerCase())
      .toSet();
  var candidate = base;
  var index = 1;
  while (names.contains(candidate.toLowerCase())) {
    candidate = '$base (${index++})';
  }
  return candidate;
}
