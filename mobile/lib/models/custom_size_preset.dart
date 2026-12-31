import 'nai_models.dart';

const maxCustomSizePresets = 48;
const maxCustomSizePresetNameLength = 40;

class CustomSizePreset {
  final String id;
  final String name;
  final int width;
  final int height;
  final String createdAt;

  const CustomSizePreset({
    required this.id,
    required this.name,
    required this.width,
    required this.height,
    required this.createdAt,
  });

  String get sizeKey => '${width}x$height';

  String get displayLabel {
    final dims = '$width×$height';
    return name.isEmpty ? dims : '$name · $dims';
  }

  CustomSizePreset copyWith({
    String? id,
    String? name,
    int? width,
    int? height,
    String? createdAt,
  }) =>
      CustomSizePreset(
        id: id ?? this.id,
        name: name ?? this.name,
        width: width ?? this.width,
        height: height ?? this.height,
        createdAt: createdAt ?? this.createdAt,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'width': width,
        'height': height,
        'createdAt': createdAt,
      };
}

String sanitizeCustomSizePresetName(Object? raw) {
  if (raw == null) return '';
  final clean = raw.toString().replaceAll(RegExp(r'\s+'), ' ').trim();
  if (clean.length <= maxCustomSizePresetNameLength) return clean;
  return clean.substring(0, maxCustomSizePresetNameLength);
}

bool isValidCustomSizePresetDimensions(int width, int height) {
  return width >= naiMinDimension &&
      width <= naiMaxDimension &&
      width % naiDimensionStep == 0 &&
      height >= naiMinDimension &&
      height <= naiMaxDimension &&
      height % naiDimensionStep == 0 &&
      width * height <= naiMaxPixelArea;
}

int? _parseStrictInt(Object? raw) {
  if (raw is int) return raw;
  if (raw is num) {
    if (!raw.isFinite || raw != raw.truncateToDouble()) return null;
    return raw.toInt();
  }
  if (raw is String) return int.tryParse(raw.trim());
  return null;
}

List<CustomSizePreset> normalizeCustomSizePresets(Object? raw) {
  if (raw is! List) return <CustomSizePreset>[];
  final result = <CustomSizePreset>[];
  final seenSizes = <String>{};
  final seenIds = <String>{};
  for (final item in raw) {
    if (item is CustomSizePreset) {
      if (!isValidCustomSizePresetDimensions(item.width, item.height)) continue;
      final sizeKey = item.sizeKey;
      if (seenSizes.contains(sizeKey)) continue;
      if (result.length >= maxCustomSizePresets) break;
      final cleanId = item.id.trim();
      var id = cleanId.isNotEmpty
          ? (cleanId.length > 80 ? cleanId.substring(0, 80) : cleanId)
          : 'size-$sizeKey';
      var suffix = 1;
      while (seenIds.contains(id)) {
        id = 'size-$sizeKey-$suffix';
        suffix += 1;
      }
      seenIds.add(id);
      seenSizes.add(sizeKey);
      result.add(CustomSizePreset(
        id: id,
        name: sanitizeCustomSizePresetName(item.name),
        width: item.width,
        height: item.height,
        createdAt: item.createdAt.trim().isNotEmpty
            ? item.createdAt.trim()
            : DateTime.fromMillisecondsSinceEpoch(0, isUtc: true)
                .toIso8601String(),
      ));
      continue;
    }
    if (item is! Map) continue;
    final width = _parseStrictInt(item['width']);
    final height = _parseStrictInt(item['height']);
    if (width == null ||
        height == null ||
        !isValidCustomSizePresetDimensions(width, height)) {
      continue;
    }
    final sizeKey = '${width}x$height';
    if (seenSizes.contains(sizeKey)) continue;
    if (result.length >= maxCustomSizePresets) break;
    final rawId = item['id']?.toString().trim() ?? '';
    var id = rawId.isNotEmpty
        ? (rawId.length > 80 ? rawId.substring(0, 80) : rawId)
        : 'size-$sizeKey';
    var suffix = 1;
    while (seenIds.contains(id)) {
      id = 'size-$sizeKey-$suffix';
      suffix += 1;
    }
    seenIds.add(id);
    seenSizes.add(sizeKey);
    final rawCreated = item['createdAt']?.toString().trim() ?? '';
    result.add(CustomSizePreset(
      id: id,
      name: sanitizeCustomSizePresetName(item['name']),
      width: width,
      height: height,
      createdAt: rawCreated.isNotEmpty
          ? rawCreated
          : DateTime.fromMillisecondsSinceEpoch(0, isUtc: true)
              .toIso8601String(),
    ));
  }
  return result;
}

