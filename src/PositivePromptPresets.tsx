import "./prompt-preset-layout.css";
import {normalizeCharacterCaptions, characterPresetText} from "./character-presets";
import {desktopUiText} from "./i18n";
import {maxNAICharacterPrompts, type CharCaptionItem} from "./types";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type DragEvent,
} from "react";
import clsx from "clsx";
import { PreviewImageViewer } from "./components/PreviewImageViewer";
import { HistoryImagePicker, historyPickerText } from "./components/HistoryImagePicker";
import { AppPortal, Button, SelectMenu, type SelectMenuOption } from "./components/ui";
import { confirmAction } from "./components/confirm";
import { Icon } from "./components/icons";
import { droppedImagePaths, hasDraggedFiles } from "./drag-drop";
import {
  addPositivePromptPresetGroup,
  collectPositivePromptPresetGroups,
  defaultPositivePromptPresetName,
  groupPositivePromptPresets,
  normalizePositivePromptPresetGroup,
  POSITIVE_PRESET_FILTER_ALL,
  POSITIVE_PRESET_FILTER_UNGROUPED,
  POSITIVE_PROMPT_PRESET_IMAGE_LIMIT,
  positivePromptPresetStorageId,
  removePositivePromptPresetGroup,
  renamePositivePromptPresetGroup,
  samePositivePromptPreset,
  uniquePositivePromptPresetName,
} from "./positive-prompt-presets";
import { useAppStore } from "./store";
import type {
  AppLanguage,
  PositivePromptPreset,
  StylePromptPreviewImage,
} from "./types";

type PresetText = {
  trigger: string;
  title: string;
  subtitle: string;
  saveCurrent: string;
  createBlank: string;
  search: string;
  empty: string;
  emptyHint: string;
  unnamed: string;
  prompt: string;
  name: string;
  nameHint: string;
  promptHint: string;
  edit: string;
  remove: string;
  save: string;
  cancel: string;
  close: string;
  apply: string;
  images: string;
  imageCount: string;
  imageHint: string;
  imageEmpty: string;
  addImages: string;
  dropImages: string;
  imageLimit: string;
  removeImage: string;
  viewLarge: string;
  saveBeforeImages: string;
  promptRequired: string;
  duplicate: string;
  saved: string;
  deleted: string;
  deleteConfirm: string;
  applyNotice: string;
  folder: string;
  allFolders: string;
  ungrouped: string;
  newFolder: string;
  folderPlaceholder: string;
  renameFolder: string;
  deleteFolder: string;
  deleteFolderConfirm: string;
  folderCreated: string;
  folderRenamed: string;
  folderDeleted: string;
  folderExists: string;
  folderEmpty: string;
  newInFolder: string;
  expandAll: string;
  collapseAll: string;
  movedToFolder: string;
};

