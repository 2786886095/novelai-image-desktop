import releaseNotesMarkdown from "../docs/RELEASE_NOTES.md?raw";
import { normalizeAppLanguage } from "./i18n";
import { APP_VERSION } from "./types";

export const LAST_SEEN_RELEASE_VERSION_KEY = "langbai.lastSeenReleaseVersion";

export interface ReleaseNoteItem {
  title: string;
  detail: string;
}

export interface ParsedReleaseNotes {
  version: string;
  headline: string;
  items: ReleaseNoteItem[];
}

export interface InlineCodeSegment {
  code: boolean;
  text: string;
}

export function normalizeReleaseVersion(value: unknown): string {
  if (typeof value !== "string") return "";
  const cleaned = value.trim().replace(/^[vV]/, "");
  if (!cleaned || cleaned.length > 40 || /[\r\n\0]/.test(cleaned)) return "";
  return cleaned;
}

function stripMarkdownLinks(text: string): string {
  return text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1");
}

function stripStrongMarkers(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, "$1");
}

export function splitInlineCode(text: string): InlineCodeSegment[] {
  const segments: InlineCodeSegment[] = [];
  const regex = /`([^`]+)`/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ code: false, text: text.slice(lastIndex, match.index) });
    }
    segments.push({ code: true, text: match[1] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    segments.push({ code: false, text: text.slice(lastIndex) });
  }
  return segments.length ? segments : [{ code: false, text }];
}

function isDownloadFooterLine(line: string): boolean {
  return /^\[.+\]\(https?:\/\/.+\)\s*·/.test(line)
    || /releases\/latest/.test(line)
    || /github\.com\/[^/]+\/[^/]+\/tree\/main/.test(line);
}

export function parseLatestReleaseNotes(markdown: string, version: string): ParsedReleaseNotes {
  const normalizedVersion = normalizeReleaseVersion(version);
  const lines = String(markdown ?? "").split(/\r?\n/);

  let headline = "";
  const bullets: string[] = [];
  const fallbackParagraphs: string[] = [];
  let inSection = false;
  let currentBullet = "";

  const flushBullet = () => {
    const trimmed = currentBullet.trim();
    if (trimmed) bullets.push(trimmed);
    currentBullet = "";
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^##\s+/.test(line)) {
      if (inSection) break;
      inSection = true;
      headline = line
        .replace(/^##\s+/, "")
        .replace(/^Latest\s*[—–\-:]\s*/i, "")
        .replace(/^Latest$/i, "")
        .trim();
      continue;
    }
    if (!inSection) continue;
    if (!line) {
      flushBullet();
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      flushBullet();
      currentBullet = line.replace(/^[-*]\s+/, "");
      continue;
    }
    if (currentBullet) {
      currentBullet += ` ${line}`;
      continue;
    }
    if (!isDownloadFooterLine(line)) {
      fallbackParagraphs.push(stripStrongMarkers(stripMarkdownLinks(line)));
    }
  }
  flushBullet();

  const items: ReleaseNoteItem[] = bullets.map((raw) => {
    const cleaned = stripMarkdownLinks(raw).trim();
    const titled = /^\*\*(.+?)\*\*\s*[：:]\s*(.+)$/.exec(cleaned);
    if (titled) {
      return {
        title: stripStrongMarkers(titled[1]).trim(),
        detail: stripStrongMarkers(titled[2]).trim(),
      };
    }
    const boldOnly = /^\*\*(.+?)\*\*$/.exec(cleaned);
    if (boldOnly) {
      return { title: boldOnly[1].trim(), detail: "" };
    }
    return { title: "", detail: stripStrongMarkers(cleaned) };
  }).filter((item) => item.title || item.detail);

  if (items.length === 0 && fallbackParagraphs.length > 0) {
    for (const paragraph of fallbackParagraphs) {
      items.push({ title: "", detail: paragraph });
    }
  }

  return {
    version: normalizedVersion,
    headline: stripStrongMarkers(stripMarkdownLinks(headline)),
    items,
  };
}

let cachedCurrentReleaseNotes: ParsedReleaseNotes | null = null;

export function getCurrentReleaseNotes(): ParsedReleaseNotes {
  if (!cachedCurrentReleaseNotes) {
    cachedCurrentReleaseNotes = parseLatestReleaseNotes(releaseNotesMarkdown, APP_VERSION);
  }
  return cachedCurrentReleaseNotes;
}

export function loadLastSeenReleaseVersion(settingsValue?: unknown): string {
  const fromSettings = normalizeReleaseVersion(settingsValue);
  if (fromSettings) return fromSettings;
  try {
    return normalizeReleaseVersion(globalThis.localStorage?.getItem(LAST_SEEN_RELEASE_VERSION_KEY));
  } catch {
    return "";
  }
}

export function saveLastSeenReleaseVersion(version: unknown): string {
  const normalized = normalizeReleaseVersion(version);
  if (!normalized) return "";
  try {
    globalThis.localStorage?.setItem(LAST_SEEN_RELEASE_VERSION_KEY, normalized);
  } catch {
    // Keep session acknowledgment working even if localStorage is unavailable.
  }
  return normalized;
}

export function shouldShowReleaseNotes(options: {
  currentVersion: string;
  lastSeenVersion?: unknown;
  hasOnboarded: boolean;
  showOnboarding: boolean;
  uiCapture?: boolean;
  notes?: ParsedReleaseNotes;
}): boolean {
  if (options.uiCapture) return false;
  if (!options.hasOnboarded || options.showOnboarding) return false;
  const current = normalizeReleaseVersion(options.currentVersion);
  if (!current) return false;
  const seen = normalizeReleaseVersion(options.lastSeenVersion);
  if (seen === current) return false;
  const notes = options.notes;
  if (notes && !notes.headline && notes.items.length === 0) return false;
  return true;
}

const LABELS = {
  "zh-CN": {
    title: "本次更新内容",
    subtitle: "已更新至 v{version}",
    ack: "知道了",
    viewButton: "查看本次更新内容",
    reopenHint: "之后可在「设置 → 关于」随时重新查看",
    close: "关闭",
    empty: "包含稳定性优化与细节改进。",
  },
  "zh-TW": {
    title: "本次更新內容",
    subtitle: "已更新至 v{version}",
    ack: "知道了",
    viewButton: "查看本次更新內容",
    reopenHint: "之後可在「設定 → 關於」隨時重新查看",
    close: "關閉",
    empty: "包含穩定性最佳化與細節改進。",
  },
  "en-US": {
    title: "What's New",
    subtitle: "Updated to v{version}",
    ack: "Got it",
    viewButton: "What's new",
    reopenHint: "You can reopen this anytime in Settings → About",
    close: "Close",
    empty: "Includes stability improvements and refinements.",
  },
  "ja-JP": {
    title: "今回のアップデート内容",
    subtitle: "v{version} に更新されました",
    ack: "わかりました",
    viewButton: "更新内容を見る",
    reopenHint: "「設定 → このアプリについて」からいつでも確認できます",
    close: "閉じる",
    empty: "安定性の向上と細部の改善が含まれています。",
  },
  "ko-KR": {
    title: "이번 업데이트 내용",
    subtitle: "v{version}으로 업데이트되었습니다",
    ack: "알겠습니다",
    viewButton: "업데이트 내용 보기",
    reopenHint: "나중에 설정 → 정보에서 언제든 다시 볼 수 있습니다",
    close: "닫기",
    empty: "안정성 개선 및 세부 수정이 포함되어 있습니다.",
  },
};

export function releaseNotesLabels(language: unknown) {
  return LABELS[normalizeAppLanguage(language)];
}