enum UpsertCustomSizePresetStatus { added, updated, duplicate, limit }

class UpsertCustomSizePresetResult {
  final UpsertCustomSizePresetStatus status;
  final List<CustomSizePreset> presets;
  final CustomSizePreset? preset;

  const UpsertCustomSizePresetResult({
    required this.status,
    required this.presets,
    this.preset,
  });
}

UpsertCustomSizePresetResult upsertCustomSizePreset(
  List<CustomSizePreset> existing, {
  String? editId,
  String name = '',
  required int width,
  required int height,
  String Function()? idFactory,
  String? now,
}) {
  final list = normalizeCustomSizePresets(existing);
  final (fittedWidth, fittedHeight) = fitNaiImageSize(width, height);
  final cleanName = sanitizeCustomSizePresetName(name);
  final sizeKey = '${fittedWidth}x$fittedHeight';
  final timestamp = now ?? DateTime.now().toUtc().toIso8601String();

  if (editId != null && editId.isNotEmpty) {
    final editIndex = list.indexWhere((item) => item.id == editId);
    if (editIndex >= 0) {
      final collisionIndex = list.indexWhere(
        (item) => item.id != editId && item.sizeKey == sizeKey,
      );
      if (collisionIndex >= 0) {
        final target = list[collisionIndex];
        final merged = target.copyWith(
          name: cleanName.isNotEmpty ? cleanName : target.name,
        );
        final next = <CustomSizePreset>[
          for (var i = 0; i < list.length; i++)
            if (i != editIndex)
              (list[i].id == target.id ? merged : list[i]),
        ];
        return UpsertCustomSizePresetResult(
          status: UpsertCustomSizePresetStatus.updated,
          presets: next,
          preset: merged,
        );
      }
      final updated = list[editIndex].copyWith(
        name: cleanName,
        width: fittedWidth,
        height: fittedHeight,
      );
      final next = <CustomSizePreset>[
        for (var i = 0; i < list.length; i++)
          i == editIndex ? updated : list[i],
      ];
      return UpsertCustomSizePresetResult(
        status: UpsertCustomSizePresetStatus.updated,
        presets: next,
        preset: updated,
      );
    }
  }

  final sameSizeIndex = list.indexWhere((item) => item.sizeKey == sizeKey);
  if (sameSizeIndex >= 0) {
    final current = list[sameSizeIndex];
    if (cleanName.isNotEmpty && cleanName != current.name) {
      final updated = current.copyWith(name: cleanName);
      final next = <CustomSizePreset>[
        for (var i = 0; i < list.length; i++)
          i == sameSizeIndex ? updated : list[i],
      ];
      return UpsertCustomSizePresetResult(
        status: UpsertCustomSizePresetStatus.updated,
        presets: next,
        preset: updated,
      );
    }
    return UpsertCustomSizePresetResult(
      status: UpsertCustomSizePresetStatus.duplicate,
      presets: list,
      preset: current,
    );
  }

  if (list.length >= maxCustomSizePresets) {
    return UpsertCustomSizePresetResult(
      status: UpsertCustomSizePresetStatus.limit,
      presets: list,
    );
  }

  final takenIds = list.map((item) => item.id).toSet();
  var id = (idFactory?.call() ?? 'size-$sizeKey').trim();
  if (id.isEmpty || takenIds.contains(id)) {
    id = 'size-$sizeKey';
    var suffix = 1;
    while (takenIds.contains(id)) {
      id = 'size-$sizeKey-$suffix';
      suffix += 1;
    }
  }
  final created = CustomSizePreset(
    id: id,
    name: cleanName,
    width: fittedWidth,
    height: fittedHeight,
    createdAt: timestamp,
  );
  return UpsertCustomSizePresetResult(
    status: UpsertCustomSizePresetStatus.added,
    presets: [...list, created],
    preset: created,
  );
}

