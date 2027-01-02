import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  LAST_SEEN_RELEASE_VERSION_KEY,
  getCurrentReleaseNotes,
  loadLastSeenReleaseVersion,
  normalizeReleaseVersion,
  parseLatestReleaseNotes,
  releaseNotesLabels,
  saveLastSeenReleaseVersion,
  shouldShowReleaseNotes,
  splitInlineCode,
} from "./release-notes";
import { ReleaseNotesModal } from "./components/ReleaseNotesModal";
import { APP_VERSION } from "./types";

vi.mock("./components/ui", async (original) => {
  const actual = await original<typeof import("./components/ui")>();
  return {
    ...actual,
    AppPortal: ({ children }: { children: React.ReactNode }) => children,
  };
});

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => { map.clear(); },
  };
}

describe("release notes parsing & update changelog popup", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", createMemoryStorage());
  });

  it("parses the bundled docs/RELEASE_NOTES.md without raw markdown markers or footer links", () => {
    const notes = getCurrentReleaseNotes();
    expect(notes.version).toBe(APP_VERSION);
    expect(notes.headline.length).toBeGreaterThan(0);
    expect(notes.headline).not.toMatch(/^Latest/i);
    expect(notes.items.length).toBeGreaterThan(0);
    for (const item of notes.items) {
      expect(item.title).not.toContain("**");
      expect(item.detail).not.toContain("**");
      expect(item.detail).not.toContain("releases/latest");
    }
  });

  it("parses titled bullets, plain bullets, and inline code spans cleanly", () => {
    const sample = [
      "# 发行说明",
      "",
      "## Latest — 工作台 5 项体验改善",
      "",
      "- **增强 CFG 默认 6**：独立设置 `enhanceCfg`，普通生图保持不变。",
      "- 支持单双列角色卡片布局，查看[说明](https://example.com/guide)。",
      "",
      "[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [GitHub 五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)",
    ].join("\n");
    const parsed = parseLatestReleaseNotes(sample, "v3.5.3");
    expect(parsed.version).toBe("3.5.3");
    expect(parsed.headline).toBe("工作台 5 项体验改善");
    expect(parsed.items).toEqual([
      { title: "增强 CFG 默认 6", detail: "独立设置 `enhanceCfg`，普通生图保持不变。" },
      { title: "", detail: "支持单双列角色卡片布局，查看说明。" },
    ]);
    expect(splitInlineCode("独立设置 `enhanceCfg` 值")).toEqual([
      { code: false, text: "独立设置 " },
      { code: true, text: "enhanceCfg" },
      { code: false, text: " 值" },
    ]);
  });

  it("shows once on every version upgrade, never on fresh onboarding, and stays dismissed until next update", () => {
    const notes = { version: "3.5.3", headline: "更新", items: [{ title: "项", detail: "详情" }] };

    // Existing onboarded user upgrading from an older version (or first upgrade after feature ships)
    expect(shouldShowReleaseNotes({
      currentVersion: "3.5.3", lastSeenVersion: "", hasOnboarded: true, showOnboarding: false, notes,
    })).toBe(true);
    expect(shouldShowReleaseNotes({
      currentVersion: "3.5.3", lastSeenVersion: "3.5.2", hasOnboarded: true, showOnboarding: false, notes,
    })).toBe(true);

    // After clicking "知道了", same version never re-opens automatically
    expect(shouldShowReleaseNotes({
      currentVersion: "3.5.3", lastSeenVersion: "3.5.3", hasOnboarded: true, showOnboarding: false, notes,
    })).toBe(false);

    // Next update (3.5.4) triggers automatically again
    expect(shouldShowReleaseNotes({
      currentVersion: "3.5.4", lastSeenVersion: "3.5.3", hasOnboarded: true, showOnboarding: false, notes,
    })).toBe(true);

    // Fresh install / onboarding / uiCapture never pop the update modal
    expect(shouldShowReleaseNotes({
      currentVersion: "3.5.3", lastSeenVersion: "", hasOnboarded: false, showOnboarding: true, notes,
    })).toBe(false);
    expect(shouldShowReleaseNotes({
      currentVersion: "3.5.3", lastSeenVersion: "", hasOnboarded: true, showOnboarding: true, notes,
    })).toBe(false);
    expect(shouldShowReleaseNotes({
      currentVersion: "3.5.3", lastSeenVersion: "3.5.2", hasOnboarded: true, showOnboarding: false, uiCapture: true, notes,
    })).toBe(false);
  });

  it("persists and normalizes acknowledged version cleanly", () => {
    expect(normalizeReleaseVersion("v3.5.3")).toBe("3.5.3");
    expect(normalizeReleaseVersion("3.5.3\n")).toBe("3.5.3");
    expect(normalizeReleaseVersion("bad\0ver")).toBe("");
    expect(saveLastSeenReleaseVersion("v3.5.3")).toBe("3.5.3");
    expect(localStorage.getItem(LAST_SEEN_RELEASE_VERSION_KEY)).toBe("3.5.3");
    expect(loadLastSeenReleaseVersion()).toBe("3.5.3");
    expect(loadLastSeenReleaseVersion("3.5.4")).toBe("3.5.4");
  });

  it("renders ReleaseNotesModal dialog with version badge, structured items, and '知道了' button", () => {
    const notes = {
      version: "3.5.3",
      headline: "工作台五大效率改善",
      items: [{ title: "增强 CFG 默认 6", detail: "支持独立 `enhanceCfg` 控制。" }],
    };
    const html = renderToStaticMarkup(
      <ReleaseNotesModal notes={notes} language="zh-CN" onAcknowledge={() => undefined} />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("本次更新内容");
    expect(html).toContain("v3.5.3");
    expect(html).toContain("工作台五大效率改善");
    expect(html).toContain("增强 CFG 默认 6");
    expect(html).toContain('<code class="release-notes-code">enhanceCfg</code>');
    expect(html).toContain("知道了");
    expect(html).toContain('class="release-notes-body"');
    expect(html).toContain('tabindex="0"');
    expect(releaseNotesLabels("en-US").ack).toBe("Got it");
  });

  it("keeps header/footer pinned while allowing long release notes body to scroll vertically", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const css = fs.readFileSync(path.resolve(__dirname, "workbench-controls.css"), "utf8");
    expect(css).toContain("grid-template-rows: auto minmax(0, 1fr) auto;");
    expect(css).toContain("overflow-y: auto;");
    expect(css).toContain("overscroll-behavior: contain;");
    expect(css).toContain(".release-notes-body-shell[data-has-more=\"true\"]::after");
  });
});
