export type PromptCodexBook = {
  id: string;
  title: string;
  sourceUrl: string;
  adult: boolean;
};

export type PromptCodexEntry = {
  id: string;
  bookId: string;
  section: string;
  category: string;
  title: string;
  prompt: string;
  adult: boolean;
  sourceUrl: string;
};

export type PromptCodexIntroduction = {
  title: string;
  content: string;
};

export type PromptCodexSnapshot = {
  schemaVersion: 1;
  generatedAt: string;
  sourceSite: string;
  permissionNote: string;
  books: PromptCodexBook[];
  entries: PromptCodexEntry[];
  introduction?: PromptCodexIntroduction[];
};

export const PROMPT_CODEX_BOOKS: PromptCodexBook[] = [
  {
    id: "regular",
    title: "所长常规NovalAI个人法典",
    sourceUrl:
      "https://nai4.top/%E6%B3%95%E5%85%B8/%E6%89%80%E9%95%BF%E5%B8%B8%E8%A7%84novalai%E4%B8%AA%E4%BA%BA%E6%B3%95%E5%85%B8/",
    adult: false,
  },
  {
    id: "adult-upper",
    title: "所长色色NovalAI个人法典(上)",
    sourceUrl:
      "https://nai4.top/%E6%B3%95%E5%85%B8/%E6%89%80%E9%95%BF%E8%89%B2%E8%89%B2novalai%E4%B8%AA%E4%BA%BA%E6%B3%95%E5%85%B8%E4%B8%8A/",
    adult: true,
  },
  {
    id: "adult-lower",
    title: "所长色色NovalAI个人法典(下)",
    sourceUrl:
      "https://nai4.top/%E6%B3%95%E5%85%B8/%E6%89%80%E9%95%BF%E8%89%B2%E8%89%B2novalai%E4%B8%AA%E4%BA%BA%E6%B3%95%E5%85%B8%E4%B8%8B/",
    adult: true,
  },
];

function decodeCodePointEntity(entity: string, code: string, radix: 10 | 16) {
  const value = Number.parseInt(code, radix);
  return Number.isInteger(value) && value >= 0 && value <= 0x10ffff
    ? String.fromCodePoint(value)
    : entity;
}

function decodeHtml(value: string) {
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (entity: string, code: string) =>
      decodeCodePointEntity(entity, code, 10),
    )
    .replace(/&#x([\da-f]+);/gi, (entity: string, code: string) =>
      decodeCodePointEntity(entity, code, 16),
    )
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function categoryFor(section: string, title: string, adult: boolean) {
  const value = `${section} ${title}`.toLowerCase();
  if (/画师|artist|绘师|作者|编纂者/.test(value)) return "artist";
  if (/服装|服饰|衣|袜|鞋|内衣|装扮|饰品/.test(value)) return "clothing";
  if (/光|影|色|氛围|滤镜|lighting|color/.test(value)) return "lighting";
  if (/背景|场景|地点|环境|室内|室外/.test(value)) return "scene";
  if (/构图|镜头|视角|姿势|动作|手势|pose|angle/.test(value))
    return "composition";
  if (/表情|脸|眼|嘴|头发|角色|人物|种族/.test(value)) return "character";
  if (/风格|画风|媒介|笔触|质感|style/.test(value)) return "style";
  return adult ? "adult-other" : "other";
}

/**
 * The source pages repeat the same preface before each actual codex. These
 * paragraphs explain the author, model era and usage; they are documentation,
 * not prompts. Keep them out of search/copy results and render one shared
 * introduction instead.
 */
export function isPromptCodexIntroductionEntry(
  entry: Pick<PromptCodexEntry, "section" | "title" | "prompt">,
) {
  if (entry.section === "前言") return true;
  if (entry.section !== "编纂者常用画师组") return false;
  const value = entry.title.trim();
  return (
    /^ps[:：]/i.test(value) ||
    /^NAI(?:3|4(?:\.5)?)时期[:：]?$/i.test(value)
  );
}