List<CustomSizePreset> removeCustomSizePreset(
  List<CustomSizePreset> existing,
  String id,
) {
  return normalizeCustomSizePresets(existing)
      .where((item) => item.id != id)
      .toList();
}

class CustomSizePresetText {
  final String sectionTitle;
  final String saveCurrent;
  final String editCurrent;
  final String addPreset;
  final String editPresetTitle;
  final String nameLabel;
  final String namePlaceholder;
  final String widthLabel;
  final String heightLabel;
  final String alignedPreview;
  final String save;
  final String cancel;
  final String edit;
  final String remove;
  final String exceedsMaxHint;
  final String savedToast;
  final String updatedToast;
  final String duplicateToast;
  final String removedToast;
  final String limitToast;
  final String saveFailedToast;

  const CustomSizePresetText({
    required this.sectionTitle,
    required this.saveCurrent,
    required this.editCurrent,
    required this.addPreset,
    required this.editPresetTitle,
    required this.nameLabel,
    required this.namePlaceholder,
    required this.widthLabel,
    required this.heightLabel,
    required this.alignedPreview,
    required this.save,
    required this.cancel,
    required this.edit,
    required this.remove,
    required this.exceedsMaxHint,
    required this.savedToast,
    required this.updatedToast,
    required this.duplicateToast,
    required this.removedToast,
    required this.limitToast,
    required this.saveFailedToast,
  });
}

const _zhCnText = CustomSizePresetText(
  sectionTitle: '自定义尺寸预设',
  saveCurrent: '存为预设',
  editCurrent: '编辑预设',
  addPreset: '保存自定义尺寸',
  editPresetTitle: '编辑尺寸预设',
  nameLabel: '预设名称（可选）',
  namePlaceholder: '如：竖版封面、手机壁纸（留空直接显示像素）',
  widthLabel: '宽',
  heightLabel: '高',
  alignedPreview: '保存后将按 64px 对齐为',
  save: '保存',
  cancel: '取消',
  edit: '编辑尺寸预设',
  remove: '删除尺寸预设',
  exceedsMaxHint: '当前工具单边上限 {max}px，暂不可用',
  savedToast: '已保存自定义尺寸预设：{label}',
  updatedToast: '已更新自定义尺寸预设：{label}',
  duplicateToast: '该尺寸已在预设中：{label}',
  removedToast: '已删除尺寸预设：{label}',
  limitToast: '最多可保存 {max} 个自定义尺寸预设',
  saveFailedToast: '保存尺寸预设失败',
);

const _zhTwText = CustomSizePresetText(
  sectionTitle: '自訂尺寸預設',
  saveCurrent: '存為預設',
  editCurrent: '編輯預設',
  addPreset: '儲存自訂尺寸',
  editPresetTitle: '編輯尺寸預設',
  nameLabel: '預設名稱（選填）',
  namePlaceholder: '如：直式封面、手機桌布（留空直接顯示像素）',
  widthLabel: '寬',
  heightLabel: '高',
  alignedPreview: '儲存後將對齊 64px 為',
  save: '儲存',
  cancel: '取消',
  edit: '編輯尺寸預設',
  remove: '刪除尺寸預設',
  exceedsMaxHint: '目前工具單邊上限 {max}px，暫不可用',
  savedToast: '已儲存自訂尺寸預設：{label}',
  updatedToast: '已更新自訂尺寸預設：{label}',
  duplicateToast: '該尺寸已在預設中：{label}',
  removedToast: '已刪除尺寸預設：{label}',
  limitToast: '最多可儲存 {max} 個自訂尺寸預設',
  saveFailedToast: '儲存尺寸預設失敗',
);

