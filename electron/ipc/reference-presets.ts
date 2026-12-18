import { preciseReferenceType } from "../../src/types";
import {createHash} from 'node:crypto';
import { app, dialog } from "electron";
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { toLocalMediaUrl } from "./local-media-protocol";
import JSZip from "jszip";
import type {
  ReferencePreset,
  ReferencePresetExportRequest,
  ReferencePresetLibrary,
  ReferencePresetOperationResult,
  ReferencePresetSaveRequest,
} from "../../src/types";

const FORMAT = "langbai-reference-presets";
const ARCHIVE_VERSION = 1;
const LIBRARY_VERSION = 2;
const MAX_PRESETS = 5000;
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const SUPPORTED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
export const LEGACY_REFERENCE_PRESET_GROUPS = [
  "原神", "妮姬", "崩坏三", "明日方舟", "星穹铁道", "绝区零",
  "蔚蓝档案", "鸣潮", "终末地", "异环",
] as const;

function normalizedGroups(groups: string[]) {
  return [...new Set(groups)].filter(Boolean);
}

function migrateLegacyGroups(groups: string[], presets: Array<Pick<ReferencePreset, "group">>) {
  const occupied = new Set(presets.map((preset) => preset.group).filter(Boolean));
  return normalizedGroups(groups)
    .filter((group) => !LEGACY_REFERENCE_PRESET_GROUPS.includes(group as typeof LEGACY_REFERENCE_PRESET_GROUPS[number]) || occupied.has(group));
}

function rootDirectory(userDataRoot = app.getPath("userData")) {
  return path.join(userDataRoot, "reference-presets");
}

function libraryPath(userDataRoot = app.getPath("userData")) {
  return path.join(rootDirectory(userDataRoot), "library.json");
}

function presetMetadataPath(presetId: string, userDataRoot?: string) {
  const safeId = cleanText(presetId, 96).replace(/[^a-zA-Z0-9_-]/g, "_");
  return path.join(rootDirectory(userDataRoot), `${safeId}.preset.json`);
}

function cleanText(value: unknown, max = 120) {
  return String(value ?? "").trim().slice(0, max);
}

function cleanLocalizedMap(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const allowed = new Set(["zh-CN", "zh-TW", "ja-JP", "ko-KR", "en-US"]);
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([key]) => allowed.has(key))
    .map(([key, item]) => [key, cleanText(item, 160)] as const)
    .filter(([, item]) => Boolean(item));
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function numberIn(value: unknown, fallback: number, min = 0, max = 1) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function cleanExtension(value: unknown) {
  const raw = String(value ?? "").toLowerCase();
  const extension = raw.startsWith(".") ? raw : `.${raw}`;
  return SUPPORTED_EXTENSIONS.has(extension) ? extension : ".png";
}

function publicPreset(preset: Omit<ReferencePreset, "fileUrl">): ReferencePreset {
  return { ...preset, fileUrl: toLocalMediaUrl(preset.filePath) };
}

function serializablePreset(preset: ReferencePreset | Omit<ReferencePreset, "fileUrl">) {
  const { fileUrl: _fileUrl, ...stored } = preset as ReferencePreset;
  return stored;
}

function normalizePreset(raw: Record<string, unknown>, filePath: string) {
  const kind = raw.kind === "precise" ? "precise" : "vibe";
  const preciseType = preciseReferenceType(raw.preciseType);
  const name = cleanText(raw.name);
  if (!name) return null;
  return publicPreset({
    id: cleanText(raw.id, 96) || randomUUID(),
    name,
    group: cleanText(raw.group),
    kind,
    filePath,
    createdAt: cleanText(raw.createdAt, 64) || new Date().toISOString(),
    infoExtracted: numberIn(raw.infoExtracted, 1),
    strength: numberIn(raw.strength, 1, 0, kind === "precise" ? 5 : 1),
    preciseType,
    fidelity: numberIn(raw.fidelity, 1),
    informationExtracted: numberIn(raw.informationExtracted, 1),
    width: Math.max(0, Math.floor(Number(raw.width) || 0)),
    height: Math.max(0, Math.floor(Number(raw.height) || 0)),
    sourceId: cleanText(raw.sourceId, 180) || undefined,
    sourceNames: cleanLocalizedMap(raw.sourceNames),
    sourceGameNames: cleanLocalizedMap(raw.sourceGameNames),
    sourceGameId: cleanText(raw.sourceGameId, 120) || undefined,
    sourceCategory: cleanText(raw.sourceCategory, 80) || undefined,
  } satisfies Omit<ReferencePreset, "fileUrl">);
}

