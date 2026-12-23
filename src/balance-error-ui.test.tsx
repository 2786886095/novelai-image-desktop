import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup as render } from "react-dom/server";
import { useAppStore } from "./store";
import { StationPriceCard } from "./components/StationPanels";
import { createComicGenerationQueue } from "./comic/generation-queue";
import { createComicProjectStore } from "./comic/project-store";
import { createTagComicPanel } from "./comic/tag-comic";
import { DEFAULT_PARAMS } from "./types";

describe("desktop insufficient balance stop-loss, alert state, and UI regressions", () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("aborts remaining batch and queued jobs on balance failure, refreshes balance, and opens prominent alert", async () => {
    let tokenCalls = 0;
    const hasToken = vi.fn().mockImplementation(async () => {
      tokenCalls++;
      return {
        hasToken: true,
        accountId: "relay-1",
        anlasBalance: tokenCalls === 1 ? 20 : 0,
      };
    });
    const generate = vi.fn().mockResolvedValue({
      ok: false,
      items: [],
      failureKind: "balance" as const,
      insufficientBalance: true,
      statusCode: 409,
      remainingBalance: 0,
      requiredPoints: 30,
      message: "站内积分已耗尽/不足，未扣分，请前往中转站充值后再试（当前剩余 0 积分，本次需要 30 积分）",
    });

    vi.stubGlobal("window", {
      naiDesktop: {
        hasToken,
        generate,
        cancel: vi.fn(),
        releaseVibePins: vi.fn(),
      },
    });

    const initial = useAppStore.getState();
    useAppStore.setState({
      params: { ...initial.params, positivePrompt: "1girl" },
      account: { hasToken: true, accountId: "relay-1", anlasBalance: 20 },
      settings: {
        ...initial.settings!,
        naiAccountId: "relay-1",
        naiPointsAccount: true,
        apiBaseUrl: "https://nai.langbai.cc",
        imageBaseUrl: "https://nai.langbai.cc",
      },
      batchCount: 5,
    });

    await useAppStore.getState().generate();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(generate).toHaveBeenCalledTimes(1);
    expect(hasToken).toHaveBeenCalledTimes(2);
    const after = useAppStore.getState();
    expect(after.insufficientBalanceDialogOpen).toBe(true);
    expect(after.insufficientBalanceAlert).toMatchObject({
      isRelay: true,
      statusCode: 409,
      remainingBalance: 0,
      requiredPoints: 30,
      relayRechargeUrl: "https://nai.langbai.cc",
    });
    expect(after.statusText).toContain("站内积分已耗尽/不足");
    expect(after.statusText).not.toContain("HTTP 409");
    expect(after.account.anlasBalance).toBe(0);
  });

  it("aborts remaining generateI2I batch items on HTTP 402 and triggers balance alert", async () => {
    const hasToken = vi.fn().mockResolvedValue({
      hasToken: true,
      accountId: "official-1",
      anlasBalance: 0,
    });
    const quoteAnlas = vi.fn().mockResolvedValue({
      ok: true,
      amount: 40,
      balance: 0,
      insufficient: true,
      message: "insufficient",
    });
    const generateI2I = vi.fn().mockResolvedValue({
      ok: false,
      items: [],
      failureKind: "balance" as const,
      insufficientBalance: true,
      statusCode: 402,
      message: "Anlas 余额不足，请补充后再试",
    });

    vi.stubGlobal("window", {
      naiDesktop: {
        hasToken,
        quoteAnlas,
        generateI2I,
        cancel: vi.fn(),
        releaseVibePins: vi.fn(),
      },
    });

    const initial = useAppStore.getState();
    useAppStore.setState({
      params: { ...initial.params, positivePrompt: "1girl" },
      account: { hasToken: true, accountId: "official-1", anlasBalance: 5 },
      workbenchImage: { filePath: "src.png", fileUrl: "local://src.png", width: 512, height: 512 },
      settings: {
        ...initial.settings!,
        naiAccountId: "official-1",
        naiPointsAccount: false,
        apiBaseUrl: "https://api.novelai.net",
        imageBaseUrl: "https://image.novelai.net",
      },
      batchCount: 4,
    });

    await useAppStore.getState().generateI2I();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(generateI2I).toHaveBeenCalledTimes(1);
    const after = useAppStore.getState();
    expect(after.insufficientBalanceDialogOpen).toBe(true);
    expect(after.insufficientBalanceAlert).toMatchObject({
      isRelay: false,
      statusCode: 402,
      relayRechargeUrl: undefined,
    });
    expect(after.statusText).toContain("Anlas 余额不足");
  });

  it("aborts remaining comic queue panels immediately on insufficient balance", async () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };
    const store = createComicProjectStore({ storage, params: () => DEFAULT_PARAMS });
    store.update((p) => ({
      ...p,
      panels: [1, 2, 3, 4].map((index) => createTagComicPanel(`panel ${index}`, index)),
    }));
    const onInsufficientBalance = vi.fn();
    const generate = vi.fn().mockResolvedValue({
      ok: false,
      items: [],
      failureKind: "balance" as const,
      insufficientBalance: true,
      statusCode: 409,
      message: "站内积分已耗尽/不足，未扣分，请前往中转站充值后再试",
    });

    const queue = createComicGenerationQueue({
      store,
      storage,
      hasToken: async () => true,
      quote: async () => 120,
      generate,
      cancel: async () => undefined,
      onInsufficientBalance,
    });

    const { project, revision } = store.read();
    queue.launch(
      project.panels.map((p) => ({ panelId: p.id, ordinal: 0 })),
      { expectedRevision: revision, confirm: async () => true },
    );
    const finalState = await queue.settled();
    expect(generate).toHaveBeenCalledTimes(1);
    expect(onInsufficientBalance).toHaveBeenCalledTimes(1);
    expect(finalState.phase).toBe("failed");
    expect(finalState.error).toContain("站内积分已耗尽/不足");
  });

  it("StationPriceCard highlights low or zero balance clearly", () => {
    const html = render(
      <StationPriceCard
        quote={{
          ok: true,
          billingContext: "langbai-points",
          amount: 60,
          perRequestPoints: 30,
          message: "",
          accountId: "relay-1",
        }}
        count={2}
        balance={10}
        loading={false}
        retry={() => {}}
        language="zh-CN"
        config={{
          action: "t2i",
          model: DEFAULT_PARAMS.model,
          width: 832,
          height: 1216,
          steps: 28,
          refs: 0,
          vibes: 0,
        }}
      />,
    );
    expect(html).toContain("cost-warn");
    expect(html).toContain("当前剩余 10 积分");
  });

  it("reserves a dedicated right gutter for .workbench-dock-resizer so Character Prompts scrollbar never overlaps resize handle", () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), "src/shell/studio-shell.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\.workbench-dock-shell\.is-floating\s*>\s*\.workbench-dock\s*\{[\s\S]*?margin-right:\s*12px;/,
    );
    expect(css).toMatch(
      /\.workbench-dock-resizer\s*\{[\s\S]*?right:\s*0;[\s\S]*?width:\s*12px;/,
    );
    expect(css).toMatch(
      /\.shell-rail\.is-open\s*>\s*\.shell-rail-scroll\s*\{[\s\S]*?margin-right:\s*8px;/,
    );
  });
});
