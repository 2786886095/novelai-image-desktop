import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PARAMS, type AppSettings, type GenerateParams } from "./types";
import { useAppStore } from "./store";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => { map.clear(); },
  };
}

const sourceImage = {
  filePath: "fixture/source.png",
  fileUrl: "local-media://fixture/source.png",
  width: 832,
  height: 1216,
};

function makeDesktop(onGenerateI2I?: (params: GenerateParams, callIndex: number) => void) {
  let seq = 0;
  const setSetting = vi.fn().mockResolvedValue(undefined);
  const generateI2I = vi.fn().mockImplementation(async (params: GenerateParams) => {
    seq += 1;
    onGenerateI2I?.(params, seq);
    return {
      ok: true,
      message: "ok",
      actualSeed: seq,
      items: [{
        id: `out-${seq}`,
        date: "2027-01-02",
        createdAt: "2027-01-02T00:00:00Z",
        filePath: `fixture/out-${seq}.png`,
        fileUrl: `local-media://fixture/out-${seq}.png`,
        actualSeed: seq,
        params,
        model: params.model,
        width: params.width,
        height: params.height,
      }],
    };
  });
  const quoteAnlas = vi.fn().mockResolvedValue({
    ok: true,
    amount: 0,
    source: "estimate",
    balance: 1000,
    details: [],
  });
  const desktop = {
    hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 1000, tierName: "Opus" }),
    quoteAnlas,
    generateI2I,
    generate: vi.fn().mockResolvedValue({ ok: false, message: "end of fixture", items: [] }),
    setSetting,
    getHistoryDates: vi.fn().mockResolvedValue(["2027-01-02"]),
    getHistoryGroups: vi.fn().mockResolvedValue([]),
    getHistory: vi.fn().mockResolvedValue([]),
    releaseVibePins: vi.fn().mockResolvedValue(undefined),
  };
  vi.stubGlobal("window", { naiDesktop: desktop });
  return desktop;
}