async function fileExists(filePath: string) {
  try {
    return (await fs.stat(filePath)).isFile();
  } catch {
    return false;
  }
}

const SIDECAR_WRITE_CONCURRENCY = 8;

async function writeLibrary(
  library: ReferencePresetLibrary,
  userDataRoot?: string,
  dirtyPresetIds?: Iterable<string>,
) {
  const root = rootDirectory(userDataRoot);
  await fs.mkdir(root, { recursive: true });
  const payload = JSON.stringify({
    version: LIBRARY_VERSION,
    groups: normalizedGroups(library.groups.map((group) => cleanText(group)).filter(Boolean)),
    presets: library.presets.map(serializablePreset),
  });
  const target = libraryPath(userDataRoot);
  const temp = `${target}.tmp`;
  await fs.writeFile(temp, payload, "utf8");
  try {
    await fs.copyFile(target, `${target}.bak`);
  } catch {
    // The first write has no previous library to back up.
  }
  await fs.rename(temp, target);
  const dirtySet = dirtyPresetIds === undefined ? null : new Set(dirtyPresetIds);
  const sidecars = dirtySet
    ? library.presets.filter((preset) => dirtySet.has(preset.id))
    : library.presets;
  if (!sidecars.length) return;
  let cursor = 0;
  const worker = async () => {
    while (cursor < sidecars.length) {
      const preset = sidecars[cursor++];
      await fs.writeFile(
        presetMetadataPath(preset.id, userDataRoot),
        JSON.stringify(serializablePreset(preset)),
        "utf8",
      ).catch(() => undefined);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(SIDECAR_WRITE_CONCURRENCY, sidecars.length) }, () => worker()),
  );
}

async function recoverDetachedPresets(
  presets: ReferencePreset[],
  userDataRoot?: string,
) {
  const root = rootDirectory(userDataRoot);
  await fs.mkdir(root, { recursive: true });
  const recovered = new Map(presets.map((preset) => [preset.id, preset]));
  const entries = await fs.readdir(root, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".preset.json")) continue;
    try {
      const raw = JSON.parse(await fs.readFile(path.join(root, entry.name), "utf8")) as Record<string, unknown>;
      const id = cleanText(raw.id, 96);
      const storedPath = cleanText(raw.filePath, 4096);
      if (
        !id ||
        !storedPath ||
        path.dirname(path.resolve(storedPath)) !== path.resolve(root) ||
        !(await fileExists(storedPath))
      ) continue;
      const normalized = normalizePreset(raw, storedPath);
      if (normalized && !recovered.has(normalized.id)) recovered.set(normalized.id, normalized);
    } catch {
      // A damaged sidecar must not hide other valid presets.
    }
  }

  let recoveredIndex = 1;
  for (const entry of entries) {
    if (!entry.isFile() || !SUPPORTED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    const id = path.parse(entry.name).name;
    if (recovered.has(id)) continue;
    const filePath = path.join(root, entry.name);
    const normalized = normalizePreset(
      {
        id,
        name: `已恢复预设 ${recoveredIndex++}`,
        group: "",
        kind: "precise",
        preciseType: "character",
        strength: 1,
        fidelity: 1,
        informationExtracted: 1,
        createdAt: (await fs.stat(filePath)).mtime.toISOString(),
      },
      filePath,
    );
    if (normalized) recovered.set(id, normalized);
  }
  return [...recovered.values()].slice(0, MAX_PRESETS);
}

async function listReferencePresetsUnlocked(
  userDataRoot?: string,
): Promise<ReferencePresetLibrary> {
  const target = libraryPath(userDataRoot);
  try {
    const parsed = JSON.parse(await fs.readFile(target, "utf8")) as {
      version?: number;
      groups?: unknown[];
      presets?: Record<string, unknown>[];
    };
    const presets: ReferencePreset[] = [];
    for (const raw of Array.isArray(parsed.presets) ? parsed.presets : []) {
      if (!raw || typeof raw !== "object") continue;
      const storedPath = cleanText(raw.filePath, 4096);
      if (!storedPath || !(await fileExists(storedPath))) continue;
      const normalized = normalizePreset(raw, storedPath);
      if (normalized) presets.push(normalized);
      if (presets.length >= MAX_PRESETS) break;
    }
    const recoveredPresets = await recoverDetachedPresets(presets, userDataRoot);
    const library = {
      groups: Number(parsed.version ?? 1) < LIBRARY_VERSION
        ? migrateLegacyGroups((parsed.groups ?? []).map((value) => cleanText(value)).filter(Boolean), recoveredPresets)
        : normalizedGroups((parsed.groups ?? []).map((value) => cleanText(value)).filter(Boolean)),
      presets: recoveredPresets,
    };
    if ((parsed.presets?.length ?? 0) !== recoveredPresets.length || Number(parsed.version ?? 1) < LIBRARY_VERSION) {
      await writeLibrary(library, userDataRoot);
    }
    return library;
  } catch {
    const presets = await recoverDetachedPresets([], userDataRoot);
    const library = {
      groups: normalizedGroups(presets.map((preset) => preset.group).filter(Boolean)),
      presets,
    };
    if (presets.length) await writeLibrary(library, userDataRoot);
    return library;
  }
}