const _enUsText = CustomSizePresetText(
  sectionTitle: 'Saved custom sizes',
  saveCurrent: 'Save size',
  editCurrent: 'Edit size',
  addPreset: 'Save custom size',
  editPresetTitle: 'Edit size preset',
  nameLabel: 'Label (optional)',
  namePlaceholder: 'e.g. Portrait cover, Wallpaper (blank for pixels)',
  widthLabel: 'Width',
  heightLabel: 'Height',
  alignedPreview: 'Snapped to 64px grid:',
  save: 'Save',
  cancel: 'Cancel',
  edit: 'Edit size preset',
  remove: 'Delete size preset',
  exceedsMaxHint: 'Exceeds {max}px limit for this tool',
  savedToast: 'Saved custom size: {label}',
  updatedToast: 'Updated custom size: {label}',
  duplicateToast: 'Size already saved: {label}',
  removedToast: 'Deleted size preset: {label}',
  limitToast: 'You can save up to {max} custom size presets',
  saveFailedToast: 'Failed to save custom size preset',
);

const _jaJpText = CustomSizePresetText(
  sectionTitle: 'カスタムサイズプリセット',
  saveCurrent: 'サイズ保存',
  editCurrent: 'プリセット編集',
  addPreset: 'カスタムサイズを保存',
  editPresetTitle: 'サイズプリセットを編集',
  nameLabel: '名前（任意）',
  namePlaceholder: '例：縦カバー、壁紙（空欄なら解像度を表示）',
  widthLabel: '幅',
  heightLabel: '高さ',
  alignedPreview: '64px 単位で保存：',
  save: '保存',
  cancel: 'キャンセル',
  edit: 'サイズプリセットを編集',
  remove: 'サイズプリセットを削除',
  exceedsMaxHint: 'このツールの上限 {max}px を超えています',
  savedToast: 'カスタムサイズを保存しました：{label}',
  updatedToast: 'カスタムサイズを更新しました：{label}',
  duplicateToast: 'このサイズは保存済みです：{label}',
  removedToast: 'サイズプリセットを削除しました：{label}',
  limitToast: 'カスタムサイズは最大 {max} 件まで保存できます',
  saveFailedToast: 'サイズプリセットの保存に失敗しました',
);

const _koKrText = CustomSizePresetText(
  sectionTitle: '사용자 지정 크기 프리셋',
  saveCurrent: '크기 저장',
  editCurrent: '프리셋 편집',
  addPreset: '사용자 지정 크기 저장',
  editPresetTitle: '크기 프리셋 편집',
  nameLabel: '이름 (선택)',
  namePlaceholder: '예: 세로 표지, 배경화면 (비워두면 픽셀 표시)',
  widthLabel: '너비',
  heightLabel: '높이',
  alignedPreview: '64px 단위로 저장:',
  save: '저장',
  cancel: '취소',
  edit: '크기 프리셋 편집',
  remove: '크기 프리셋 삭제',
  exceedsMaxHint: '이 도구의 최대 한도({max}px)를 초과했습니다',
  savedToast: '사용자 지정 크기를 저장했습니다: {label}',
  updatedToast: '사용자 지정 크기를 업데이트했습니다: {label}',
  duplicateToast: '이미 저장된 크기입니다: {label}',
  removedToast: '크기 프리셋을 삭제했습니다: {label}',
  limitToast: '사용자 지정 크기는 최대 {max}개까지 저장할 수 있습니다',
  saveFailedToast: '크기 프리셋 저장에 실패했습니다',
);

CustomSizePresetText customSizePresetTextFor(String language) => switch (language) {
      'zh-CN' => _zhCnText,
      'zh-TW' => _zhTwText,
      'ja-JP' => _jaJpText,
      'ko-KR' => _koKrText,
      _ => _enUsText,
    };
