import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import postcss from "postcss";

function parseSheet(relativePath: string) {
  const sheet = postcss.parse(readFileSync(new URL(relativePath, import.meta.url), "utf8"));
  const tokens = new Map<string, string>();
  const selectorZ = new Map<string, string>();

  sheet.walkDecls((decl) => {
    if (decl.prop.startsWith("--z-")) {
      tokens.set(decl.prop, decl.value);
    }
    if (decl.prop === "z-index" && decl.parent?.type === "rule") {
      for (const selector of decl.parent.selector.split(",").map((s) => s.trim())) {
        selectorZ.set(selector, decl.value.trim());
      }
    }
  });

  const resolve = (input: string): number => {
    const expanded = input
      .replace(/var\((--z-[\w-]+)(?:\s*,\s*([^)]+))?\)/g, (_, key: string, fallback?: string) => {
        const raw = tokens.get(key) ?? fallback;
        if (!raw) throw new Error(`Unknown z-token: ${key}`);
        return String(resolve(raw));
      })
      .replace(/^calc\((.*)\)$/, "$1");
    if (!/^\s*-?\d+(?:\s*[+-]\s*\d+)*\s*$/.test(expanded)) {
      throw new Error(`Unsupported z-layer expression: ${input}`);
    }
    const parts = expanded.match(/[+-]?\s*\d+/g) ?? [];
    return parts.reduce((sum, token) => sum + Number(token.replace(/\s+/g, "")), 0);
  };

  return { tokens, selectorZ, resolve };
}

function readSource(relativePath: string) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8").replace(/\r\n/g, "\n");
}