async function saveReferencePresetUnlocked(
  request: ReferencePresetSaveRequest,
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  const name = cleanText(request.name);
  if (!name) return { ok: false, message: "请输入预设名称。" };
  const base64 = String(request.base64 ?? "").replace(/^data:[^,]+,/, "");
  let bytes: Buffer;
  try {
    bytes = Buffer.from(base64, "base64");
  } catch {
    return { ok: false, message: "参考图片数据无效。" };
  }
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) {
    return { ok: false, message: "参考图片为空或超过 50 MB。" };
  }
  const library = await listReferencePresetsUnlocked(userDataRoot);
  if (library.presets.length >= MAX_PRESETS) {
    return { ok: false, message: "预设数量已达到上限。" };
  }
  const id = randomUUID();
  const root = rootDirectory(userDataRoot);
  await fs.mkdir(root, { recursive: true });
  const filePath = path.join(root, `${id}${cleanExtension(request.extension)}`);
  await fs.writeFile(filePath, bytes, { flag: "wx" });
  const preset = normalizePreset(
    {
      ...request,
      id,
      name,
      group: cleanText(request.group),
      createdAt: new Date().toISOString(),
    },
    filePath,
  );
  if (!preset) {
    await fs.rm(filePath, { force: true });
    return { ok: false, message: "预设参数无效。" };
  }
  const groups = preset.group
    ? [...new Set([...library.groups, preset.group])]
    : library.groups;
  const next = { groups, presets: [...library.presets, preset] };
  try {
    await writeLibrary(next, userDataRoot, [preset.id]);
  } catch {
    await fs.rm(filePath, { force: true });
    return { ok: false, message: "预设保存失败，未创建分组。" };
  }
  return { ok: true, preset, library: next };
}

export async function readReferencePreset(
  presetId: string,
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresets(userDataRoot);
  const preset = library.presets.find((item) => item.id === presetId);
  if (!preset) return { ok: false, message: "找不到该参考图预设。" };
  try {
    return {
      ok: true,
      preset,
      base64: (await fs.readFile(preset.filePath)).toString("base64"),
    };
  } catch {
    return { ok: false, message: "预设图片不存在，请重新导入。" };
  }
}

async function deleteReferencePresetUnlocked(
  presetId: string,
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresetsUnlocked(userDataRoot);
  const preset = library.presets.find((item) => item.id === presetId);
  if (!preset) return { ok: true, library };
  const root = path.resolve(rootDirectory(userDataRoot));
  const candidate = path.resolve(preset.filePath);
  if (path.dirname(candidate) === root) await fs.rm(candidate, { force: true });
  await fs.rm(presetMetadataPath(preset.id, userDataRoot), { force: true });
  const next = {
    groups: library.groups,
    presets: library.presets.filter((item) => item.id !== presetId),
  };
  await writeLibrary(next, userDataRoot, []);
  return { ok: true, library: next };
}

async function createReferencePresetGroupUnlocked(
  value: string,
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  const name = cleanText(value);
  if (!name) return { ok: false, message: "请输入分组名称。" };
  const library = await listReferencePresetsUnlocked(userDataRoot);
  const next = { ...library, groups: [...new Set([...library.groups, name])] };
  await writeLibrary(next, userDataRoot, []);
  return { ok: true, library: next };
}

async function deleteReferencePresetGroupUnlocked(
  value: string,
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  const name = cleanText(value);
  if (!name) return { ok: false, message: "请选择要删除的分组。" };
  const library = await listReferencePresetsUnlocked(userDataRoot);
  if (!library.groups.includes(name)) return { ok: true, library };
  const affectedIds = library.presets
    .filter((preset) => preset.group === name)
    .map((preset) => preset.id);
  const next = {
    groups: library.groups.filter((group) => group !== name),
    presets: library.presets.map((preset) =>
      preset.group === name ? { ...preset, group: "" } : preset,
    ),
  };
  await writeLibrary(next, userDataRoot, affectedIds);
  return { ok: true, library: next };
}

