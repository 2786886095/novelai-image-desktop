import fs from 'node:fs';
import path from 'node:path';
import type { AgentAttachment } from '../../src/agent/types';

/** Imported workspace metadata is not authority to open arbitrary image paths. */
export function isOwnedChatImage(image: AgentAttachment, directory: string, conversationId: string) {
  if (image.kind !== 'image' || image.unavailable || !conversationId || conversationId === '.' ||
      conversationId === '..' || path.basename(conversationId) !== conversationId) return false;
  try {
    const root = path.resolve(directory), chat = path.join(root,conversationId);
    const file = path.resolve(image.filePath), stat = fs.lstatSync(file);
    return path.dirname(file) === chat && stat.isFile() && stat.size === image.size &&
      !fs.lstatSync(root).isSymbolicLink() && !fs.lstatSync(chat).isSymbolicLink() &&
      path.dirname(fs.realpathSync(file)) === fs.realpathSync(chat);
  } catch { return false; }
}