describe("nested modal and backdrop z-index stacking", () => {
  for (const sheetFile of ["./styles.css", "./styles-redesign.css"]) {
    it(`${sheetFile}: keeps nested dialogs above modal picker and below popovers/toasts`, () => {
      const { selectorZ, resolve } = parseSheet(sheetFile);
      const modalLayer = resolve(selectorZ.get(".modal-backdrop")!);
      const selectMenuLayer = resolve(selectorZ.get(".select-menu-popover")!);
      const toastLayer = resolve(selectorZ.get(".toast")!);

      for (const nestedSelector of [
        ".reference-preset-create-backdrop",
        ".reference-preset-dialog-backdrop",
        ".reference-preset-preview-backdrop",
        ".reference-preset-confirm-mask",
        ".reference-catalog-preview-backdrop",
        ".reference-catalog-confirm-mask",
        ".opus-usage-backdrop",
        ".prompt-assistant-backdrop",
        ".prompt-weight-backdrop",
        ".character-name-backdrop",
        ".character-save-backdrop",
        ".compact-capsule-backdrop",
        ".normalize-backdrop",
      ]) {
        const raw = selectorZ.get(nestedSelector);
        expect(raw, `${sheetFile} missing ${nestedSelector}`).toBeDefined();
        const layer = resolve(raw!);
        expect(layer, `${nestedSelector} must sit above .modal-backdrop`).toBeGreaterThan(modalLayer);
        expect(layer, `${nestedSelector} must stay below .select-menu-popover`).toBeLessThan(selectMenuLayer);
        expect(layer, `${nestedSelector} must stay below .toast`).toBeLessThan(toastLayer);
      }

      // Guard against any *-backdrop selector accidentally downgrading below .modal-backdrop.
      for (const [selector, raw] of selectorZ.entries()) {
        if (/(?:^|\s)\.[a-z0-9-]+-backdrop$/i.test(selector) && raw !== "auto") {
          expect(resolve(raw), `${sheetFile} ${selector} (${raw})`).toBeGreaterThanOrEqual(modalLayer);
        }
      }
    });

    it(`${sheetFile}: keeps root popovers and autocompletes above shell rail popovers and nested modals`, () => {
      const { selectorZ, resolve } = parseSheet(sheetFile);
      const shell = parseSheet("./shell/studio-shell.css");
      const railPopoverLayer = resolve(shell.selectorZ.get(".shell-rail-slot.is-popover-open")!);
      const raisedModalLayer = resolve(selectorZ.get(".prompt-assistant-backdrop")!);
      const hoverPreviewLayer = resolve(selectorZ.get(".tavern-style-hover-preview")!);
      const confirmLayer = resolve(selectorZ.get(".app-confirm-backdrop")!);
      const toastLayer = resolve(selectorZ.get(".toast")!);

      for (const popoverSelector of [".tavern-composer-popover", ".style-preset-menu", ".ac-dropdown"]) {
        const raw = selectorZ.get(popoverSelector);
        expect(raw, `${sheetFile} missing ${popoverSelector}`).toBeDefined();
        expect(resolve(raw!), `${popoverSelector} must clear shell rail popover`).toBeGreaterThan(railPopoverLayer);
      }

      // Style preset hover preview in AgentPage must still paint above the style preset menu.
      expect(hoverPreviewLayer).toBeGreaterThan(resolve(selectorZ.get(".style-preset-menu")!));

      for (const dialogOverlaySelector of [
        ".ac-dropdown[data-in-dialog]",
        ".prompt-chunk-popover",
        ".token-guide-preview",
      ]) {
        const raw = selectorZ.get(dialogOverlaySelector);
        expect(raw, `${sheetFile} missing ${dialogOverlaySelector}`).toBeDefined();
        const layer = resolve(raw!);
        expect(layer, `${dialogOverlaySelector} must sit above raised modals`).toBeGreaterThan(raisedModalLayer);
        expect(layer, `${dialogOverlaySelector} must stay below .app-confirm-backdrop`).toBeLessThan(confirmLayer);
        expect(layer, `${dialogOverlaySelector} must stay below .toast`).toBeLessThan(toastLayer);
      }
    });
  }

  it("keeps auxiliary stylesheet overlays aligned with the shared layer scale", () => {
    const base = parseSheet("./styles-redesign.css");
    const shell = parseSheet("./shell/studio-shell.css");
    const railPopoverLayer = base.resolve(shell.selectorZ.get(".shell-rail-slot.is-popover-open")!);
    const modalLayer = base.resolve(base.selectorZ.get(".modal-backdrop")!);
    const raisedModalLayer = base.resolve(base.selectorZ.get(".prompt-assistant-backdrop")!);
    const selectMenuLayer = base.resolve(base.selectorZ.get(".select-menu-popover")!);

    const pi = parseSheet("./pi-agent-page.css");
    const piRaw = pi.selectorZ.get(".pi-dialog-mask");
    expect(piRaw).toBeDefined();
    expect(base.resolve(piRaw!)).toBeGreaterThanOrEqual(modalLayer);
    expect(base.resolve(piRaw!)).toBeLessThan(selectMenuLayer);

    const motion = parseSheet("./layout-motion.css");
    const promptToolsRaw = motion.selectorZ.get("html .prompt-tools-popover");
    const promptToolsDialogRaw = motion.selectorZ.get("html .prompt-tools-popover[data-in-dialog]");
    expect(promptToolsRaw).toBeDefined();
    expect(promptToolsDialogRaw).toBeDefined();
    expect(base.resolve(promptToolsRaw!)).toBeGreaterThan(railPopoverLayer);
    expect(base.resolve(promptToolsDialogRaw!)).toBeGreaterThanOrEqual(modalLayer);
    expect(base.resolve(promptToolsDialogRaw!)).toBeLessThan(raisedModalLayer);

    const historyMenu = parseSheet("./components/history-item-menu.css");
    const historyMenuRaw = historyMenu.selectorZ.get("html .history-action-menu");
    expect(historyMenuRaw).toBeDefined();
    expect(base.resolve(historyMenuRaw!)).toBeGreaterThan(railPopoverLayer);
    expect(base.resolve(historyMenuRaw!)).toBeLessThan(selectMenuLayer);
  });

  it("renders confirmation backdrops and fullscreen lightboxes through AppPortal outside local stacking contexts", () => {
    const dataBackup = readSource("./features/settings/DataBackupSettings.tsx");
    expect(dataBackup.match(/<AppPortal>\s*<div className="data-confirm-backdrop"/g)?.length).toBe(2);

    const resourceDb = readSource("./features/settings/ResourceDatabaseSettings.tsx");
    expect(resourceDb).toMatch(/<AppPortal>\s*<div className="data-confirm-backdrop"/);

    const styleLibrary = readSource("./StyleLibrary.tsx");
    expect(styleLibrary).toMatch(/<AppPortal>\s*<div className="style-image-lightbox"/);

    const tagComic = readSource("./comic/TagComicGenerator.tsx");
    expect(tagComic).toMatch(/<AppPortal>\s*<div\s+className="redraw-lightbox"/);

    const appSource = readSource("./App.tsx");
    const tokenGuideStart = appSource.indexOf("function TokenGuideModal(");
    const tokenGuideEnd = appSource.indexOf("// ── History panel", tokenGuideStart);
    const tokenGuideBlock = appSource.slice(tokenGuideStart, tokenGuideEnd);
    const backdropCloseIdx = tokenGuideBlock.indexOf("</footer>\n        </div>\n      </div>");
    const previewIdx = tokenGuideBlock.indexOf('className="token-guide-preview"');
    const portalCloseIdx = tokenGuideBlock.indexOf("</AppPortal>");
    expect(backdropCloseIdx).toBeGreaterThan(-1);
    expect(previewIdx).toBeGreaterThan(backdropCloseIdx);
    expect(portalCloseIdx).toBeGreaterThan(previewIdx);
  });
});
