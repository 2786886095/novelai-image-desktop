import type { ImageMetadataReport } from './png-meta';
import type { CharCaptionItem, ImportedParams, ModelMode } from './types';

export type MetadataApplyKey = keyof ImportedParams | 'characterCaptions' | 'referenceImages' | 'modelMode';
export type MetadataRestoreOptions = {
  preserveMissing?: boolean;
  restoreCharacters?: boolean;
  resetReferences?: boolean;
  modelMode?: ModelMode;
};
export function metadataApplyKeys(report: ImageMetadataReport): MetadataApplyKey[] {
  const keys = (Object.keys(report.imported) as (keyof ImportedParams)[]).filter(key => report.imported[key] !== undefined
    && !(key === 'seedMode' && report.imported.seed !== undefined)
    && !(key === 'qualityToggle' && report.imported.qualityPreset !== undefined));
  return report.kind === 'novelai' ? [...keys, 'characterCaptions', 'referenceImages', 'modelMode'] : keys;
}
export function selectedMetadata(report: ImageMetadataReport, selected: ReadonlySet<MetadataApplyKey>): {
  patch: ImportedParams; captions: CharCaptionItem[]; options: MetadataRestoreOptions;
} {
  const entries = Object.entries(report.imported).filter(([key]) => selected.has(key as MetadataApplyKey));
  const patch = Object.fromEntries(entries) as ImportedParams;
  // A wire-model suffix carries an effort hint, not part of the form's model ID.
  // Do not let normalizeGenerateParams infer Medium when only model was checked.
  if (patch.model) patch.model = patch.model.replace(/-medium(?=-inpainting$|$)/, '') as typeof patch.model;
  if (selected.has('seed') && report.imported.seedMode !== undefined) patch.seedMode = report.imported.seedMode;
  if (selected.has('qualityPreset') && report.imported.qualityToggle !== undefined) patch.qualityToggle = report.imported.qualityToggle;
  return {
    patch,
    captions: selected.has('characterCaptions') ? report.characterCaptions : [],
    options: {
      preserveMissing: true,
      restoreCharacters: selected.has('characterCaptions'),
      resetReferences: selected.has('referenceImages'),
      ...(selected.has('modelMode') ? { modelMode: /(?:^|,\s*)fur dataset(?:\s*,|$)/i.test(report.imported.positivePrompt ?? '') ? 'furry' : 'anime' } : {}),
    },
  };
}

const prefKey = 'metadata-apply-excluded-fields-v1';
function excludedFields(): Set<string> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(prefKey) ?? '[]');
    return new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : []);
  } catch { return new Set(); }
}
export function initialMetadataSelection(keys: MetadataApplyKey[]) {
  const excluded = excludedFields();
  return new Set(keys.filter(key => !excluded.has(key)));
}
export function rememberMetadataSelection(keys: MetadataApplyKey[], selected: ReadonlySet<MetadataApplyKey>) {
  const excluded = excludedFields();
  for (const key of keys) { if (selected.has(key)) excluded.delete(key); else excluded.add(key); }
  try { localStorage.setItem(prefKey, JSON.stringify([...excluded])); } catch { /* Storage unavailable; this apply still works. */ }
}