async function moveReferencePresetToGroupUnlocked(
  presetId: string,
  value: string,
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresetsUnlocked(userDataRoot);
  const preset = library.presets.find((item) => item.id === presetId);
  if (!preset) return { ok: false, message: "找不到该参考图预设。" };
  const group = cleanText(value);
  const next = {
    groups: group
      ? [...new Set([...library.groups, group])]
      : library.groups,
    presets: library.presets.map((item) =>
      item.id === presetId ? { ...item, group } : item,
    ),
  };
  await writeLibrary(next, userDataRoot, [presetId]);
  return {
    ok: true,
    preset: next.presets.find((item) => item.id === presetId),
    library: next,
  };
}

function selectedExportPresets(
  library: ReferencePresetLibrary,
  request: ReferencePresetExportRequest,
) {
  return request.presetId
    ? library.presets.filter((item) => item.id === request.presetId)
    : request.group !== undefined
      ? library.presets.filter((item) => item.group === request.group)
      : library.presets;
}

export async function exportReferencePresetsFile(
  request: ReferencePresetExportRequest,
  filePath: string,
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresets(userDataRoot);
  const presets = selectedExportPresets(library, request);
  if (!presets.length) return { ok: false, message: "没有可导出的预设。" };
  return writeReferencePresetArchive(library, presets, filePath);
}

async function writeReferencePresetArchive(
  library: ReferencePresetLibrary,
  presets: ReferencePreset[],
  filePath: string,
): Promise<ReferencePresetOperationResult> {
  const zip = new JSZip();
  const manifestPresets: Record<string, unknown>[] = [];
  for (let index = 0; index < presets.length; index++) {
    const preset = presets[index];
    const extension = cleanExtension(path.extname(preset.filePath));
    const asset = `images/${index + 1}${extension}`;
    const bytes = await fs.readFile(preset.filePath);
    zip.file(asset, bytes);
    manifestPresets.push({
      ...serializablePreset(preset),
      filePath: "",
      asset,
    });
  }
  zip.file(
    "manifest.json",
    JSON.stringify({
      format: FORMAT,
      version: ARCHIVE_VERSION,
      groups: library.groups,
      presets: manifestPresets,
    }),
  );
  await fs.writeFile(
    filePath,
    await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
  );
  return { ok: true, path: filePath, count: presets.length };
}


export async function exportReferencePresets(
  request: ReferencePresetExportRequest = {},
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  const library = await listReferencePresets(userDataRoot);
  const presets = selectedExportPresets(library, request);
  if (!presets.length) return { ok: false, message: "没有可导出的预设。" };
  const result = await dialog.showSaveDialog({
    title: "导出参考图预设",
    defaultPath: `${request.presetId ? presets[0].name : request.group || "reference-presets"}.nairp`,
    filters: [{ name: "Langbai 参考图预设", extensions: ["nairp"] }],
  });
  if (result.canceled || !result.filePath) return { ok: false, message: "已取消导出。" };
  return writeReferencePresetArchive(library, presets, result.filePath);
}

export async function importReferencePresets(
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  const result = await dialog.showOpenDialog({
    title: "导入参考图预设",
    properties: ["openFile"],
    filters: [{ name: "Langbai 参考图预设", extensions: ["nairp", "zip"] }],
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, message: "已取消导入。" };
  return importReferencePresetsFile(result.filePaths[0], userDataRoot);
}

async function importReferencePresetsFileUnlocked(
  filePath: string,
  userDataRoot?: string,
): Promise<ReferencePresetOperationResult> {
  try {
    const zip = await JSZip.loadAsync(await fs.readFile(filePath));
    const manifestEntry = zip.file("manifest.json");
    if (!manifestEntry) throw new Error("Missing manifest");
    const manifest = JSON.parse(await manifestEntry.async("string")) as {
      format?: string;
      version?: number;
      groups?: unknown[];
      presets?: Record<string, unknown>[];
    };
    if (manifest.format !== FORMAT || Number(manifest.version) !== ARCHIVE_VERSION) {
      throw new Error("Unsupported format");
    }
    const library = await listReferencePresetsUnlocked(userDataRoot);
    const imported: ReferencePreset[] = [];
    for (const raw of (manifest.presets ?? []).slice(0, MAX_PRESETS - library.presets.length)) {
      const asset = cleanText(raw.asset, 512).replace(/\\/g, "/");
      if (!/^images\/[a-zA-Z0-9._-]+$/.test(asset) || asset.includes("..")) continue;
      const entry = zip.file(asset);
      if (!entry) continue;
      const bytes = await entry.async("nodebuffer");
      if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) continue;
      const id = randomUUID();
      const root = rootDirectory(userDataRoot);
      await fs.mkdir(root, { recursive: true });
      const filePath = path.join(root, `${id}${cleanExtension(path.extname(asset))}`);
      await fs.writeFile(filePath, bytes, { flag: "wx" });
      const preset = normalizePreset({ ...raw, id }, filePath);
      if (preset) imported.push(preset);
      else await fs.rm(filePath, { force: true });
    }
    const groups = [...new Set([
      ...library.groups,
      ...(manifest.groups ?? []).map((value) => cleanText(value)).filter(Boolean),
      ...imported.map((preset) => preset.group).filter(Boolean),
    ])];
    const next = { groups, presets: [...library.presets, ...imported] };
    await writeLibrary(next, userDataRoot, imported.map((preset) => preset.id));
    return { ok: true, count: imported.length, library: next };
  } catch {
    return { ok: false, message: "预设文件无效或已损坏，导入失败。" };
  }
}

