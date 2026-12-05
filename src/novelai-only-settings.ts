import {NAI_RELAY_MODEL_IDS} from './nai-accounts';
import type {AppSettings} from './types';
/** Native default; independent NovelAI envelope opt-in never copies credentials. */
export function normalizeNovelAiSettings(settings:AppSettings):AppSettings {
  // Old settings and configuration backups may still contain the retired switch.
  if ('allowCustomEndpointFallback' in settings) {
    const {allowCustomEndpointFallback: _discard, ...rest} = settings;
    settings = rest;
  }
  return settings.imageProvider==='novelai'||settings.imageProvider==='openai-images'&&NAI_RELAY_MODEL_IDS.includes(settings.compatibleImage?.model as any)?settings:{...settings,imageProvider:'novelai'};
}
export const NOVELAI_ONLY_MESSAGE='生图统一使用 NovelAI API 配置；请使用与当前账户接口绑定的 Token，不会转发到其他来源。';