export function extractPromptCodexIntroduction(
  entries: PromptCodexEntry[],
): PromptCodexIntroduction[] {
  const seen = new Set<string>();
  return entries
    .filter(
      (entry) =>
        entry.bookId === "regular" && isPromptCodexIntroductionEntry(entry),
    )
    .filter((entry) => {
      const key = `${entry.title}\n${entry.prompt}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((entry) => ({ title: entry.title, content: entry.prompt }));
}

function isArtistTestIntroStub(item: PromptCodexIntroduction) {
  const title = item.title.trim();
  const content = item.content.trim();
  if (content && content !== title) return false;
  return /^ps[:：]/i.test(title) || /^NAI(?:3|4(?:\.5)?)时期[:：]?$/i.test(title);
}

/**
 * Normalizes bundled/cached introduction cards so truncated headings are
 * restored and the NAI4.5/NAI3 test artist-group headings are paired with
 * their actual artist strings instead of rendering empty colon-only stubs.
 */
export function formatPromptCodexIntroduction(
  introduction: PromptCodexIntroduction[],
  entries: PromptCodexEntry[],
): PromptCodexIntroduction[] {
  const result: PromptCodexIntroduction[] = [];
  const artistStubs: PromptCodexIntroduction[] = [];
  for (const raw of introduction) {
    if (isArtistTestIntroStub(raw)) {
      artistStubs.push(raw);
      continue;
    }
    const title = raw.title.trim();
    const content = raw.content.trim();
    if (!title && !content) continue;
    const truncatedBracketTitle =
      /[（(][^）)]*$/.test(title) && content.startsWith(title) && content.length > title.length;
    if (truncatedBracketTitle || content === title) {
      result.push({ title: content || title, content: "" });
    } else {
      result.push({ title, content });
    }
  }
  if (artistStubs.length > 0) {
    const artistEntries = entries.filter(
      (entry) => entry.bookId === "regular" && entry.section === "编纂者常用画师组",
    );
    if (artistEntries.length > 0) {
      const splitIndex = artistEntries.findIndex(
        (entry, index) => index > 0 && entry.title.trim() === "1",
      );
      const nai45 = splitIndex > 0 ? artistEntries.slice(0, splitIndex) : artistEntries;
      const nai3 = splitIndex > 0 ? artistEntries.slice(splitIndex) : [];
      const lines: string[] = [];
      if (nai45.length > 0) {
        lines.push("NAI4.5时期：", ...nai45.map((entry) => entry.prompt.trim()));
      }
      if (nai3.length > 0) {
        if (lines.length > 0) lines.push("");
        lines.push("NAI3时期：", ...nai3.map((entry) => entry.prompt.trim()));
      }
      const heading =
        artistStubs.find((item) => /^ps[:：]/i.test(item.title.trim()))?.title.trim() ??
        artistStubs[0].title.trim();
      result.push({ title: heading, content: lines.join("\n") });
    } else {
      for (const stub of artistStubs) {
        result.push({ title: stub.title.trim(), content: "" });
      }
    }
  }
  return result;
}

export function dedupePromptCodexEntries(entries: PromptCodexEntry[]) {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const key = `${entry.section}\n${entry.title}\n${entry.prompt}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function parsePromptCodexHtml(
  html: string,
  book: PromptCodexBook,
): PromptCodexEntry[] {
  const start = html.indexOf('<div class="sl-markdown-content">');
  if (start < 0) throw new Error(`Missing article body: ${book.title}`);
  const body = html.slice(start);
  const tokens = [
    ...body.matchAll(/<(h1|h2|h3|p)\b[^>]*>([\s\S]*?)<\/\1>/gi),
  ];
  const entries: PromptCodexEntry[] = [];
  let section = "前言";
  let pendingTitle = "";
  let pendingParts: string[] = [];
  const flush = () => {
    const prompt = pendingParts.join("\n").trim();
    if (!prompt) return;
    const title =
      pendingTitle ||
      prompt.split(/\n|[，。；]/, 1)[0].slice(0, 48) ||
      `${section} ${entries.length + 1}`;
    entries.push({
      id: `${book.id}-${entries.length + 1}`,
      bookId: book.id,
      section,
      category: categoryFor(section, title, book.adult),
      title,
      prompt,
      adult: book.adult,
      sourceUrl: book.sourceUrl,
    });
    pendingTitle = "";
    pendingParts = [];
  };
  for (const token of tokens) {
    const tag = token[1].toLowerCase();
    const text = decodeHtml(token[2]);
    if (!text || tag === "h1") continue;
    if (tag === "p" && /^(note|tip|warning|caution)$/i.test(text)) continue;
    if (tag === "h2") {
      flush();
      section = text.replace(/^#+\s*/, "");
    } else if (tag === "h3") {
      flush();
      pendingTitle = text.replace(/^#+\s*/, "");
    } else if (pendingTitle) {
      pendingParts.push(text);
    } else {
      pendingTitle =
        text.match(/^(?:PS\d+[:：]?|\d+[.、）)]\s*)[^，。；\n]{0,42}/)?.[0] ??
        "";
      pendingParts.push(text);
      flush();
    }
  }
  flush();
  return entries;
}

export function buildPromptCodexSnapshot(
  pages: Array<{ book: PromptCodexBook; html: string }>,
): PromptCodexSnapshot {
  const entries = pages.flatMap(({ book, html }) =>
    parsePromptCodexHtml(html, book),
  );
  if (entries.length < 100) throw new Error("Prompt codex update is incomplete.");
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    sourceSite: "https://nai4.top",
    permissionNote: "原页面声明为无偿免费分享；应用保留原始来源链接。",
    books: pages.map(({ book }) => book),
    introduction: extractPromptCodexIntroduction(entries),
    entries: dedupePromptCodexEntries(
      entries.filter((entry) => !isPromptCodexIntroductionEntry(entry)),
    ),
  };
}