// UI and MCP share the same library index. Serialize read/modify/write including recovery reads.
let pending:Promise<unknown>=Promise.resolve();
function serialized<A extends unknown[],R>(fn:(...args:A)=>Promise<R>){return (...args:A):Promise<R>=>{const result=pending.then(()=>fn(...args));pending=result.catch(()=>undefined);return result;};}
export const listReferencePresets=serialized(listReferencePresetsUnlocked);
export const saveReferencePreset=serialized(saveReferencePresetUnlocked);
export const deleteReferencePreset=serialized(deleteReferencePresetUnlocked);
export const createReferencePresetGroup=serialized(createReferencePresetGroupUnlocked);
export const deleteReferencePresetGroup=serialized(deleteReferencePresetGroupUnlocked);
export const moveReferencePresetToGroup=serialized(moveReferencePresetToGroupUnlocked);
export const importReferencePresetsFile=serialized(importReferencePresetsFileUnlocked);

export const organizeReferencePresets=serialized(async(items:{id:string;name?:string;group?:string}[],revision?:string,userDataRoot?:string)=>{
  if(!items.length||items.length>64||new Set(items.map(i=>i.id)).size!==items.length)throw Error('无效或重复的选择。');
  const lib=await listReferencePresetsUnlocked(userDataRoot);
  const plan=items.map(i=>{const p=lib.presets.find(r=>r.id===i.id);if(!p||i.name===undefined&&i.group===undefined)throw Error('未知预设或空修改。');
    if(i.name!==undefined&&(!i.name.trim()||i.name.length>120)||i.group!==undefined&&i.group.length>120)throw Error('无效名称。');
    return {id:p.id,fromName:p.name,fromGroup:p.group,name:i.name?.trim()??p.name,group:i.group?.trim()??p.group};});
  const token=createHash('sha256').update(JSON.stringify(plan)).digest('hex');if(revision===undefined)return {preview:true,revision:token,items:plan,applied:false};if(revision!==token)throw Error('预览已变化。');
  const changes=new Map(plan.map(p=>[p.id,p]));await writeLibrary({groups:[...new Set([...lib.groups,...plan.map(p=>p.group).filter(Boolean)])],presets:lib.presets.map(p=>{const c=changes.get(p.id);return c?{...p,group:c.group,name:c.name}:p;})},userDataRoot,changes.keys());
  return {applied:true,items:plan};
});

export const deleteReferenceSelection=serialized(async(ids:string[],revision?:string,userDataRoot?:string)=>{
  if(!ids.length||ids.length>12||new Set(ids).size!==ids.length)throw Error('无效的参考图选择。');
  const lib=await listReferencePresetsUnlocked(userDataRoot),selected=ids.map(id=>{
    const r=lib.presets.find(i=>i.id===id);if(!r)throw Error('参考图已不存在。');
    if(!/^[a-zA-Z0-9_-]+$/.test(id)||path.dirname(path.resolve(r.filePath))!==path.resolve(rootDirectory(userDataRoot))||path.parse(r.filePath).name!==id)throw Error('只允许删除应用管理的参考图。');
    return r;});
  const token=createHash('sha256').update(JSON.stringify(selected)).digest('hex'),items=selected.map(({id,name})=>({id,name}));
  if(revision===undefined)return {items,revision:token,preview:true};if(revision!==token)throw Error('确认期间参考图已变化，未删除。');
  const results=[];for(const id of ids){try{const r=await deleteReferencePresetUnlocked(id,userDataRoot);results.push({id,ok:r.ok});}catch(e){results.push({id,ok:false,message:String(e)});}}
  return {revision:token,items,applied:results.every(r=>r.ok),results};
});
