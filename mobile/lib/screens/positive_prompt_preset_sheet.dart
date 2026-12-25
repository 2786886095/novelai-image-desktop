import '../images/coordinated_file_image.dart';
import '../ui/studio_theme.dart';
import '../ui/zoomable_image.dart';
import 'dart:convert';
import 'character_preset_bar.dart' show characterPresetLabels;
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../i18n/app_locales.dart';
import '../models/nai_models.dart';
import '../prompts/positive_prompt_presets.dart';
import '../state/app_state.dart';

typedef _PresetText = ({
  String trigger,
  String title,
  String subtitle,
  String saveCurrent,
  String create,
  String search,
  String empty,
  String name,
  String nameHint,
  String prompt,
  String promptHint,
  String images,
  String imageHint,
  String addImages,
  String chooseFromHistory,
  String historyEmpty,
  String edit,
  String delete,
  String save,
  String cancel,
  String apply,
  String duplicate,
  String required,
  String confirmDelete,
  String details,
  String backToPresets,
  String noMatches,
  String folder,
  String allFolders,
  String ungrouped,
  String newFolder,
  String folderHint,
  String renameFolder,
  String deleteFolder,
  String deleteFolderConfirm,
  String folderExists,
  String folderEmpty,
  String newInFolder,
  String expandAll,
  String collapseAll,
});

_PresetText _textFor(String language) {
  switch (normalizeAppLocaleCode(language)) {
    case 'zh-TW':
      return (
        trigger: '正面預設',
        title: '正面提示詞預設',
        subtitle: '套用時直接取代目前正面提示詞；參考圖只供查看，不會參與生成。',
        saveCurrent: '儲存目前內容',
        create: '手動新增',
        search: '搜尋名稱、提示詞或分類',
        empty: '尚無正面提示詞預設',
        name: '預設名稱',
        nameHint: '留空時以提示詞開頭命名',
        prompt: '正面提示詞',
        promptHint: '只儲存正面提示詞內容',
        images: '參考查看圖',
        imageHint: '最多 3 張；只供辨認和對照，不會加入生成參數。',
        addImages: '加入圖片',
        chooseFromHistory: '從歷史記錄選擇',
        historyEmpty: '尚無歷史記錄圖片',
        edit: '編輯',
        delete: '刪除',
        save: '儲存',
        cancel: '取消',
        apply: '取代目前正面提示詞',
        duplicate: '相同預設已存在，未重複儲存。',
        required: '請填寫正面提示詞。',
        confirmDelete: '刪除這個預設及其參考圖？',
        details: '詳細資料',
        backToPresets: '返回預設列表',
        noMatches: '沒有符合的預設',
        folder: '所屬分類',
        allFolders: '全部',
        ungrouped: '未分類',
        newFolder: '新增分類',
        folderHint: '例如：角色1',
        renameFolder: '重新命名分類',
        deleteFolder: '刪除分類',
        deleteFolderConfirm: '刪除這個分類嗎？分類內的預設不會被刪除，會移回「未分類」。',
        folderExists: '同名分類已存在。',
        folderEmpty: '此分類尚無預設',
        newInFolder: '在此分類新增預設',
        expandAll: '展開全部',
        collapseAll: '摺疊全部',
      );
    case 'en-US':
      return (
        trigger: 'Prompt presets',
        title: 'Positive prompt presets',
        subtitle:
            'Applying replaces the current positive prompt. Reference images are view-only and never enter generation.',
        saveCurrent: 'Save current',
        create: 'Create manually',
        search: 'Search names or prompts',
        empty: 'No positive prompt presets yet',
        name: 'Preset name',
        nameHint: 'Leave blank to name from the prompt',
        prompt: 'Positive prompt',
        promptHint: 'Only positive-prompt text is saved',
        images: 'Reference images',
        imageHint:
            'Up to 3. Images are for visual reference only and never enter generation parameters.',
        addImages: 'Add images',
        chooseFromHistory: 'Choose from history',
        historyEmpty: 'No history images yet',
        edit: 'Edit',
        delete: 'Delete',
        save: 'Save',
        cancel: 'Cancel',
        apply: 'Replace current positive prompt',
        duplicate: 'An identical preset already exists.',
        required: 'Enter a positive prompt.',
        confirmDelete: 'Delete this preset and its reference images?',
        details: 'Details',
        backToPresets: 'Back to presets',
        noMatches: 'No matching presets',
        folder: 'Folder',
        allFolders: 'All',
        ungrouped: 'Ungrouped',
        newFolder: 'New folder',
        folderHint: 'e.g. Character 1',
        renameFolder: 'Rename folder',
        deleteFolder: 'Delete folder',
        deleteFolderConfirm:
            'Delete this folder? Presets inside will be kept under Ungrouped.',
        folderExists: 'A folder with that name already exists.',
        folderEmpty: 'No presets in this folder yet',
        newInFolder: 'New preset in folder',
        expandAll: 'Expand all',
        collapseAll: 'Collapse all',
      );
    case 'ja-JP':
      return (
        trigger: '正面プリセット',
        title: 'ポジティブプロンプトプリセット',
        subtitle: '適用すると現在の内容を置換します。参照画像は閲覧専用で生成には使われません。',
        saveCurrent: '現在を保存',
        create: '手動で新規作成',
        search: '名前・プロンプト・フォルダを検索',
        empty: 'プリセットはまだありません',
        name: 'プリセット名',
        nameHint: '空欄ならプロンプト冒頭から命名',
        prompt: 'ポジティブプロンプト',
        promptHint: 'ポジティブプロンプトのみ保存',
        images: '参照画像',
        imageHint: '最大3枚。確認用のみで生成パラメータには追加されません。',
        addImages: '画像を追加',
        chooseFromHistory: '履歴から選択',
        historyEmpty: '履歴画像がまだありません',
        edit: '編集',
        delete: '削除',
        save: '保存',
        cancel: 'キャンセル',
        apply: '現在の正面プロンプトを置換',
        duplicate: '同じプリセットが既にあります。',
        required: 'ポジティブプロンプトを入力してください。',
        confirmDelete: 'このプリセットと参照画像を削除しますか？',
        details: '詳細',
        backToPresets: 'プリセット一覧に戻る',
        noMatches: '一致するプリセットがありません',
        folder: 'フォルダ',
        allFolders: 'すべて',
        ungrouped: '未分類',
        newFolder: 'フォルダ作成',
        folderHint: '例：キャラ1',
        renameFolder: 'フォルダ名を変更',
        deleteFolder: 'フォルダを削除',
        deleteFolderConfirm: 'このフォルダを削除しますか？中のプリセットは削除されず「未分類」へ移動します。',
        folderExists: '同名のフォルダが既にあります。',
        folderEmpty: 'このフォルダにはまだプリセットがありません',
        newInFolder: 'このフォルダに新規作成',
        expandAll: 'すべて展開',
        collapseAll: 'すべて折りたたむ',
      );
    case 'ko-KR':
      return (
        trigger: '긍정 프리셋',
        title: '긍정 프롬프트 프리셋',
        subtitle: '적용하면 현재 내용을 교체합니다. 참고 이미지는 보기 전용이며 생성에 사용되지 않습니다.',
        saveCurrent: '현재 내용 저장',
        create: '직접 만들기',
        search: '이름, 프롬프트 또는 폴더 검색',
        empty: '저장된 프리셋이 없습니다',
        name: '프리셋 이름',
        nameHint: '비워 두면 프롬프트 앞부분으로 이름 지정',
        prompt: '긍정 프롬프트',
        promptHint: '긍정 프롬프트만 저장합니다',
        images: '참고 이미지',
        imageHint: '최대 3장. 확인용이며 생성 매개변수에는 추가되지 않습니다.',
        addImages: '이미지 추가',
        chooseFromHistory: '기록에서 선택',
        historyEmpty: '기록 이미지가 아직 없습니다',
        edit: '편집',
        delete: '삭제',
        save: '저장',
        cancel: '취소',
        apply: '현재 긍정 프롬프트 교체',
        duplicate: '동일한 프리셋이 이미 있습니다.',
        required: '긍정 프롬프트를 입력하세요.',
        confirmDelete: '이 프리셋과 참고 이미지를 삭제할까요?',
        details: '상세 정보',
        backToPresets: '프리셋 목록으로',
        noMatches: '일치하는 프리셋이 없습니다',
        folder: '폴더',
        allFolders: '전체',
        ungrouped: '미분류',
        newFolder: '새 폴더',
        folderHint: '예: 캐릭터 1',
        renameFolder: '폴더 이름 변경',
        deleteFolder: '폴더 삭제',
        deleteFolderConfirm: '이 폴더를 삭제할까요? 안의 프리셋은 삭제되지 않고 ‘미분류’로 이동합니다.',
        folderExists: '같은 이름의 폴더가 이미 있습니다.',
        folderEmpty: '이 폴더에 프리셋이 없습니다',
        newInFolder: '이 폴더에 새로 만들기',
        expandAll: '모두 펼치기',
        collapseAll: '모두 접기',
      );
    default:
      return (
        trigger: '正面预设',
        title: '正面提示词预设',
        subtitle: '应用后直接替换当前正面提示词；参考图只用于查看，不会参与生图。',
        saveCurrent: '保存当前',
        create: '手动新建',
        search: '搜索名称、提示词或分类',
        empty: '还没有正面提示词预设',
        name: '预设名称',
        nameHint: '留空时以提示词开头命名',
        prompt: '正面提示词',
        promptHint: '只保存正面提示词内容',
        images: '参考查看图',
        imageHint: '最多 3 张；只用于辨认和对照，不会加入生成参数。',
        addImages: '添加图片',
        chooseFromHistory: '从历史记录选择',
        historyEmpty: '暂无历史记录图片',
        edit: '编辑',
        delete: '删除',
        save: '保存',
        cancel: '取消',
        apply: '替换当前正面提示词',
        duplicate: '相同预设已存在，未重复保存。',
        required: '请填写正面提示词。',
        confirmDelete: '删除这个预设及其参考图？',
        details: '详情',
        backToPresets: '返回预设列表',
        noMatches: '没有匹配的预设',
        folder: '所属分类',
        allFolders: '全部',
        ungrouped: '未分类',
        newFolder: '新建分类',
        folderHint: '例如：角色1',
        renameFolder: '重命名分类',
        deleteFolder: '删除分类',
        deleteFolderConfirm: '确定删除这个分类吗？分类内的预设不会被删除，将移回「未分类」。',
        folderExists: '同名分类已存在。',
        folderEmpty: '此分类暂无预设',
        newInFolder: '在此分类新建预设',
        expandAll: '展开全部',
        collapseAll: '折叠全部',
      );
  }
}