const TEXT: Record<AppLanguage, PresetText> = {
  "zh-CN": {
    trigger: "正面预设",
    title: "正面提示词预设",
    subtitle: "选择预设替换当前正面提示词。",
    saveCurrent: "保存当前",
    createBlank: "手动新建",
    search: "搜索名称、提示词或分类",
    empty: "还没有正面提示词预设",
    emptyHint: "可保存当前正面提示词，也可手动输入后保存。",
    unnamed: "未命名预设",
    prompt: "正面提示词",
    name: "预设名称",
    nameHint: "留空时自动使用提示词开头命名",
    promptHint: "只保存正面提示词内容",
    edit: "编辑",
    remove: "删除",
    save: "保存",
    cancel: "取消",
    close: "关闭",
    apply: "替换当前正面提示词",
    images: "参考查看图",
    imageCount: "{count}/3 张",
    imageHint: "预设预览图，仅供查看。",
    imageEmpty: "尚未添加参考图",
    addImages: "添加图片",
    dropImages: "也可将图片拖到这里",
    imageLimit: "每个预设最多保存 3 张参考图。",
    removeImage: "移除图片",
    viewLarge: "查看大图",
    saveBeforeImages: "先保存预设，之后即可加入最多 3 张参考图。",
    promptRequired: "请填写正面提示词。",
    duplicate: "相同的预设已存在，未重复保存。",
    saved: "正面提示词预设已保存。",
    deleted: "正面提示词预设已删除。",
    deleteConfirm: "确定删除“{name}”吗？参考图也会一并移除。",
    applyNotice: "已替换当前正面提示词。",
    folder: "所属分类",
    allFolders: "全部",
    ungrouped: "未分类",
    newFolder: "新建分类",
    folderPlaceholder: "输入分类/文件夹名称，例如：角色1",
    renameFolder: "重命名分类",
    deleteFolder: "删除分类",
    deleteFolderConfirm: "确定删除分类“{name}”吗？分类内的预设不会被删除，将移回「未分类」。",
    folderCreated: "分类已创建。",
    folderRenamed: "分类已重命名。",
    folderDeleted: "分类已删除，预设已移回未分类。",
    folderExists: "同名分类已存在。",
    folderEmpty: "此分类暂无预设",
    newInFolder: "在此分类新建预设",
    expandAll: "展开全部",
    collapseAll: "折叠全部",
    movedToFolder: "已更新预设分类。",
  },
  "zh-TW": {
    trigger: "正面預設", title: "正面提示詞預設", subtitle: "選擇後直接取代目前正面提示詞；參考圖只供查看，不會參與生成。",
    saveCurrent: "儲存目前內容", createBlank: "手動新增", search: "搜尋名稱、提示詞或分類", empty: "尚無正面提示詞預設", emptyHint: "可儲存目前正面提示詞，也可手動輸入後儲存。", unnamed: "未命名預設", prompt: "正面提示詞", name: "預設名稱", nameHint: "留空時自動使用提示詞開頭命名", promptHint: "只儲存正面提示詞內容", edit: "編輯", remove: "刪除", save: "儲存", cancel: "取消", close: "關閉", apply: "取代目前正面提示詞", images: "參考查看圖", imageCount: "{count}/3 張", imageHint: "只用於辨認和對照，不會自動加入任何生成參數。", imageEmpty: "尚未加入參考圖", addImages: "加入圖片", dropImages: "也可將圖片拖到這裡", imageLimit: "每個預設最多儲存 3 張參考圖。", removeImage: "移除圖片", viewLarge: "查看大圖", saveBeforeImages: "先儲存預設，之後即可加入最多 3 張參考圖。", promptRequired: "請填寫正面提示詞。", duplicate: "相同預設已存在，未重複儲存。", saved: "正面提示詞預設已儲存。", deleted: "正面提示詞預設已刪除。", deleteConfirm: "確定刪除「{name}」嗎？參考圖也會一併移除。", applyNotice: "已取代目前正面提示詞。",
    folder: "所屬分類", allFolders: "全部", ungrouped: "未分類", newFolder: "新增分類", folderPlaceholder: "輸入分類／資料夾名稱，例如：角色1", renameFolder: "重新命名分類", deleteFolder: "刪除分類", deleteFolderConfirm: "確定刪除分類「{name}」嗎？分類內的預設不會被刪除，會移回「未分類」。", folderCreated: "分類已建立。", folderRenamed: "分類已重新命名。", folderDeleted: "分類已刪除，預設已移回未分類。", folderExists: "同名分類已存在。", folderEmpty: "此分類尚無預設", newInFolder: "在此分類新增預設", expandAll: "展開全部", collapseAll: "摺疊全部", movedToFolder: "已更新預設分類。",
  },
  "en-US": {
    trigger: "Prompt presets", title: "Positive prompt presets", subtitle: "Applying a preset replaces the current positive prompt. Reference images are view-only and never enter generation.",
    saveCurrent: "Save current", createBlank: "Create manually", search: "Search names, prompts or folders", empty: "No positive prompt presets yet", emptyHint: "Save the current positive prompt or enter one manually.", unnamed: "Untitled preset", prompt: "Positive prompt", name: "Preset name", nameHint: "Leave blank to name it from the beginning of the prompt", promptHint: "Only positive-prompt text is saved", edit: "Edit", remove: "Delete", save: "Save", cancel: "Cancel", close: "Close", apply: "Replace current positive prompt", images: "Reference images", imageCount: "{count}/3 images", imageHint: "Preset preview images, for viewing only.", imageEmpty: "No reference images", addImages: "Add images", dropImages: "You can also drop images here", imageLimit: "Each preset supports up to 3 reference images.", removeImage: "Remove image", viewLarge: "View full image", saveBeforeImages: "Save the preset first, then add up to 3 reference images.", promptRequired: "Enter a positive prompt.", duplicate: "An identical preset already exists and was not duplicated.", saved: "Positive prompt preset saved.", deleted: "Positive prompt preset deleted.", deleteConfirm: "Delete “{name}” and its reference images?", applyNotice: "Current positive prompt replaced.",
    folder: "Folder", allFolders: "All", ungrouped: "Ungrouped", newFolder: "New folder", folderPlaceholder: "Enter folder name (e.g. Character 1)", renameFolder: "Rename folder", deleteFolder: "Delete folder", deleteFolderConfirm: "Delete folder “{name}”? Presets inside will be kept under Ungrouped.", folderCreated: "Folder created.", folderRenamed: "Folder renamed.", folderDeleted: "Folder deleted; presets moved to Ungrouped.", folderExists: "A folder with that name already exists.", folderEmpty: "No presets in this folder yet", newInFolder: "New preset in folder", expandAll: "Expand all", collapseAll: "Collapse all", movedToFolder: "Preset folder updated.",
  },
  "ja-JP": {
    trigger: "正面プリセット", title: "ポジティブプロンプトプリセット", subtitle: "適用すると現在のポジティブプロンプトを置換します。参照画像は閲覧専用で生成には使われません。",
    saveCurrent: "現在を保存", createBlank: "手動で新規作成", search: "名前・プロンプト・フォルダを検索", empty: "プリセットはまだありません", emptyHint: "現在の内容を保存するか、手動で入力して保存できます。", unnamed: "名称未設定", prompt: "ポジティブプロンプト", name: "プリセット名", nameHint: "空欄の場合はプロンプト冒頭から自動命名", promptHint: "ポジティブプロンプトのみ保存します", edit: "編集", remove: "削除", save: "保存", cancel: "キャンセル", close: "閉じる", apply: "現在の正面プロンプトを置換", images: "参照画像", imageCount: "{count}/3 枚", imageHint: "プリセット確認用の画像です。", imageEmpty: "参照画像なし", addImages: "画像を追加", dropImages: "ここに画像をドロップできます", imageLimit: "各プリセットは最大3枚です。", removeImage: "画像を削除", viewLarge: "大きく表示", saveBeforeImages: "先にプリセットを保存すると、最大3枚の画像を追加できます。", promptRequired: "ポジティブプロンプトを入力してください。", duplicate: "同じプリセットが既にあるため重複保存しませんでした。", saved: "プリセットを保存しました。", deleted: "プリセットを削除しました。", deleteConfirm: "「{name}」と参照画像を削除しますか？", applyNotice: "現在のポジティブプロンプトを置換しました。",
    folder: "フォルダ", allFolders: "すべて", ungrouped: "未分類", newFolder: "フォルダ作成", folderPlaceholder: "フォルダ名を入力（例：キャラ1）", renameFolder: "フォルダ名を変更", deleteFolder: "フォルダを削除", deleteFolderConfirm: "フォルダ「{name}」を削除しますか？中のプリセットは削除されず「未分類」に移動します。", folderCreated: "フォルダを作成しました。", folderRenamed: "フォルダ名を変更しました。", folderDeleted: "フォルダを削除し、プリセットを未分類へ移動しました。", folderExists: "同名のフォルダが既にあります。", folderEmpty: "このフォルダにはまだプリセットがありません", newInFolder: "このフォルダに新規作成", expandAll: "すべて展開", collapseAll: "すべて折りたたむ", movedToFolder: "フォルダを更新しました。",
  },
  "ko-KR": {
    trigger: "긍정 프리셋", title: "긍정 프롬프트 프리셋", subtitle: "적용하면 현재 긍정 프롬프트를 교체합니다. 참고 이미지는 보기 전용이며 생성에 사용되지 않습니다.",
    saveCurrent: "현재 내용 저장", createBlank: "직접 만들기", search: "이름, 프롬프트 또는 폴더 검색", empty: "저장된 긍정 프롬프트가 없습니다", emptyHint: "현재 내용을 저장하거나 직접 입력해 저장할 수 있습니다.", unnamed: "이름 없는 프리셋", prompt: "긍정 프롬프트", name: "프리셋 이름", nameHint: "비워 두면 프롬프트 앞부분으로 자동 이름 지정", promptHint: "긍정 프롬프트만 저장합니다", edit: "편집", remove: "삭제", save: "저장", cancel: "취소", close: "닫기", apply: "현재 긍정 프롬프트 교체", images: "참고 이미지", imageCount: "{count}/3장", imageHint: "프리셋 확인용 이미지입니다.", imageEmpty: "참고 이미지 없음", addImages: "이미지 추가", dropImages: "이미지를 여기에 놓을 수도 있습니다", imageLimit: "프리셋당 최대 3장까지 저장할 수 있습니다.", removeImage: "이미지 제거", viewLarge: "큰 이미지 보기", saveBeforeImages: "먼저 프리셋을 저장한 뒤 최대 3장의 참고 이미지를 추가하세요.", promptRequired: "긍정 프롬프트를 입력하세요.", duplicate: "동일한 프리셋이 이미 있어 중복 저장하지 않았습니다.", saved: "긍정 프롬프트 프리셋을 저장했습니다.", deleted: "긍정 프롬프트 프리셋을 삭제했습니다.", deleteConfirm: "‘{name}’과 참고 이미지를 삭제할까요?", applyNotice: "현재 긍정 프롬프트를 교체했습니다.",
    folder: "폴더", allFolders: "전체", ungrouped: "미분류", newFolder: "새 폴더", folderPlaceholder: "폴더 이름 입력 (예: 캐릭터 1)", renameFolder: "폴더 이름 변경", deleteFolder: "폴더 삭제", deleteFolderConfirm: "‘{name}’ 폴더를 삭제할까요? 안의 프리셋은 삭제되지 않고 ‘미분류’로 이동합니다.", folderCreated: "폴더를 만들었습니다.", folderRenamed: "폴더 이름을 변경했습니다.", folderDeleted: "폴더를 삭제하고 프리셋을 미분류로 옮겼습니다.", folderExists: "같은 이름의 폴더가 이미 있습니다.", folderEmpty: "이 폴더에 프리셋이 없습니다", newInFolder: "이 폴더에 새로 만들기", expandAll: "모두 펼치기", collapseAll: "모두 접기", movedToFolder: "프리셋 폴더를 변경했습니다.",
  },
};