describe("Enhance CFG store behavior", () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState(useAppStore.getInitialState(), true);
    vi.stubGlobal("localStorage", createMemoryStorage());
    useAppStore.setState({
      account: { hasToken: true, anlasBalance: 1000, tierName: "Opus" },
      settings: null,
      params: { ...DEFAULT_PARAMS, positivePrompt: "1girl, portrait", cfgScale: 10 },
      workbenchImage: sourceImage,
      i2iOriginalImage: sourceImage,
      i2iLatestImage: null,
      i2iSourceMode: "original",
      i2iSizeMode: "custom",
      enhanceCfg: 6,
      batchCount: 1,
      batchIntervalSeconds: 0,
      isGenerating: false,
      activeGenerationRunId: null,
      activeBatchKind: null,
      activeBatchRemaining: 0,
      queuePaused: false,
      clearQueueRequested: false,
      vibeImages: [],
      preciseReferences: [],
      charCaptions: [],
    });
  });

  it("uses dedicated enhanceCfg (default 6) for Enhance while keeping normal params.scale (10) untouched", async () => {
    const desktop = makeDesktop();

    await useAppStore.getState().generateI2I(2);

    expect(desktop.generateI2I).toHaveBeenCalledTimes(1);
    expect(desktop.generateI2I.mock.calls[0][0].cfgScale).toBe(6);
    expect(desktop.quoteAnlas.mock.calls[0][0].params.cfgScale).toBe(6);
    expect(useAppStore.getState().params.cfgScale).toBe(10);

    // Normal img2img still uses params.cfgScale = 10
    await useAppStore.getState().generateI2I();
    expect(desktop.generateI2I).toHaveBeenCalledTimes(2);
    expect(desktop.generateI2I.mock.calls[1][0].cfgScale).toBe(10);
    await useAppStore.getState().generate();
    expect(desktop.generate.mock.calls[0][0].cfgScale).toBe(10);
    expect(desktop.quoteAnlas.mock.calls.map(([q]) => q.params.cfgScale)).toEqual([6, 10, 10]);
    expect(useAppStore.getState().params.cfgScale).toBe(10);
  });

  it("freezes CFG and MAX output before the first account refresh and preserves concurrent edits", async () => {
    const desktop = makeDesktop();
    const source = useAppStore.getState();
    const size = { width: 512, height: 768 };
    source.setEnhanceCfg(7.2);
    useAppStore.setState({ batchCount: 2 });
    const run = source.generateI2I(5, { size, upscaledEnhance: true });
    expect(useAppStore.getState().isGenerating).toBe(true);
    expect(useAppStore.getState().params).toBe(source.params);
    expect(useAppStore.getState().i2iParams).toBe(source.i2iParams);
    size.width = 64;
    source.setEnhanceCfg(9);
    source.setParam("cfgScale", 8.5);
    source.setI2IParam("noise", 0.33);
    await run;
    const quote = desktop.quoteAnlas.mock.calls[0][0];
    expect(quote.params).toMatchObject({ cfgScale: 7.2, width: 512, height: 768 });
    expect(quote.i2iParams).toMatchObject({ enhanceMagnitude: 5, noise: 0.1, upscaledEnhance: true });
    expect(desktop.generateI2I).toHaveBeenCalledTimes(2);
    for (const [params, i2i, , sourcePath] of desktop.generateI2I.mock.calls) {
      expect(params).toMatchObject({ cfgScale: 7.2, width: 512, height: 768 });
      expect(i2i).toMatchObject({ enhanceMagnitude: 5, noise: 0.1, upscaledEnhance: true });
      expect(sourcePath).toBe(sourceImage.filePath);
    }
    expect(useAppStore.getState()).toMatchObject({
      enhanceCfg: 9, params: { cfgScale: 8.5 }, i2iParams: { noise: 0.33 },
      i2iSourceMode: "original", workbenchImage: { filePath: "fixture/out-2.png" },
    });
  });

  it("does not roll back preferences edited during a slow settings refresh, but accepts later refreshes", async () => {
    const initial = { enhanceCfg: 6, preciseStrengthPresets: [2.55], characterCardColumns: 2 } as AppSettings;
    const getSettings = vi.fn().mockResolvedValue({ ...initial, language: "en-US" });
    vi.stubGlobal("window", { naiDesktop: { ...makeDesktop(), getSettings } });
    useAppStore.setState({ settings: initial });
    const slow = useAppStore.getState().refreshSettings();
    useAppStore.getState().setEnhanceCfg(7.7);
    useAppStore.setState(({ settings }) => ({ settings: { ...settings!, preciseStrengthPresets: [], characterCardColumns: 1 } }));
    await slow;
    expect(useAppStore.getState()).toMatchObject({
      enhanceCfg: 7.7,
      settings: { language: "en-US", enhanceCfg: 7.7, preciseStrengthPresets: [], characterCardColumns: 1 },
    });
    await useAppStore.getState().refreshSettings();
    expect(useAppStore.getState()).toMatchObject({ enhanceCfg: 6, settings: initial });
  });

  it("snapshots enhanceCfg at launch for batch enhance and persists updates/reset", async () => {
    const desktop = makeDesktop((_params, callIndex) => {
      if (callIndex === 1) {
        // Mutating enhanceCfg mid-batch must NOT change the remaining items of this batch.
        useAppStore.getState().setEnhanceCfg(9.4);
      }
    });

    useAppStore.getState().setEnhanceCfg(7.3);
    expect(useAppStore.getState().enhanceCfg).toBe(7.3);
    expect(localStorage.getItem("langbai.enhanceCfg")).toBe("7.3");
    expect(desktop.setSetting).toHaveBeenCalledWith("enhanceCfg", 7.3);

    useAppStore.setState({ batchCount: 3 });
    await useAppStore.getState().generateI2I(3);

    expect(desktop.generateI2I).toHaveBeenCalledTimes(3);
    expect(desktop.generateI2I.mock.calls.map((c) => c[0].cfgScale)).toEqual([7.3, 7.3, 7.3]);
    expect(useAppStore.getState().enhanceCfg).toBe(9.4);
    expect(useAppStore.getState().params.cfgScale).toBe(10);

    useAppStore.getState().resetEnhanceCfg();
    expect(useAppStore.getState().enhanceCfg).toBe(6);
    expect(localStorage.getItem("langbai.enhanceCfg")).toBe("6");
  });
});