class PositivePromptPresetButton extends StatelessWidget {
  final String currentPrompt;
  final ValueChanged<String> onApply;
  final bool applySingleOnTap;
  final List<CharCaptionItem> currentCaptions;
  final ValueChanged<List<CharCaptionItem>>? onApplyCharacters;
  final bool compact;

  const PositivePromptPresetButton({
    super.key,
    required this.currentPrompt,
    required this.onApply,
    this.applySingleOnTap = false,
    this.currentCaptions = const [],
    this.onApplyCharacters,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) {
    final text = _textFor(
      context.select<AppState, String>((s) => s.settings.language),
    );
    return OutlinedButton.icon(
      onPressed: () => showPositivePromptPresetSheet(
        context,
        currentPrompt: currentPrompt,
        onApply: onApply,
        currentCaptions: currentCaptions,
        applySingleOnTap: applySingleOnTap,
        onApplyCharacters: onApplyCharacters,
      ),
      icon: const Icon(Icons.bookmarks_outlined, size: 18),
      label: Text(text.trigger),
      style: compact
          ? OutlinedButton.styleFrom(
              minimumSize: const Size(0, 40),
              padding: const EdgeInsets.symmetric(horizontal: 12),
              visualDensity: VisualDensity.compact,
            )
          : null,
    );
  }
}

Future<void> showPositivePromptPresetSheet(
  BuildContext context, {
  required String currentPrompt,
  required ValueChanged<String> onApply,
  bool applySingleOnTap = false,
  List<CharCaptionItem> currentCaptions = const [],
  ValueChanged<List<CharCaptionItem>>? onApplyCharacters,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (sheetContext) => Padding(
      padding:
          EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(sheetContext).bottom),
      child: FractionallySizedBox(
        heightFactor: .94,
        child: _PositivePromptPresetSheet(
          currentPrompt: currentPrompt,
          onApply: onApply,
          currentCaptions: currentCaptions,
          applySingleOnTap: applySingleOnTap,
          onApplyCharacters: onApplyCharacters,
        ),
      ),
    ),
  );
}

class _PositivePromptPresetSheet extends StatefulWidget {
  final String currentPrompt;
  final ValueChanged<String> onApply;
  final bool applySingleOnTap;
  final List<CharCaptionItem> currentCaptions;
  final ValueChanged<List<CharCaptionItem>>? onApplyCharacters;