function formatText(value: string, replacements: Record<string, string | number>) {
  return value.replace(/\{([^}]+)\}/g, (_, key: string) => String(replacements[key] ?? ""));
}

function randomId() {
  return globalThis.crypto?.randomUUID?.()
    ?? `positive-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function imageSignature(images: readonly StylePromptPreviewImage[]) {
  return images.map((image) => `${image.id}:${image.filePath}`).join("|");
}

export function PositivePromptPresetControl({
  compact = false,
  value,
  onApply,
  variant = "toolbar",
  character, onApplyCharacters,
}: {
  value: string;
  onApply: (prompt: string) => void;
  variant?: "toolbar" | "field";
  compact?: boolean;
  character?: CharCaptionItem;
  onApplyCharacters?: (captions: CharCaptionItem[]) => void;
}) {
  const language = useAppStore((state) => state.settings?.language ?? "zh-CN");
  const settings = useAppStore((state) => state.settings);
  const refreshSettings = useAppStore((state) => state.refreshSettings);
  const setToast = useAppStore((state) => state.setToast);
  const text = TEXT[language];
  const presets = settings?.positivePromptPresets ?? [];
  const savedGroups = settings?.positivePromptPresetGroups ?? [];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeGroup, setActiveGroup] = useState<string>(POSITIVE_PRESET_FILTER_ALL);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [ungroupedExpanded, setUngroupedExpanded] = useState(true);
  const [folderEditor, setFolderEditor] = useState<
    { mode: "create" } | { mode: "rename"; oldName: string } | null
  >(null);
  const [folderInput, setFolderInput] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftGroup, setDraftGroup] = useState("");
  const [draftNewFolderOpen, setDraftNewFolderOpen] = useState(false);
  const [draftNewFolderName, setDraftNewFolderName] = useState("");
  const [draftPrompt, setDraftPrompt] = useState("");
  const [draftCaptions,setDraftCaptions] = useState<CharCaptionItem[]>([]);
  const roleLabel=(index:number)=>desktopUiText(language,"character.label").replace("{index}",String(index+1));
  const [status, setStatus] = useState("");
  const [dragging, setDragging] = useState(false);
  const [activeImageId, setActiveImageId] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [lightbox, setLightbox] = useState<StylePromptPreviewImage | null>(null);
  const [imageAspectRatios, setImageAspectRatios] = useState<Record<string, number>>({});
  const [hoverPreview, setHoverPreview] = useState<{
    presetId: string;
    left: number;
    top: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const selected = presets.find((preset) => preset.id === selectedId) ?? null;
  const grouped = useMemo(
    () => groupPositivePromptPresets(presets, savedGroups, { query, activeGroup }),
    [presets, savedGroups, query, activeGroup],
  );
  const groups = grouped.groups;
  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const preset of presets) {
      const clean = normalizePositivePromptPresetGroup(preset.group);
      if (!clean) continue;
      const key = clean.toLocaleLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [presets]);
  const selectedImages = selected?.previewImages ?? [];
  const previewImages = lightbox && !selectedImages.some(image => image.id === lightbox.id)
    ? [...selectedImages, lightbox] : selectedImages;
  const activeImage = selectedImages.find((image) => image.id === activeImageId)
    ?? selectedImages[0]
    ?? null;
  const activeImageRatio = activeImage ? imageAspectRatios[activeImage.id] : undefined;
  const activeImageShape = activeImageRatio == null
    ? "loading"
    : activeImageRatio < 0.86
      ? "portrait"
      : activeImageRatio > 1.34
        ? "landscape"
        : "square";
  const hoveredPreset = hoverPreview
    ? presets.find((preset) => preset.id === hoverPreview.presetId) ?? null
    : null;
  const hoveredPresetImages = hoveredPreset?.previewImages ?? [];

  const persist = useCallback(async (next: PositivePromptPreset[], nextGroups?: string[]) => {
    await window.naiDesktop.setSetting("positivePromptPresets", next);
    if (nextGroups !== undefined) {
      await window.naiDesktop.setSetting("positivePromptPresetGroups", nextGroups);
    }
    await refreshSettings();
  }, [refreshSettings]);

  const persistGroups = useCallback(async (nextGroups: string[]) => {
    await window.naiDesktop.setSetting("positivePromptPresetGroups", nextGroups);
    await refreshSettings();
  }, [refreshSettings]);

  useEffect(() => {
    if (
      activeGroup !== POSITIVE_PRESET_FILTER_ALL &&
      activeGroup !== POSITIVE_PRESET_FILTER_UNGROUPED &&
      !groups.includes(activeGroup)
    ) {
      setActiveGroup(POSITIVE_PRESET_FILTER_ALL);
    }
  }, [activeGroup, groups]);

  useEffect(() => {
    if (!open) return;
    if (!selectedId || !presets.some((preset) => preset.id === selectedId)) {
      setSelectedId(presets[0]?.id ?? "");
    }
  }, [open, presets, selectedId]);

  useEffect(() => {
    setActiveImageId(selectedImages[0]?.id ?? "");
    setHistoryOpen(false);
  }, [selected?.id]);

  useEffect(() => {
    if (!open || !selected || editingId !== null) return;
    let cancelled = false;
    const known = selected.previewImages ?? [];
    void window.naiDesktop.reconcileStylePromptPresetImages(
      positivePromptPresetStorageId(selected.id),
      known,
    ).then(async (restored) => {
      if (cancelled || imageSignature(restored) === imageSignature(known)) return;
      await persist(presets.map((preset) =>
        preset.id === selected.id ? { ...preset, previewImages: restored } : preset));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [editingId, open, persist, presets, selected]);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (lightbox) setLightbox(null);
      else if (historyOpen) setHistoryOpen(false);
      else if (folderEditor) setFolderEditor(null);
      else if (draftNewFolderOpen) setDraftNewFolderOpen(false);
      else if (editingId !== null) setEditingId(null);
      else setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [draftNewFolderOpen, editingId, folderEditor, historyOpen, lightbox, open]);

  function startCreate(useCurrent: boolean, targetGroup?: string) {
    setHistoryOpen(false);
    setFolderEditor(null);
    setDraftNewFolderOpen(false);
    setDraftNewFolderName("");
    setEditingId("");
    const initialGroup = targetGroup !== undefined
      ? targetGroup
      : activeGroup !== POSITIVE_PRESET_FILTER_ALL && activeGroup !== POSITIVE_PRESET_FILTER_UNGROUPED
        ? activeGroup
        : "";
    setDraftGroup(initialGroup);
    setDraftCaptions(useCurrent && character ? normalizeCharacterCaptions([{...character,prompt:value}]).map(({id:_,...c})=>c) : []);
    setDraftPrompt(useCurrent ? value : "");
    setDraftName(useCurrent && value.trim()
      ? defaultPositivePromptPresetName(value, presets.length + 1)
      : "");
    setStatus("");
  }

  function startEdit(preset: PositivePromptPreset) {
    setHistoryOpen(false);
    setFolderEditor(null);
    setDraftNewFolderOpen(false);
    setDraftNewFolderName("");
    setEditingId(preset.id);
    setDraftName(preset.name);
    setDraftGroup(normalizePositivePromptPresetGroup(preset.group));
    setDraftPrompt(preset.prompt);
    setDraftCaptions((preset.captions ?? []).map(c=>({...c})));
    setStatus("");
  }

  async function submitFolderEditor() {
    if (!folderEditor) return;
    const clean = normalizePositivePromptPresetGroup(folderInput);
    if (!clean) return;
    setBusy(true);
    try {
      if (folderEditor.mode === "create") {
        const res = addPositivePromptPresetGroup(groups, clean);
        if (!res.added) {
          setStatus(text.folderExists);
          return;
        }
        await persistGroups(res.groups);
        setExpandedFolders((current) => ({ ...current, [res.name]: true }));
        setFolderEditor(null);
        setFolderInput("");
        setStatus(text.folderCreated);
        setToast(text.folderCreated);
      } else {
        const res = renamePositivePromptPresetGroup(groups, presets, folderEditor.oldName, clean);
        if (!res.renamed) {
          setStatus(clean.toLocaleLowerCase() !== folderEditor.oldName.toLocaleLowerCase() ? text.folderExists : "");
          if (clean === folderEditor.oldName) {
            setFolderEditor(null);
            setFolderInput("");
          }
          return;
        }
        await persist(res.presets, res.groups);
        setExpandedFolders((current) => {
          const next = { ...current };
          const wasOpen = next[folderEditor.oldName];
          delete next[folderEditor.oldName];
          if (wasOpen !== undefined) next[res.name] = wasOpen;
          return next;
        });
        if (activeGroup === folderEditor.oldName) setActiveGroup(res.name);
        setFolderEditor(null);
        setFolderInput("");
        setStatus(text.folderRenamed);
        setToast(text.folderRenamed);
      }
    } finally {
      setBusy(false);
    }
  }

  async function createDraftFolderInline() {
    const clean = normalizePositivePromptPresetGroup(draftNewFolderName);
    if (!clean) return;
    setBusy(true);
    try {
      const res = addPositivePromptPresetGroup(groups, clean);
      if (res.added) {
        await persistGroups(res.groups);
      }
      setDraftGroup(res.name || clean);
      setDraftNewFolderOpen(false);
      setDraftNewFolderName("");
      setStatus(res.added ? text.folderCreated : text.folderExists);
    } finally {
      setBusy(false);
    }
  }

  async function deleteFolder(folderName: string) {
    if (!(await confirmAction(formatText(text.deleteFolderConfirm, { name: folderName })))) return;
    setBusy(true);
    try {
      const res = removePositivePromptPresetGroup(groups, presets, folderName);
      await persist(res.presets, res.groups);
      if (activeGroup === folderName) setActiveGroup(POSITIVE_PRESET_FILTER_ALL);
      setExpandedFolders((current) => {
        const next = { ...current };
        delete next[folderName];
        return next;
      });
      setStatus(text.folderDeleted);
      setToast(text.folderDeleted);
    } finally {
      setBusy(false);
    }
  }

  async function movePresetToGroup(preset: PositivePromptPreset, targetGroup: string) {
    const clean = normalizePositivePromptPresetGroup(targetGroup);
    if (normalizePositivePromptPresetGroup(preset.group) === clean) return;
    setBusy(true);
    try {
      const next: PositivePromptPreset[] = presets.map((item) => {
        if (item.id !== preset.id) return item;
        if (!clean) {
          const { group: _removed, ...rest } = item;
          return rest;
        }
        return { ...item, group: clean };
      });
      const nextGroups = clean
        ? collectPositivePromptPresetGroups([...groups, clean], next)
        : undefined;
      await persist(next, nextGroups);
      if (clean) {
        setExpandedFolders((current) => ({ ...current, [clean]: true }));
      }
      setStatus(text.movedToFolder);
      setToast(text.movedToFolder);
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    const prompt = draftCaptions.length ? draftCaptions.map(c=>c.prompt).join("\n") : draftPrompt;
    if (!prompt.trim() && !draftCaptions.length) {
      setStatus(text.promptRequired);
      return;
    }
    setBusy(true);
    try {
      const requestedName = draftName.trim()
        || defaultPositivePromptPresetName(prompt, presets.length + 1);
      const cleanGroup = normalizePositivePromptPresetGroup(draftGroup);
      const duplicate = presets.find((preset) =>
        preset.id !== editingId
        && samePositivePromptPreset(preset, { name: requestedName, prompt, captions: draftCaptions }));
      if (duplicate) {
        setSelectedId(duplicate.id);
        setEditingId(null);
        setStatus(text.duplicate);
        return;
      }
      const name = uniquePositivePromptPresetName(
        presets,
        requestedName,
        editingId || "",
      ).value;
      let next: PositivePromptPreset[];
      let id = editingId || randomId();
      if (editingId) {
        next = presets.map((preset) => {
          if (preset.id !== editingId) return preset;
          const updated: PositivePromptPreset = { ...preset, name, prompt, captions: draftCaptions };
          if (cleanGroup) updated.group = cleanGroup;
          else delete updated.group;
          return updated;
        });
      } else {
        next = [{
          id,
          name,
          ...(cleanGroup ? { group: cleanGroup } : {}),
          prompt,
          captions: draftCaptions,
          createdAt: new Date().toISOString(),
          previewImages: [],
        }, ...presets];
      }
      const nextGroups = cleanGroup
        ? collectPositivePromptPresetGroups([...groups, cleanGroup], next)
        : undefined;
      await persist(next, nextGroups);
      if (cleanGroup) {
        setExpandedFolders((current) => ({ ...current, [cleanGroup]: true }));
      }
      setSelectedId(id);
      setEditingId(null);
      setHistoryOpen(false);
      setStatus(text.saved);
      setToast(text.saved);
    } finally {
      setBusy(false);
    }
  }

  async function deletePreset(preset: PositivePromptPreset) {
    if (!(await confirmAction(formatText(text.deleteConfirm, { name: preset.name })))) return;
    setBusy(true);
    try {
      await window.naiDesktop.deleteStylePromptPresetImages(
        positivePromptPresetStorageId(preset.id),
      );
      const next = presets.filter((item) => item.id !== preset.id);
      await persist(next);
      setSelectedId(next[0]?.id ?? "");
      setEditingId(null);
      setStatus(text.deleted);
      setToast(text.deleted);
    } finally {
      setBusy(false);
    }
  }

  async function updateImages(
    preset: PositivePromptPreset,
    images: StylePromptPreviewImage[],
  ) {
    await persist(presets.map((item) => item.id === preset.id
      ? { ...item, previewImages: images.slice(0, POSITIVE_PROMPT_PRESET_IMAGE_LIMIT) }
      : item));
  }

  async function importImages(
    preset: PositivePromptPreset,
    sourcePaths?: string[],
  ) {
    setBusy(true);
    try {
      const storageId = positivePromptPresetStorageId(preset.id);
      const current = await window.naiDesktop.reconcileStylePromptPresetImages(
        storageId,
        preset.previewImages ?? [],
      );
      const available = POSITIVE_PROMPT_PRESET_IMAGE_LIMIT - current.length;
      if (available <= 0) {
        setStatus(text.imageLimit);
        return;
      }
      const imported = sourcePaths
        ? await window.naiDesktop.importStylePromptPresetImagePaths(sourcePaths, storageId, available)
        : await window.naiDesktop.importStylePromptPresetImages(storageId, available, text.images);
      if (!imported.length) return;
      await updateImages(preset, [...current, ...imported]);
      setActiveImageId(imported[0].id);
      setStatus(formatText(text.imageCount, { count: current.length + imported.length }));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeImage(
    preset: PositivePromptPreset,
    image: StylePromptPreviewImage,
  ) {
    setBusy(true);
    try {
      await window.naiDesktop.deleteStylePromptPresetImage(
        positivePromptPresetStorageId(preset.id),
        image.id,
      );
      const next = (preset.previewImages ?? []).filter((item) => item.id !== image.id);
      await updateImages(preset, next);
      setActiveImageId(next[0]?.id ?? "");
    } finally {
      setBusy(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>, preset: PositivePromptPreset) {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDragging(false);
    const paths = droppedImagePaths(
      event.dataTransfer,
      POSITIVE_PROMPT_PRESET_IMAGE_LIMIT - (preset.previewImages?.length ?? 0),
    );
    if (paths.length) void importImages(preset, paths);
  }

  function applyPreset(preset: PositivePromptPreset) {
    if (preset.captions?.length) {
      if (preset.captions.length > maxNAICharacterPrompts(useAppStore.getState().params.model)) {
        setStatus(characterPresetText(language).capacity);return;
      }
      if(onApplyCharacters) onApplyCharacters(preset.captions.map(c=>({...c})));
      else useAppStore.getState().setCharCaptions(normalizeCharacterCaptions(preset.captions));
    } else onApply(preset.prompt);
    setToast(preset.captions?.length ? characterPresetText(language).apply : text.applyNotice);
    setOpen(false);
  }

  function rememberImageAspect(imageId: string, image: HTMLImageElement) {
    if (image.naturalWidth <= 0 || image.naturalHeight <= 0) return;
    const ratio = Math.round(Math.min(3.2, Math.max(0.45,
      image.naturalWidth / image.naturalHeight)) * 1000) / 1000;
    setImageAspectRatios((current) => current[imageId] === ratio
      ? current
      : { ...current, [imageId]: ratio });
  }

  function showListHoverPreview(preset: PositivePromptPreset, anchor: HTMLElement) {
    if (!(preset.previewImages ?? []).length) {
      setHoverPreview(null);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(360, Math.max(280, window.innerWidth - 24));
    const rightSide = rect.right + 10;
    const left = rightSide + width <= window.innerWidth - 12
      ? rightSide
      : Math.max(12, rect.left - width - 10);
    const top = Math.max(12, Math.min(rect.top, window.innerHeight - 380));
    setHoverPreview({ presetId: preset.id, left, top });
  }

  const showHistoryPicker =
    historyOpen && selectedImages.length < POSITIVE_PROMPT_PRESET_IMAGE_LIMIT;
  const imagePanel = selected ? (
    <section
      className={clsx("positive-preset-images", dragging && "dragging")}
      onDragEnter={(event) => {
        if (!hasDraggedFiles(event.dataTransfer)) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (!hasDraggedFiles(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragging(false);
      }}
      data-image-paste="drop" data-image-paste-multiple="true" tabIndex={0} onDrop={(event) => handleDrop(event, selected)}
    >
      <header>
        <div><strong>{text.images}</strong><small>{formatText(text.imageCount, { count: selectedImages.length })}</small></div>
        <div className="positive-preset-image-actions">
          <Button
            type="button"
            variant="secondary"
            aria-pressed={showHistoryPicker}
            disabled={busy || selectedImages.length >= POSITIVE_PROMPT_PRESET_IMAGE_LIMIT}
            onClick={() => setHistoryOpen((current) => !current)}
          ><Icon name="history" />{historyPickerText(language)[0]}</Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy || selectedImages.length >= POSITIVE_PROMPT_PRESET_IMAGE_LIMIT}
            onClick={() => void importImages(selected)}
          ><Icon name="plus" />{text.addImages}</Button>
        </div>
      </header>
      {showHistoryPicker ? (
        <div className="positive-preset-history-picker">
          <HistoryImagePicker
            onChoose={(paths) => void importImages(selected, paths)}
            onClose={() => setHistoryOpen(false)}
          />
        </div>
      ) : activeImage ? (
        <button
          type="button"
          className={clsx("positive-preset-large-preview", `is-${activeImageShape}`)}
          onClick={() => setLightbox(activeImage)}
          title={text.viewLarge}
        >
          <img
            src={activeImage.fileUrl}
            alt={`${selected.name} · ${activeImage.name}`}
            onLoad={(event) => rememberImageAspect(activeImage.id, event.currentTarget)}
          />
          <span><Icon name="maximize" />{text.viewLarge}</span>
        </button>
      ) : (
        <button
          type="button"
          className="positive-preset-image-empty"
          disabled={busy}
          onClick={() => void importImages(selected)}
        >
          <Icon name="images" />
          <strong>{text.imageEmpty}</strong>
          <span>{text.dropImages}</span>
        </button>
      )}
      {!showHistoryPicker && selectedImages.length > 0 && <div className="positive-preset-thumbnails">
        {selectedImages.map((image) => (
          <article key={image.id} className={clsx(image.id === activeImage?.id && "active")}>
            <button
              type="button"
              onMouseEnter={() => setActiveImageId(image.id)}
              onFocus={() => setActiveImageId(image.id)}
              onClick={() => setLightbox(image)}
              title={text.viewLarge}
            ><img src={image.fileUrl} alt={image.name} loading="lazy" /></button>
            <button
              type="button"
              className="remove"
              aria-label={`${text.removeImage}: ${image.name}`}
              title={text.removeImage}
              disabled={busy}
              onClick={() => void removeImage(selected, image)}
            ><Icon name="trash" /></button>
          </article>
        ))}
      </div>}
      <p>{text.imageHint}</p>
    </section>
  ) : null;

  const hasQuery = query.trim().length > 0;
  const isFolderOpen = (folderName: string) =>
    hasQuery || activeGroup === folderName || Boolean(expandedFolders[folderName]);
  const allFoldersOpen =
    grouped.sections.length > 0 &&
    grouped.sections.every((section) => isFolderOpen(section.name));

  function toggleFolder(folderName: string) {
    setHoverPreview(null);
    setExpandedFolders((current) => ({ ...current, [folderName]: !current[folderName] }));
  }

  function toggleAllFolders() {
    const nextOpen = !allFoldersOpen;
    setExpandedFolders((current) => {
      const next = { ...current };
      for (const section of grouped.sections) next[section.name] = nextOpen;
      return next;
    });
  }

  function renderPresetRow(preset: PositivePromptPreset) {
    const firstImage = preset.previewImages?.[0];
    return (
      <button
        type="button"
        className={clsx("positive-preset-list-item", preset.id === selected?.id && "active")}
        key={preset.id}
        data-testid={`positive-preset-item-${preset.id}`}
        onMouseEnter={(event) => showListHoverPreview(preset, event.currentTarget)}
        onMouseLeave={() => setHoverPreview(null)}
        onFocus={(event) => showListHoverPreview(preset, event.currentTarget)}
        onBlur={() => setHoverPreview(null)}
        onClick={() => {
          setHoverPreview(null);
          setSelectedId(preset.id);
          setStatus("");
        }}
      >
        <span className="positive-preset-list-image">
          {firstImage ? <img src={firstImage.fileUrl} alt="" loading="lazy" /> : <Icon name="template" />}
        </span>
        <span className="positive-preset-list-copy">
          <strong>{preset.name || text.unnamed}</strong>
          <small>{preset.prompt}</small>
        </span>
        <span className="positive-preset-list-count">
          <Icon name="images" />{preset.previewImages?.length ?? 0}
        </span>
      </button>
    );
  }

  const folderOptions = useMemo<SelectMenuOption[]>(() => [
    { value: "", label: text.ungrouped },
    ...groups.map((group) => ({ value: group, label: group })),
  ], [groups, text.ungrouped]);

  return <>
    <button
      type="button"
      className={`${compact ? "compact-icon-button " : ""}${variant === "toolbar" ? "prompt-tool-btn" : "btn btn-secondary positive-preset-field-trigger"}`}
      title={text.trigger} aria-label={text.trigger} data-tooltip={text.trigger}
      aria-haspopup="dialog"
      onClick={() => {
        setOpen(true);
        setEditingId(null);
        setFolderEditor(null);
        setHistoryOpen(false);
        setHoverPreview(null);
        setStatus("");
      }}
    ><Icon name="template" />{!compact&&<span>{text.trigger}</span>}</button>
    {open && <AppPortal>
      <div className="modal-backdrop positive-preset-backdrop" onMouseDown={() => setOpen(false)}>
        <section
          className="positive-preset-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="positive-preset-title"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header className="positive-preset-modal-header">
            <div>
              <span><Icon name="template" /></span>
              <div><h2 id="positive-preset-title">{text.title}</h2><p>{selected?.captions?.length ? `${desktopUiText(language,"character.title")} · ${selected.captions.length}` : text.subtitle}</p></div>
            </div>
            <button type="button" aria-label={text.close} onClick={() => setOpen(false)}><Icon name="close" /></button>
          </header>

          {editingId !== null ? <div className={clsx("positive-preset-editor", !(editingId && selected?.id === editingId) && "is-creating")}>
            <div className="positive-preset-editor-fields">
              <div className="positive-preset-editor-meta">
                <label className="positive-preset-editor-name"><span>{text.name}</span><input value={draftName} placeholder={text.nameHint} onChange={(event) => setDraftName(event.target.value)} /></label>
                <div className="positive-preset-editor-group">
                  <div className="positive-preset-editor-group-field">
                    <span>{text.folder}</span>
                    <div className="positive-preset-editor-group-row">
                      <SelectMenu
                        id="positive-preset-editor-folder"
                        ariaLabel={text.folder}
                        className="positive-preset-folder-select"
                        value={draftGroup}
                        options={folderOptions}
                        disabled={busy}
                        onChange={(nextValue) => setDraftGroup(nextValue)}
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => {
                          setDraftNewFolderOpen((current) => !current);
                          setDraftNewFolderName("");
                        }}
                      ><Icon name="folder" />{text.newFolder}</Button>
                    </div>
                  </div>
                  {draftNewFolderOpen && (
                    <div className="positive-preset-inline-folder-form">
                      <input
                        value={draftNewFolderName}
                        placeholder={text.folderPlaceholder}
                        aria-label={text.newFolder}
                        onChange={(event) => setDraftNewFolderName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void createDraftFolderInline();
                          } else if (event.key === "Escape") {
                            event.stopPropagation();
                            setDraftNewFolderOpen(false);
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busy || !draftNewFolderName.trim()}
                        onClick={() => void createDraftFolderInline()}
                      ><Icon name="check" />{text.save}</Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setDraftNewFolderOpen(false)}
                      >{text.cancel}</Button>
                    </div>
                  )}
                </div>
              </div>
              {draftCaptions.length ? draftCaptions.map((caption,index)=><fieldset key={index}><legend>{roleLabel(index)}</legend><label><span>{text.prompt}</span><textarea value={caption.prompt} onChange={e=>setDraftCaptions(old=>old.map((c,i)=>i===index?{...c,prompt:e.target.value}:c))}/></label><label><span>{desktopUiText(language,"character.negative")}</span><textarea value={caption.negativePrompt ?? ''} onChange={e=>setDraftCaptions(old=>old.map((c,i)=>i===index?{...c,negativePrompt:e.target.value}:c))}/></label></fieldset>) : <label className="positive-preset-editor-prompt"><span>{text.prompt}</span><textarea value={draftPrompt} placeholder={text.promptHint} onChange={(event) => setDraftPrompt(event.target.value)} /></label>}
            </div>
            {editingId && selected?.id === editingId ? imagePanel : <div className="positive-preset-save-first"><Icon name="images" /><span>{text.saveBeforeImages}</span></div>}
            {status && <p className="positive-preset-status" role="status">{status}</p>}
            <footer>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditingId(null)}>{text.cancel}</Button>
              <Button type="button" variant="primary" disabled={busy || (!draftPrompt.trim() && !draftCaptions.length)} onClick={() => void saveDraft()}><Icon name="check" />{text.save}</Button>
            </footer>
          </div> : <>
            <div className="positive-preset-controls">
              <div className="positive-preset-toolbar">
                <label><Icon name="search" /><input value={query} placeholder={text.search} onChange={(event) => setQuery(event.target.value)} />{query && <button type="button" aria-label={text.remove} onClick={() => setQuery("")}><Icon name="clear" /></button>}</label>
                <div>
                  <Button
                    type="button"
                    variant="secondary"
                    data-testid="positive-preset-new-folder"
                    onClick={() => {
                      setFolderEditor({ mode: "create" });
                      setFolderInput("");
                      setStatus("");
                    }}
                  ><Icon name="folder" />{text.newFolder}</Button>
                  <Button type="button" variant="secondary" onClick={() => startCreate(false)}><Icon name="plus" />{text.createBlank}</Button>
                  <Button type="button" variant="primary" disabled={!value.trim()} onClick={() => startCreate(true)}><Icon name="pin" />{text.saveCurrent}</Button>
                </div>
              </div>
              {(groups.length > 0 || folderEditor !== null) && (
                <div className="positive-preset-folder-bar">
                  {folderEditor !== null && (
                    <div className="positive-preset-inline-folder-form" data-testid="positive-preset-folder-form">
                      <Icon name="folder" />
                      <input
                        autoFocus
                        value={folderInput}
                        placeholder={text.folderPlaceholder}
                        aria-label={folderEditor.mode === "create" ? text.newFolder : text.renameFolder}
                        onChange={(event) => setFolderInput(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void submitFolderEditor();
                          } else if (event.key === "Escape") {
                            event.stopPropagation();
                            setFolderEditor(null);
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busy || !folderInput.trim()}
                        onClick={() => void submitFolderEditor()}
                      ><Icon name="check" />{text.save}</Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setFolderEditor(null)}
                      >{text.cancel}</Button>
                    </div>
                  )}
                  {groups.length > 0 && (
                    <div className="positive-preset-folder-chips">
                      <button
                        type="button"
                        className={clsx("positive-preset-folder-chip", activeGroup === POSITIVE_PRESET_FILTER_ALL && "active")}
                        onClick={() => setActiveGroup(POSITIVE_PRESET_FILTER_ALL)}
                      >{text.allFolders} <span>{presets.length}</span></button>
                      {groups.map((group) => (
                        <button
                          key={group}
                          type="button"
                          className={clsx("positive-preset-folder-chip", activeGroup === group && "active")}
                          onClick={() => {
                            if (activeGroup === group) {
                              setActiveGroup(POSITIVE_PRESET_FILTER_ALL);
                            } else {
                              setActiveGroup(group);
                              setExpandedFolders((current) => ({ ...current, [group]: true }));
                            }
                          }}
                        ><Icon name="folder" />{group} <span>{groupCounts.get(group.toLocaleLowerCase()) ?? 0}</span></button>
                      ))}
                      {grouped.ungroupedTotal > 0 && (
                        <button
                          type="button"
                          className={clsx("positive-preset-folder-chip", activeGroup === POSITIVE_PRESET_FILTER_UNGROUPED && "active")}
                          onClick={() => setActiveGroup(
                            activeGroup === POSITIVE_PRESET_FILTER_UNGROUPED
                              ? POSITIVE_PRESET_FILTER_ALL
                              : POSITIVE_PRESET_FILTER_UNGROUPED,
                          )}
                        >{text.ungrouped} <span>{grouped.ungroupedTotal}</span></button>
                      )}
                      {activeGroup === POSITIVE_PRESET_FILTER_ALL && grouped.sections.length > 0 && !hasQuery && (
                        <button
                          type="button"
                          className="positive-preset-folder-chip is-utility"
                          onClick={toggleAllFolders}
                        >{allFoldersOpen ? text.collapseAll : text.expandAll}</button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="positive-preset-browser">
              <nav
                className="positive-preset-list"
                aria-label={text.title}
                onScroll={() => setHoverPreview(null)}
              >
                {grouped.sections.length === 0 && grouped.ungrouped.length === 0 ? (
                  <div className="positive-preset-list-empty">
                    <Icon name="template" />
                    <strong>{text.empty}</strong>
                    <span>{text.emptyHint}</span>
                  </div>
                ) : grouped.sections.length === 0 ? (
                  grouped.ungrouped.map((preset) => renderPresetRow(preset))
                ) : (
                  <>
                    {grouped.sections.map((section) => {
                      const expanded = isFolderOpen(section.name);
                      const cover = section.previewImages[0];
                      return (
                        <section
                          key={section.name}
                          className={clsx("positive-preset-folder", expanded && "is-expanded")}
                          data-testid={`positive-preset-folder-${section.name}`}
                        >
                          <div className="positive-preset-folder-head">
                            <button
                              type="button"
                              className="positive-preset-folder-toggle"
                              aria-expanded={expanded}
                              onClick={() => toggleFolder(section.name)}
                            >
                              <Icon name="chevronRight" className="positive-preset-folder-chevron" />
                              <span
                                className={clsx(
                                  "positive-preset-folder-cover",
                                  (section.totalCount > 1 || section.previewImages.length > 1) && "has-stack",
                                )}
                              >
                                {cover ? (
                                  <img src={cover.fileUrl} alt="" loading="lazy" />
                                ) : (
                                  <Icon name={expanded ? "folderOpen" : "folder"} />
                                )}
                              </span>
                              <span className="positive-preset-folder-name">{section.name}</span>
                              <span className="positive-preset-folder-badge">{section.presets.length}</span>
                            </button>
                            <div className="positive-preset-folder-actions">
                              <button
                                type="button"
                                aria-label={text.newInFolder}
                                title={text.newInFolder}
                                disabled={busy}
                                onClick={() => startCreate(Boolean(value.trim()), section.name)}
                              ><Icon name="plus" /></button>
                              <button
                                type="button"
                                aria-label={text.renameFolder}
                                title={text.renameFolder}
                                disabled={busy}
                                onClick={() => {
                                  setFolderEditor({ mode: "rename", oldName: section.name });
                                  setFolderInput(section.name);
                                  setStatus("");
                                }}
                              ><Icon name="draw" /></button>
                              <button
                                type="button"
                                aria-label={text.deleteFolder}
                                title={text.deleteFolder}
                                disabled={busy}
                                onClick={() => void deleteFolder(section.name)}
                              ><Icon name="trash" /></button>
                            </div>
                          </div>
                          <div
                            className="positive-preset-folder-collapse"
                            data-testid={`positive-preset-folder-body-${section.name}`}
                            aria-hidden={!expanded}
                            inert={!expanded}
                          >
                            <div className="positive-preset-folder-collapse-inner">
                              <div className="positive-preset-folder-items">
                                {section.presets.length === 0 ? (
                                  <div className="positive-preset-folder-empty">
                                    <span>{text.folderEmpty}</span>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => startCreate(Boolean(value.trim()), section.name)}
                                    ><Icon name="plus" />{text.newInFolder}</button>
                                  </div>
                                ) : (
                                  section.presets.map((preset) => renderPresetRow(preset))
                                )}
                              </div>
                            </div>
                          </div>
                        </section>
                      );
                    })}
                    {grouped.ungrouped.length > 0 && (
                      <section className={clsx("positive-preset-folder is-ungrouped", (hasQuery || ungroupedExpanded) && "is-expanded")}>
                        <div className="positive-preset-folder-head">
                          <button
                            type="button"
                            className="positive-preset-folder-toggle"
                            aria-expanded={hasQuery || ungroupedExpanded}
                            onClick={() => setUngroupedExpanded((current) => !current)}
                          >
                            <Icon name="chevronRight" className="positive-preset-folder-chevron" />
                            <span className="positive-preset-folder-cover">
                              <Icon name="template" />
                            </span>
                            <span className="positive-preset-folder-name">{text.ungrouped}</span>
                            <span className="positive-preset-folder-badge">{grouped.ungrouped.length}</span>
                          </button>
                        </div>
                        <div
                          className="positive-preset-folder-collapse"
                          aria-hidden={!(hasQuery || ungroupedExpanded)}
                          inert={!(hasQuery || ungroupedExpanded)}
                        >
                          <div className="positive-preset-folder-collapse-inner">
                            <div className="positive-preset-folder-items">
                              {grouped.ungrouped.map((preset) => renderPresetRow(preset))}
                            </div>
                          </div>
                        </div>
                      </section>
                    )}
                  </>
                )}
              </nav>
              <article className="positive-preset-detail">
                {selected ? <>
                  <header>
                    <div>
                      <h3>{selected.name}</h3>
                      <div className="positive-preset-detail-meta">
                        <small>{new Date(selected.createdAt).toLocaleDateString(language)}</small>
                        <div className="positive-preset-group-move">
                          <Icon name="folder" />
                          <SelectMenu
                            id="positive-preset-detail-folder"
                            ariaLabel={text.folder}
                            className="positive-preset-group-move-select"
                            minMenuWidth={180}
                            disabled={busy}
                            value={normalizePositivePromptPresetGroup(selected.group)}
                            options={folderOptions}
                            onChange={(nextValue) => void movePresetToGroup(selected, nextValue)}
                          />
                        </div>
                      </div>
                    </div>
                    <div>
                      <Button type="button" variant="secondary" disabled={busy} onClick={() => startEdit(selected)}><Icon name="draw" />{text.edit}</Button>
                      <Button type="button" variant="ghost" disabled={busy} onClick={() => void deletePreset(selected)}><Icon name="trash" />{text.remove}</Button>
                    </div>
                  </header>
                  <section className="positive-preset-prompt-preview"><strong>{text.prompt}</strong><p>{selected.captions?.length ? selected.captions.map((c,i)=>`${roleLabel(i)}: ${c.prompt}`).join("\n") : selected.prompt}</p></section>
                  {imagePanel}
                  {status && <p className="positive-preset-status" role="status">{status}</p>}
                  <footer><Button type="button" variant="primary" onClick={() => applyPreset(selected)}><Icon name="swap" />{selected.captions?.length ? `${characterPresetText(language).apply} · ${selected.captions.length}` : text.apply}</Button></footer>
                </> : <div className="positive-preset-detail-empty"><Icon name="template" /><strong>{text.empty}</strong><span>{text.emptyHint}</span></div>}
              </article>
            </div>
          </>}
         </section>
       </div>
       {hoveredPreset && hoverPreview && hoveredPresetImages.length > 0 && (
         <aside
           className="positive-preset-list-hover-preview"
           aria-hidden="true"
           style={{ left: hoverPreview.left, top: hoverPreview.top }}
         >
           <header>
             <strong>{hoveredPreset.name || text.unnamed}</strong>
             <small>{formatText(text.imageCount, { count: hoveredPresetImages.length })}</small>
           </header>
           <div>
             {hoveredPresetImages.map((image) => (
               <img
                 key={image.id}
                 src={image.fileUrl}
                 alt=""
                 onLoad={(event) => rememberImageAspect(image.id, event.currentTarget)}
               />
             ))}
           </div>
         </aside>
       )}
       {lightbox && <div className="positive-preset-lightbox" role="dialog" aria-modal="true" aria-label={text.viewLarge} onMouseDown={() => setLightbox(null)}>
        <button type="button" aria-label={text.close} onClick={() => setLightbox(null)}><Icon name="close" /></button>
        <PreviewImageViewer images={previewImages.map(image => ({src: image.fileUrl, alt: image.name}))} index={Math.max(0,previewImages.findIndex(image => image.id === lightbox.id))} onIndex={index => setLightbox(previewImages[index])} onBackgroundClick={() => setLightbox(null)} />
        <span>{lightbox.name}</span>
      </div>}
    </AppPortal>}
  </>;
}
