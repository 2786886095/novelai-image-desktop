import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { compactRemoteErrorText } from "./error-message";

describe("deep optimization regressions (desktop renderer)", () => {
  it("strips Electron IPC 'Error invoking remote method' wrapper prefixes", () => {
    const raw =
      "Error: Error invoking remote method 'artistDetective:start': Error: Artist Detective runner missing";
    expect(compactRemoteErrorText(raw)).toBe("Artist Detective runner missing");

    const nested =
      "Error invoking remote method 'nai:generate': Error invoking remote method 'inner:op': HTTP 400 invalid prompt";
    expect(compactRemoteErrorText(nested)).toBe("HTTP 400 invalid prompt");
  });

  it("AdvancedParamsModal resets only advanced sampling fields without wiping prompts/model/size", () => {
    const app = fs.readFileSync("src/App.tsx", "utf8");
    const modalIdx = app.indexOf("function AdvancedParamsModal(");
    expect(modalIdx).toBeGreaterThan(-1);
    const modalSlice = app.slice(modalIdx, modalIdx + 5000);
    expect(modalSlice).toContain("applyParams({");
    expect(modalSlice).toContain("steps: DEFAULT_PARAMS.steps");
    expect(modalSlice).toContain("sampler: DEFAULT_PARAMS.sampler");
    expect(modalSlice).not.toContain("for (const [key, value] of Object.entries(DEFAULT_PARAMS)");
    expect(modalSlice).not.toContain("positivePrompt: DEFAULT_PARAMS");
  });

  it("InpaintCanvas gates global window keyboard shortcuts by active prop and modal overlays", () => {
    const inpaint = fs.readFileSync("src/InpaintCanvas.tsx", "utf8");
    expect(inpaint).toContain("export function InpaintCanvas({ active = true }: { active?: boolean } = {})");
    expect(inpaint).toContain("if (!active) {");
    expect(inpaint).toContain("hasBlockingOverlay()");
    const app = fs.readFileSync("src/App.tsx", "utf8");
    expect(app).toContain('<InpaintCanvas active={activeTab === "inpaint" && !showSettings} />');
  });

  it("PiAgentPage avoids structuredClone per streamed delta and narrows params subscriptions", () => {
    const pi = fs.readFileSync("src/PiAgentPage.tsx", "utf8");
    expect(pi).not.toContain("structuredClone(");
    expect(pi).not.toContain("useAppStore(state => state.params)");
    expect(pi).toContain("useAppStore(state => state.params.model)");
    expect(pi).toContain("const PiAgentMessageRow = memo(");
  });
});