  const _PositivePromptPresetSheet({
    required this.currentPrompt,
    required this.onApply,
    this.applySingleOnTap = false,
    this.currentCaptions = const [],
    this.onApplyCharacters,
  });

  @override
  State<_PositivePromptPresetSheet> createState() =>
      _PositivePromptPresetSheetState();
}

class _PositivePromptPresetSheetState
    extends State<_PositivePromptPresetSheet> {
  final _search = TextEditingController();
  final _name = TextEditingController();
  final _prompt = TextEditingController();
  final _listScroll = ScrollController();
  bool _showDetails = false;
  double? _listOffsetBeforeDetails;
  String? _editingId;
  String _selectedId = '';
  String _activeImageId = '';
  String _activeGroup = positivePresetFilterAll;
  String _draftGroup = '';
  final Map<String, bool> _expandedFolders = {};
  bool _ungroupedExpanded = true;
  String _message = '';
  bool _busy = false;
  List<CharCaptionItem> _draftCaptions = [];
  String get _draftText => _draftCaptions.isEmpty
      ? _prompt.text
      : _draftCaptions.map((c) => c.prompt).join('\n');

  @override
  void dispose() {
    _search.dispose();
    _name.dispose();
    _prompt.dispose();
    _listScroll.dispose();
    super.dispose();
  }

  void _startCreate(
    List<PositivePromptPreset> presets,
    bool current, {
    String? targetGroup,
  }) {
    setState(() {
      _editingId = '';
      _draftGroup = targetGroup ??
          (_activeGroup != positivePresetFilterAll &&
                  _activeGroup != positivePresetFilterUngrouped
              ? _activeGroup
              : '');
      _draftCaptions = current
          ? widget.currentCaptions
              .map((c) => CharCaptionItem.fromJson(c.toJson()))
              .toList()
          : [];
      _prompt.text = current ? widget.currentPrompt : '';
      _name.text = current && widget.currentPrompt.trim().isNotEmpty
          ? defaultPositivePromptPresetName(
              widget.currentPrompt, presets.length + 1)
          : '';
      _message = '';
    });
  }

  void _startEdit(PositivePromptPreset preset) {
    setState(() {
      _editingId = preset.id;
      _draftGroup = normalizePositivePromptPresetGroup(preset.group);
      _draftCaptions = preset.captions
          .map((c) => CharCaptionItem.fromJson(c.toJson()))
          .toList();
      _selectedId = preset.id;
      _name.text = preset.name;
      _prompt.text = preset.prompt;
      _message = '';
    });
  }

  Future<String?> _promptFolderNameDialog({
    required _PresetText text,
    required String title,
    String initial = '',
  }) {
    return showDialog<String>(
      context: context,
      builder: (_) => _FolderNameDialog(
        title: title,
        hintText: text.folderHint,
        cancelLabel: text.cancel,
        saveLabel: text.save,
        initial: initial,
      ),
    );
  }

  Future<void> _createFolder(AppState state, _PresetText text,
      {bool assignToDraft = false}) async {
    final raw = await _promptFolderNameDialog(
      text: text,
      title: text.newFolder,
    );
    if (raw == null || !mounted) return;
    final clean = normalizePositivePromptPresetGroup(raw);
    if (clean.isEmpty) return;
    setState(() => _busy = true);
    try {
      final created = await state.addPositivePromptPresetGroup(clean);
      if (!mounted) return;
      final groups = collectPositivePromptPresetGroups(
        state.settings.positivePromptPresetGroups,
        state.settings.positivePromptPresets,
      );
      final canonical = groups
              .where((g) => g.toLowerCase() == clean.toLowerCase())
              .firstOrNull ??
          clean;
      setState(() {
        _expandedFolders[canonical] = true;
        if (assignToDraft) _draftGroup = canonical;
        _message = created ? '' : text.folderExists;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _renameFolder(
    AppState state,
    String oldName,
    _PresetText text,
  ) async {
    final raw = await _promptFolderNameDialog(
      text: text,
      title: text.renameFolder,
      initial: oldName,
    );
    if (raw == null || !mounted) return;
    final clean = normalizePositivePromptPresetGroup(raw);
    if (clean.isEmpty || clean == oldName) return;
    setState(() => _busy = true);
    try {
      final renamed =
          await state.renamePositivePromptPresetGroup(oldName, clean);
      if (!mounted) return;
      setState(() {
        if (renamed) {
          final wasOpen = _expandedFolders.remove(oldName);
          if (wasOpen != null) _expandedFolders[clean] = wasOpen;
          if (_activeGroup == oldName) _activeGroup = clean;
          if (_draftGroup == oldName) _draftGroup = clean;
          _message = '';
        } else {
          _message = text.folderExists;
        }
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _deleteFolder(
    AppState state,
    String folderName,
    _PresetText text,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(text.deleteFolder),
        content: Text(text.deleteFolderConfirm),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(text.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(text.delete),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await state.removePositivePromptPresetGroup(folderName);
      if (!mounted) return;
      setState(() {
        _expandedFolders.remove(folderName);
        if (_activeGroup == folderName) _activeGroup = positivePresetFilterAll;
        if (_draftGroup == folderName) _draftGroup = '';
        _message = '';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save(AppState state, _PresetText text) async {
    if (_draftText.trim().isEmpty && _draftCaptions.isEmpty) {
      setState(() => _message = text.required);
      return;
    }
    final requested = _name.text.trim().isEmpty
        ? defaultPositivePromptPresetName(
            _draftText, state.settings.positivePromptPresets.length + 1)
        : _name.text.trim();
    final duplicate = state.settings.positivePromptPresets
        .where((preset) =>
            preset.id != _editingId &&
            preset.name.trim() == requested &&
            preset.prompt == _draftText &&
            jsonEncode(preset.captions.map((c) => c.toJson()).toList()) ==
                jsonEncode(_draftCaptions.map((c) => c.toJson()).toList()))
        .firstOrNull;
    if (duplicate != null) {
      setState(() {
        _selectedId = duplicate.id;
        _editingId = null;
        _message = text.duplicate;
      });
      return;
    }
    setState(() => _busy = true);
    try {
      final saved = await state.savePositivePromptPreset(
        id: (_editingId ?? '').isEmpty ? null : _editingId,
        name: requested,
        prompt: _draftText,
        group: _draftGroup,
        captions: _draftCaptions,
      );
      if (!mounted) return;
      setState(() {
        if (saved.group.isNotEmpty) _expandedFolders[saved.group] = true;
        _selectedId = saved.id;
        _editingId = null;
        _message = '';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _delete(
    AppState state,
    PositivePromptPreset preset,
    _PresetText text,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(text.delete),
        content: Text(text.confirmDelete),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(text.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(text.delete),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = true);
    await state.removePositivePromptPreset(preset.id);
    if (!mounted) return;
    setState(() {
      _selectedId = state.settings.positivePromptPresets.firstOrNull?.id ?? '';
      if (_selectedId.isEmpty) _showDetails = false;
      _editingId = null;
      _busy = false;
    });
  }

  Future<void> _importImages(
    AppState state,
    PositivePromptPreset preset,
  ) async {
    final available =
        positivePromptPresetImageLimit - preset.previewImages.length;
    if (available <= 0) return;
    final picked = await ImagePicker().pickMultiImage(imageQuality: 100);
    if (picked.isEmpty) return;
    setState(() => _busy = true);
    try {
      final imported = await state.importPositivePromptPresetImages(
        preset: preset,
        sources: picked
            .take(available)
            .map((item) => (path: item.path, name: item.name))
            .toList(),
      );
      if (!mounted) return;
      setState(() {
        if (imported.isNotEmpty) _activeImageId = imported.first.id;
      });
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('$error')));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _chooseHistoryImage(
    AppState state,
    PositivePromptPreset preset,
    _PresetText text,
  ) async {
    final available =
        positivePromptPresetImageLimit - preset.previewImages.length;
    if (available <= 0) return;
    final selected = await showDialog<HistoryItem>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(text.chooseFromHistory),
        content: SizedBox(
          width: 480,
          height: 400,
          child: state.history.isEmpty
              ? Center(child: Text(text.historyEmpty))
              : GridView.builder(
                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                    maxCrossAxisExtent: 140,
                    crossAxisSpacing: 8,
                    mainAxisSpacing: 8,
                  ),
                  itemCount: state.history.length,
                  itemBuilder: (context, index) {
                    final item = state.history[index];
                    return InkWell(
                      onTap: () => Navigator.pop(dialogContext, item),
                      child: imageFile(
                        File(item.filePath),
                        fit: BoxFit.contain,
                        cacheWidth: 320,
                        filterQuality: FilterQuality.low,
                        errorBuilder: (_, __, ___) =>
                            const Icon(Icons.broken_image_outlined),
                      ),
                    );
                  },
                ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(text.cancel),
          ),
        ],
      ),
    );
    if (selected == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final imported = await state.importPositivePromptPresetImages(
        preset: preset,
        sources: [(path: selected.filePath, name: selected.id)],
      );
      if (!mounted) return;
      setState(() {
        if (imported.isNotEmpty) _activeImageId = imported.first.id;
      });
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('$error')));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _showImage(PositivePromptPreset preset, StylePromptPreviewImage image) {
    showGalleryImagePreview(context, images: [
      imageFile(File(image.filePath),
          fit: BoxFit.contain,
          errorBuilder: (_, __, ___) =>
              const Icon(Icons.broken_image_outlined, color: Colors.white70))
    ], captions: [
      '${preset.name} · ${image.name}'
    ]);
  }

  void _filterChanged() {
    if (_listScroll.hasClients) _listScroll.jumpTo(0);
    setState(() => _message = '');
  }

  Widget _presetTile(
    PositivePromptPreset preset,
    PositivePromptPreset? selected,
    _PresetText text, {
    bool nested = false,
  }) {
    final colors = Theme.of(context).colorScheme;
    final active = preset.id == selected?.id;
    return Material(
      color: active ? colors.primaryContainer : Colors.transparent,
      borderRadius: BorderRadius.circular(12),
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        key: ValueKey('positive-preset-row-${preset.id}'),
        selected: active,
        selectedColor: colors.onPrimaryContainer,
        contentPadding: EdgeInsets.only(left: nested ? 24 : 16, right: 12),
        minVerticalPadding: 8,
        leading: Icon(
            active ? Icons.check_circle : Icons.bookmark_outline,
            size: 21),
        title: Text(
          preset.name,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: Theme.of(context).textTheme.titleMedium,
        ),
        trailing: widget.applySingleOnTap
            ? IconButton(
                tooltip: text.details,
                icon: const Icon(Icons.info_outline),
                onPressed: () {
                  FocusScope.of(context).unfocus();
                  setState(() {
                    _selectedId = preset.id;
                    _activeImageId = preset.previewImages.firstOrNull?.id ?? '';
                    _message = '';
                  });
                  _openDetails();
                },
              )
            : null,
        onTap: () {
          FocusScope.of(context).unfocus();
          if (_applySinglePositive(preset)) return;
          setState(() {
            _selectedId = preset.id;
            _activeImageId = preset.previewImages.firstOrNull?.id ?? '';
            _message = '';
          });
          if (widget.applySingleOnTap) _openDetails();
        },
      ),
    );
  }

  Widget _folderCard(
    AppState state,
    PositivePromptPresetFolderSection section,
    PositivePromptPreset? selected,
    _PresetText text, {
    required bool forceExpanded,
  }) {
    final colors = Theme.of(context).colorScheme;
    final expanded = forceExpanded || (_expandedFolders[section.name] ?? false);
    final cover = section.previewImages.firstOrNull;
    return Card.outlined(
      key: ValueKey('positive-preset-folder-${section.name}'),
      margin: const EdgeInsets.only(bottom: 8),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            key: ValueKey('positive-preset-folder-toggle-${section.name}'),
            onTap: () => setState(() {
              _expandedFolders[section.name] = !expanded;
            }),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(10, 8, 4, 8),
              child: Row(
                children: [
                  AnimatedRotation(
                    turns: expanded ? 0.25 : 0,
                    duration: const Duration(milliseconds: 200),
                    curve: Curves.easeOutCubic,
                    child: Icon(
                      Icons.chevron_right,
                      size: 20,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      color: colors.surfaceContainerHighest,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: colors.outlineVariant),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: cover != null
                        ? imageFile(
                            File(cover.filePath),
                            fit: BoxFit.cover,
                            cacheWidth: 96,
                            filterQuality: FilterQuality.low,
                            errorBuilder: (_, __, ___) => Icon(
                              expanded
                                  ? Icons.folder_open_outlined
                                  : Icons.folder_outlined,
                              size: 18,
                            ),
                          )
                        : Icon(
                            expanded
                                ? Icons.folder_open_outlined
                                : Icons.folder_outlined,
                            size: 18,
                            color: colors.primary,
                          ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      section.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context)
                          .textTheme
                          .titleSmall
                          ?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: colors.primaryContainer,
                      borderRadius: BorderRadius.circular(StudioRadii.pill),
                    ),
                    child: Text(
                      '${section.presets.length}',
                      style: Theme.of(context).textTheme.labelSmall?.copyWith(
                            color: colors.onPrimaryContainer,
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                  ),
                  PopupMenuButton<String>(
                    tooltip: text.folder,
                    icon: const Icon(Icons.more_vert, size: 18),
                    onSelected: (action) {
                      if (action == 'add') {
                        _startCreate(
                          state.settings.positivePromptPresets,
                          widget.currentPrompt.trim().isNotEmpty ||
                              widget.currentCaptions.isNotEmpty,
                          targetGroup: section.name,
                        );
                      } else if (action == 'rename') {
                        _renameFolder(state, section.name, text);
                      } else if (action == 'delete') {
                        _deleteFolder(state, section.name, text);
                      }
                    },
                    itemBuilder: (_) => [
                      PopupMenuItem(value: 'add', child: Text(text.newInFolder)),
                      PopupMenuItem(
                          value: 'rename', child: Text(text.renameFolder)),
                      PopupMenuItem(
                          value: 'delete', child: Text(text.deleteFolder)),
                    ],
                  ),
                ],
              ),
            ),
          ),
          AnimatedSize(
            duration: const Duration(milliseconds: 210),
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: expanded
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Divider(height: 1),
                      if (section.presets.isEmpty)
                        Padding(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 10),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  text.folderEmpty,
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                              ),
                              TextButton.icon(
                                onPressed: () => _startCreate(
                                  state.settings.positivePromptPresets,
                                  widget.currentPrompt.trim().isNotEmpty ||
                                      widget.currentCaptions.isNotEmpty,
                                  targetGroup: section.name,
                                ),
                                icon: const Icon(Icons.add, size: 16),
                                label: Text(text.newInFolder),
                              ),
                            ],
                          ),
                        )
                      else
                        Padding(
                          padding: const EdgeInsets.fromLTRB(4, 4, 4, 6),
                          child: Column(
                            children: [
                              for (final preset in section.presets)
                                _presetTile(preset, selected, text,
                                    nested: true),
                            ],
                          ),
                        ),
                    ],
                  )
                : const SizedBox.shrink(),
          ),
        ],
      ),
    );
  }

  Widget _presetList(
    AppState state,
    GroupedPositivePromptPresets grouped,
    PositivePromptPreset? selected,
    _PresetText text,
  ) {
    final hasQuery = _search.text.trim().isNotEmpty;
    if (grouped.sections.isEmpty && grouped.ungrouped.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Text(hasQuery ? text.noMatches : text.empty),
        ),
      );
    }
    if (grouped.sections.isEmpty) {
      return Scrollbar(
        controller: _listScroll,
        child: ListView.separated(
          key: const ValueKey('positive-preset-list'),
          controller: _listScroll,
          primary: false,
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
          itemCount: grouped.ungrouped.length,
          separatorBuilder: (_, __) => const SizedBox(height: 4),
          itemBuilder: (context, index) =>
              _presetTile(grouped.ungrouped[index], selected, text),
        ),
      );
    }
    final colors = Theme.of(context).colorScheme;
    final showUngroupedOpen = hasQuery || _ungroupedExpanded;
    return Scrollbar(
      controller: _listScroll,
      child: ListView(
        key: const ValueKey('positive-preset-list'),
        controller: _listScroll,
        primary: false,
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
        children: [
          for (final section in grouped.sections)
            _folderCard(
              state,
              section,
              selected,
              text,
              forceExpanded: hasQuery || _activeGroup == section.name,
            ),
          if (grouped.ungrouped.isNotEmpty)
            Card.outlined(
              key: const ValueKey('positive-preset-folder-ungrouped'),
              margin: const EdgeInsets.only(bottom: 8),
              clipBehavior: Clip.antiAlias,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  InkWell(
                    onTap: () => setState(
                        () => _ungroupedExpanded = !_ungroupedExpanded),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(10, 10, 12, 10),
                      child: Row(
                        children: [
                          AnimatedRotation(
                            turns: showUngroupedOpen ? 0.25 : 0,
                            duration: const Duration(milliseconds: 200),
                            curve: Curves.easeOutCubic,
                            child: Icon(
                              Icons.chevron_right,
                              size: 20,
                              color: colors.onSurfaceVariant,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Icon(Icons.bookmarks_outlined,
                              size: 18, color: colors.onSurfaceVariant),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              text.ungrouped,
                              style: Theme.of(context)
                                  .textTheme
                                  .titleSmall
                                  ?.copyWith(fontWeight: FontWeight.w600),
                            ),
                          ),
                          Text(
                            '${grouped.ungrouped.length}',
                            style: Theme.of(context).textTheme.labelSmall,
                          ),
                        ],
                      ),
                    ),
                  ),
                  AnimatedSize(
                    duration: const Duration(milliseconds: 210),
                    curve: Curves.easeOutCubic,
                    alignment: Alignment.topCenter,
                    child: showUngroupedOpen
                        ? Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              const Divider(height: 1),
                              Padding(
                                padding: const EdgeInsets.fromLTRB(4, 4, 4, 6),
                                child: Column(
                                  children: [
                                    for (final preset in grouped.ungrouped)
                                      _presetTile(preset, selected, text,
                                          nested: true),
                                  ],
                                ),
                              ),
                            ],
                          )
                        : const SizedBox.shrink(),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _referenceDisclosure(
    AppState state,
    PositivePromptPreset preset,
    _PresetText text,
  ) {
    return Card.outlined(
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        key: ValueKey('positive-preset-reference-${preset.id}'),
        leading: const Icon(Icons.photo_library_outlined),
        title: Text(
            '${text.images} · ${preset.previewImages.length}/$positivePromptPresetImageLimit'),
        children: [_images(state, preset, text)],
      ),
    );
  }

  Widget _images(
    AppState state,
    PositivePromptPreset preset,
    _PresetText text,
  ) {
    final images = preset.previewImages;
    final active =
        images.where((item) => item.id == _activeImageId).firstOrNull ??
            images.firstOrNull;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(text.imageHint, style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 6),
          Wrap(
            alignment: WrapAlignment.end,
            spacing: 8,
            runSpacing: 8,
            children: [
              TextButton.icon(
                key: const ValueKey('positive-preset-choose-history-image'),
                onPressed:
                    _busy || images.length >= positivePromptPresetImageLimit
                        ? null
                        : () => _chooseHistoryImage(state, preset, text),
                icon: const Icon(Icons.history),
                label: Text(text.chooseFromHistory),
              ),
              OutlinedButton.icon(
                onPressed:
                    _busy || images.length >= positivePromptPresetImageLimit
                        ? null
                        : () => _importImages(state, preset),
                icon: const Icon(Icons.add_photo_alternate_outlined),
                label: Text(
                    '${text.addImages} ${images.length}/$positivePromptPresetImageLimit'),
              ),
            ],
          ),
          if (active != null) ...[
            const SizedBox(height: 8),
            AspectRatio(
              aspectRatio: 16 / 9,
              child: Material(
                color: Theme.of(context).colorScheme.surfaceContainerLowest,
                borderRadius: BorderRadius.circular(12),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: () => _showImage(preset, active),
                  child: imageFile(
                    File(active.filePath),
                    fit: BoxFit.contain,
                    cacheWidth: 720,
                    filterQuality: FilterQuality.low,
                    gaplessPlayback: true,
                    errorBuilder: (_, __, ___) => const Center(
                      child: Icon(Icons.broken_image_outlined, size: 42),
                    ),
                  ),
                ),
              ),
            ),
          ],
          if (images.isNotEmpty) ...[
            const SizedBox(height: 8),
            SizedBox(
              height: 76,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: images.length,
                separatorBuilder: (_, __) => const SizedBox(width: 8),
                itemBuilder: (context, index) {
                  final image = images[index];
                  return Stack(
                    children: [
                      InkWell(
                        onTap: () => setState(() => _activeImageId = image.id),
                        onLongPress: () => _showImage(preset, image),
                        child: Container(
                          width: 94,
                          decoration: BoxDecoration(
                            border: Border.all(
                              color: image.id == active?.id
                                  ? Theme.of(context).colorScheme.primary
                                  : Theme.of(context)
                                      .colorScheme
                                      .outlineVariant,
                              width: image.id == active?.id ? 2 : 1,
                            ),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: imageFile(File(image.filePath),
                              cacheWidth: 240,
                              filterQuality: FilterQuality.low,
                              fit: BoxFit.cover),
                        ),
                      ),
                      Positioned(
                        top: 2,
                        right: 2,
                        child: IconButton.filledTonal(
                          visualDensity: VisualDensity.compact,
                          tooltip: text.delete,
                          onPressed: _busy
                              ? null
                              : () async {
                                  await state.removePositivePromptPresetImage(
                                    preset: preset,
                                    image: image,
                                  );
                                  if (mounted) {
                                    setState(() {
                                      _activeImageId = preset
                                              .previewImages.firstOrNull?.id ??
                                          '';
                                    });
                                  }
                                },
                          icon: const Icon(Icons.delete_outline, size: 17),
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _detail(
    AppState state,
    PositivePromptPreset? selected,
    _PresetText text, {
    bool showApply = true,
  }) {
    if (selected == null) {
      return Center(child: Text(text.empty));
    }
    final groups = collectPositivePromptPresetGroups(
      state.settings.positivePromptPresetGroups,
      state.settings.positivePromptPresets,
    );
    final currentGroup = normalizePositivePromptPresetGroup(selected.group);
    final canonicalGroup = currentGroup.isEmpty
        ? ''
        : (groups
                .where((g) => g.toLowerCase() == currentGroup.toLowerCase())
                .firstOrNull ??
            '');
    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 24),
      children: [
        Row(
          children: [
            Expanded(
              child: Text(selected.name,
                  style: Theme.of(context).textTheme.titleLarge),
            ),
            IconButton(
              tooltip: text.edit,
              onPressed: () => _startEdit(selected),
              icon: const Icon(Icons.edit_outlined),
            ),
            IconButton(
              tooltip: text.delete,
              onPressed: _busy ? null : () => _delete(state, selected, text),
              icon: const Icon(Icons.delete_outline),
            ),
          ],
        ),
        if (groups.isNotEmpty || currentGroup.isNotEmpty) ...[
          const SizedBox(height: 6),
          Row(
            children: [
              const Icon(Icons.folder_outlined, size: 18),
              const SizedBox(width: 8),
              Expanded(
                child: DropdownButtonFormField<String>(
                  key: ValueKey('positive-preset-detail-folder-${selected.id}'),
                  value: canonicalGroup,
                  isExpanded: true,
                  decoration: InputDecoration(
                    labelText: text.folder,
                    border: const OutlineInputBorder(),
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(
                        horizontal: 10, vertical: 8),
                  ),
                  items: [
                    DropdownMenuItem(value: '', child: Text(text.ungrouped)),
                    for (final g in groups)
                      DropdownMenuItem(
                        value: g,
                        child: Text(g, overflow: TextOverflow.ellipsis),
                      ),
                  ],
                  onChanged: _busy
                      ? null
                      : (value) {
                          if (value == null) return;
                          state.movePositivePromptPreset(selected.id, value);
                          if (value.isNotEmpty) {
                            setState(() => _expandedFolders[value] = true);
                          }
                        },
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
        ],
        Card.outlined(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: SelectableText(selected.prompt),
          ),
        ),
        const SizedBox(height: 10),
        _referenceDisclosure(state, selected, text),
        const SizedBox(height: 12),
        if (showApply) _applyButton(state, selected, text),
        if (showApply && _message.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text(_message, textAlign: TextAlign.center),
        ],
      ],
    );
  }

  bool _applySinglePositive(PositivePromptPreset preset) {
    if (!widget.applySingleOnTap || preset.captions.length > 1) return false;
    final prompt = preset.captions.firstOrNull?.prompt ?? preset.prompt;
    if (prompt.trim().isEmpty) return false;
    widget.onApply(prompt);
    Navigator.pop(context);
    return true;
  }

  Widget _applyButton(
      AppState state, PositivePromptPreset selected, _PresetText text,
      {bool compact = false}) {
    return FilledButton.icon(
      key: const ValueKey('positive-preset-apply'),
      onPressed: () {
        if (_applySinglePositive(selected)) return;
        if (selected.captions.isNotEmpty) {
          if (selected.captions.length > state.params.maxCharacterPrompts) {
            setState(() =>
                _message = characterPresetLabels(state.settings.language)[9]);
            return;
          }
          final captions = selected.captions
              .map((c) => CharCaptionItem.fromJson(c.toJson()))
              .toList();
          if (widget.onApplyCharacters != null) {
            widget.onApplyCharacters!(captions);
          } else {
            state.extras.charCaptions = captions;
            state.markCharacterChanged();
          }
        } else {
          widget.onApply(selected.prompt);
        }
        Navigator.pop(context);
      },
      icon: const Icon(Icons.swap_horiz),
      label: Text(
          selected.captions.isNotEmpty
              ? "${characterPresetLabels(state.settings.language)[2]} · ${selected.captions.length}"
              : compact
                  ? characterPresetLabels(state.settings.language)[2]
                  : text.apply,
          maxLines: 2,
          overflow: TextOverflow.ellipsis),
    );
  }

  void _openDetails() {
    _listOffsetBeforeDetails =
        _listScroll.hasClients ? _listScroll.offset : null;
    setState(() => _showDetails = true);
  }

  void _backToList() {
    final offset = _listOffsetBeforeDetails;
    setState(() => _showDetails = false);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted ||
          _showDetails ||
          offset == null ||
          !_listScroll.hasClients) {
        return;
      }
      final position = _listScroll.position;
      _listScroll.jumpTo(
        offset
            .clamp(position.minScrollExtent, position.maxScrollExtent)
            .toDouble(),
      );
    });
  }

  Widget _phonePresets(
    AppState state,
    GroupedPositivePromptPresets grouped,
    PositivePromptPreset? selected,
    _PresetText text,
    bool keyboardOpen,
  ) {
    final details = _showDetails && selected != null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: IndexedStack(
            index: details ? 1 : 0,
            sizing: StackFit.expand,
            children: [
              _presetList(state, grouped, selected, text),
              if (details)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: TextButton.icon(
                        onPressed: _backToList,
                        icon: const Icon(Icons.arrow_back),
                        label: Text(text.backToPresets),
                      ),
                    ),
                    Expanded(
                        child:
                            _detail(state, selected, text, showApply: false)),
                  ],
                )
              else
                const SizedBox.shrink(),
            ],
          ),
        ),
        if (!keyboardOpen && selected != null) ...[
          const Divider(height: 1),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
              child: Column(
                children: [
                  if (_message.isNotEmpty)
                    Text(_message, textAlign: TextAlign.center),
                  Row(
                    children: [
                      if (!details) ...[
                        OutlinedButton(
                          onPressed: _openDetails,
                          child: Text(text.details,
                              maxLines: 1, overflow: TextOverflow.ellipsis),
                        ),
                        const SizedBox(width: 8),
                      ],
                      Expanded(
                          child: _applyButton(state, selected, text,
                              compact: true)),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }

  Widget _editor(
    AppState state,
    PositivePromptPreset? selected,
    _PresetText text,
  ) {
    final groups = collectPositivePromptPresetGroups(
      state.settings.positivePromptPresetGroups,
      state.settings.positivePromptPresets,
    );
    final selectedGroup = _draftGroup.isEmpty
        ? ''
        : (groups
                .where((g) => g.toLowerCase() == _draftGroup.toLowerCase())
                .firstOrNull ??
            '');
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
      children: [
        TextField(
          controller: _name,
          decoration: InputDecoration(
            labelText: text.name,
            hintText: text.nameHint,
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: DropdownButtonFormField<String>(
                key: const ValueKey('positive-preset-editor-folder'),
                value: selectedGroup,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: text.folder,
                  prefixIcon: const Icon(Icons.folder_outlined),
                  border: const OutlineInputBorder(),
                ),
                items: [
                  DropdownMenuItem(value: '', child: Text(text.ungrouped)),
                  for (final g in groups)
                    DropdownMenuItem(
                      value: g,
                      child: Text(g, overflow: TextOverflow.ellipsis),
                    ),
                ],
                onChanged: _busy
                    ? null
                    : (value) => setState(() => _draftGroup = value ?? ''),
              ),
            ),
            const SizedBox(width: 8),
            IconButton.outlined(
              tooltip: text.newFolder,
              onPressed: _busy
                  ? null
                  : () => _createFolder(state, text, assignToDraft: true),
              icon: const Icon(Icons.create_new_folder_outlined),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (_draftCaptions.isNotEmpty)
          for (var i = 0; i < _draftCaptions.length; i++) ...[
            Text(mobileUiFormatFor(state.settings.language,
                'generate.characterLabel', {'index': i + 1})),
            TextFormField(
                key: ValueKey('preset-role-positive-$i'),
                initialValue: _draftCaptions[i].prompt,
                minLines: 2,
                maxLines: 5,
                decoration: InputDecoration(labelText: text.prompt),
                onChanged: (v) => setState(() => _draftCaptions[i].prompt = v)),
            TextFormField(
                key: ValueKey('preset-role-negative-$i'),
                initialValue: _draftCaptions[i].negativePrompt,
                minLines: 1,
                maxLines: 3,
                decoration: InputDecoration(
                    labelText: mobileUiTextFor(
                        state.settings.language, 'generate.characterNegative')),
                onChanged: (v) =>
                    setState(() => _draftCaptions[i].negativePrompt = v)),
            const SizedBox(height: 12),
          ]
        else
          TextField(
            controller: _prompt,
            minLines: 7,
            maxLines: 15,
            decoration: InputDecoration(
              labelText: text.prompt,
              hintText: text.promptHint,
              border: const OutlineInputBorder(),
            ),
          ),
        const SizedBox(height: 12),
        if ((_editingId ?? '').isNotEmpty && selected != null)
          _referenceDisclosure(state, selected, text),
        if (_message.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text(_message, textAlign: TextAlign.center),
        ],
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            TextButton(
              onPressed: _busy ? null : () => setState(() => _editingId = null),
              child: Text(text.cancel),
            ),
            const SizedBox(width: 8),
            FilledButton.icon(
              onPressed: _busy ? null : () => _save(state, text),
              icon: const Icon(Icons.check),
              label: Text(text.save),
            ),
          ],
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final text = _textFor(state.settings.language);
    final allGroups = collectPositivePromptPresetGroups(
      state.settings.positivePromptPresetGroups,
      state.settings.positivePromptPresets,
    );
    if (_activeGroup != positivePresetFilterAll &&
        _activeGroup != positivePresetFilterUngrouped &&
        !allGroups.contains(_activeGroup)) {
      _activeGroup = positivePresetFilterAll;
    }
    final grouped = groupPositivePromptPresets(
      state.settings.positivePromptPresets,
      state.settings.positivePromptPresetGroups,
      query: _search.text,
      activeGroup: _activeGroup,
    );
    final presets = grouped.visiblePresets;
    if (_selectedId.isEmpty &&
        state.settings.positivePromptPresets.isNotEmpty) {
      _selectedId = state.settings.positivePromptPresets.first.id;
    }
    final selected = state.settings.positivePromptPresets
        .where((preset) => preset.id == _selectedId)
        .firstOrNull;
    final visibleSelection =
        presets.where((preset) => preset.id == _selectedId).firstOrNull;
    final keyboardOpen = MediaQuery.viewInsetsOf(context).bottom > 0;
    final compactDetails =
        _showDetails && MediaQuery.sizeOf(context).width < 760;
    final hasQuery = _search.text.trim().isNotEmpty;
    final allExpanded = grouped.sections.isNotEmpty &&
        grouped.sections.every((s) => _expandedFolders[s.name] ?? false);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 8, 8),
          child: Row(
            children: [
              const Icon(Icons.bookmarks_outlined),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      text.title,
                      maxLines: keyboardOpen ? 1 : 2,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                    if (!keyboardOpen)
                      Text(
                        selected?.captions.isNotEmpty == true
                            ? "${mobileUiTextFor(state.settings.language, 'generate.characterPrompts')} · ${selected!.captions.length}"
                            : text.subtitle,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                  ],
                ),
              ),
              IconButton(
                tooltip:
                    mobileUiTextFor(state.settings.language, 'common.close'),
                onPressed: () => Navigator.pop(context),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
        ),
        if (_editingId == null && !compactDetails)
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
            child: Column(
              children: [
                TextField(
                  controller: _search,
                  onChanged: (_) => _filterChanged(),
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    hintText: text.search,
                    suffixIcon: _search.text.isEmpty
                        ? null
                        : IconButton(
                            onPressed: () {
                              _search.clear();
                              _filterChanged();
                            },
                            icon: const Icon(Icons.clear),
                          ),
                    border: const OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                if (!keyboardOpen) const SizedBox(height: 8),
                if (!keyboardOpen)
                  Row(
                    children: [
                      IconButton.outlined(
                        key: const ValueKey('positive-preset-new-folder'),
                        tooltip: text.newFolder,
                        onPressed:
                            _busy ? null : () => _createFolder(state, text),
                        icon: const Icon(Icons.create_new_folder_outlined),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _startCreate(
                              state.settings.positivePromptPresets, false),
                          icon: const Icon(Icons.add),
                          label: Text(text.create,
                              maxLines: 2, overflow: TextOverflow.ellipsis),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: FilledButton.icon(
                          onPressed: widget.currentPrompt.trim().isEmpty &&
                                  widget.currentCaptions.isEmpty
                              ? null
                              : () => _startCreate(
                                  state.settings.positivePromptPresets, true),
                          icon: const Icon(Icons.push_pin_outlined),
                          label: Text(text.saveCurrent,
                              maxLines: 2, overflow: TextOverflow.ellipsis),
                        ),
                      ),
                    ],
                  ),
                if (!keyboardOpen && grouped.groups.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  SizedBox(
                    height: 36,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: ChoiceChip(
                            label: Text(
                                '${text.allFolders} (${state.settings.positivePromptPresets.length})'),
                            selected: _activeGroup == positivePresetFilterAll,
                            onSelected: (_) => setState(
                                () => _activeGroup = positivePresetFilterAll),
                          ),
                        ),
                        for (final g in grouped.groups)
                          Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              avatar: const Icon(Icons.folder_outlined,
                                  size: 16),
                              label: Text(g),
                              selected: _activeGroup == g,
                              onSelected: (_) => setState(() {
                                if (_activeGroup == g) {
                                  _activeGroup = positivePresetFilterAll;
                                } else {
                                  _activeGroup = g;
                                  _expandedFolders[g] = true;
                                }
                              }),
                            ),
                          ),
                        if (grouped.ungroupedTotal > 0)
                          Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              label: Text(
                                  '${text.ungrouped} (${grouped.ungroupedTotal})'),
                              selected:
                                  _activeGroup == positivePresetFilterUngrouped,
                              onSelected: (_) => setState(() => _activeGroup =
                                  _activeGroup == positivePresetFilterUngrouped
                                      ? positivePresetFilterAll
                                      : positivePresetFilterUngrouped),
                            ),
                          ),
                        if (_activeGroup == positivePresetFilterAll &&
                            grouped.sections.isNotEmpty &&
                            !hasQuery)
                          ActionChip(
                            label: Text(allExpanded
                                ? text.collapseAll
                                : text.expandAll),
                            onPressed: () => setState(() {
                              final next = !allExpanded;
                              for (final s in grouped.sections) {
                                _expandedFolders[s.name] = next;
                              }
                            }),
                          ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        const Divider(height: 1),
        Expanded(
          child: _editingId != null
              ? _editor(state, selected, text)
              : LayoutBuilder(
                  builder: (context, constraints) {
                    if (constraints.maxWidth >= 760) {
                      return Row(
                        children: [
                          SizedBox(
                            width: 310,
                            child: _presetList(
                                state, grouped, visibleSelection, text),
                          ),
                          const VerticalDivider(width: 1),
                          Expanded(
                              child: _detail(state, visibleSelection, text)),
                        ],
                      );
                    }
                    return _phonePresets(
                      state,
                      grouped,
                      visibleSelection,
                      text,
                      keyboardOpen,
                    );
                  },
                ),
        ),
      ],
    );
  }
}

class _FolderNameDialog extends StatefulWidget {
  const _FolderNameDialog({
    required this.title,
    required this.hintText,
    required this.cancelLabel,
    required this.saveLabel,
    this.initial = '',
  });

  final String title;
  final String hintText;
  final String cancelLabel;
  final String saveLabel;
  final String initial;

  @override
  State<_FolderNameDialog> createState() => _FolderNameDialogState();
}

class _FolderNameDialogState extends State<_FolderNameDialog> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.initial);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title),
      content: TextField(
        key: const ValueKey('positive-preset-folder-name-input'),
        controller: _controller,
        autofocus: true,
        decoration: InputDecoration(
          hintText: widget.hintText,
          border: const OutlineInputBorder(),
        ),
        onSubmitted: (value) => Navigator.pop(context, value.trim()),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(widget.cancelLabel),
        ),
        FilledButton(
          key: const ValueKey('positive-preset-folder-name-confirm'),
          onPressed: () => Navigator.pop(context, _controller.text.trim()),
          child: Text(widget.saveLabel),
        ),
      ],
    );
  }
}
