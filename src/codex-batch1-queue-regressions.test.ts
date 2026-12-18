import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "./store";
import { createStudioAgentService, type StudioAgentDependencies } from "./studio-agent";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function generationResult(id: string, seed: number) {
  return {
    ok: true,
    message: "ok",
    actualSeed: seed,
    items: [
      {
        id,
        date: "2026-12-18",
        filePath: `${id}.png`,
        actualSeed: seed,
      },
    ],
  };
}

describe("Codex Batch 1 desktop queue regressions (#25, #26)", () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("#25a: clearQueue during batch interval wait stops immediately without submitting another paid image", async () => {
    vi.useFakeTimers();
    const generate = vi
      .fn()
      .mockResolvedValueOnce(generationResult("img-1", 101))
      .mockResolvedValueOnce(generationResult("img-2", 102))
      .mockResolvedValueOnce(generationResult("img-3", 103));
    vi.stubGlobal("window", {
      naiDesktop: {
        hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 500, tierName: "Opus" }),
        quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 500 }),
        generate,
        cancel: vi.fn(),
        listHistory: vi.fn().mockResolvedValue([]),
        listHistoryDates: vi.fn().mockResolvedValue([]),
        listHistoryGroups: vi.fn().mockResolvedValue([]),
        getSettings: vi.fn().mockResolvedValue(useAppStore.getState().settings),
      },
    });
    const s = useAppStore.getState();
    useAppStore.setState({
      params: { ...s.params, positivePrompt: "batch test" },
      account: { hasToken: true, anlasBalance: 500, tierName: "Opus" },
      batchCount: 3,
      batchIntervalSeconds: 4,
    });

    const run = s.generate();
    // Complete image 1 and enter the 4s batch interval wait.
    await vi.advanceTimersByTimeAsync(100);
    expect(generate).toHaveBeenCalledTimes(1);

    // Clear queue while waiting in batch interval!
    useAppStore.getState().clearQueue();
    await vi.advanceTimersByTimeAsync(5000);
    await run;

    // Must NOT submit image 2 or 3!
    expect(generate).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().isGenerating).toBe(false);
  });

  it("#25b: clearQueue while paused exits cleanly without submitting another paid image", async () => {
    vi.useFakeTimers();
    const first = deferred<ReturnType<typeof generationResult>>();
    const generate = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue(generationResult("img-2", 202));
    vi.stubGlobal("window", {
      naiDesktop: {
        hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 500, tierName: "Opus" }),
        quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 500 }),
        generate,
        cancel: vi.fn(),
        listHistory: vi.fn().mockResolvedValue([]),
        listHistoryDates: vi.fn().mockResolvedValue([]),
        listHistoryGroups: vi.fn().mockResolvedValue([]),
        getSettings: vi.fn().mockResolvedValue(useAppStore.getState().settings),
      },
    });
    const s = useAppStore.getState();
    useAppStore.setState({
      params: { ...s.params, positivePrompt: "pause clear test" },
      account: { hasToken: true, anlasBalance: 500, tierName: "Opus" },
      batchCount: 3,
      batchIntervalSeconds: 0,
    });

    const run = s.generate();
    await vi.advanceTimersByTimeAsync(50);
    expect(generate).toHaveBeenCalledTimes(1);

    // Pause before image 1 finishes, finish image 1 so loop enters paused wait, then clearQueue.
    useAppStore.getState().togglePause();
    first.resolve(generationResult("img-1", 201));
    await vi.advanceTimersByTimeAsync(300);
    expect(useAppStore.getState().queuePaused).toBe(true);

    useAppStore.getState().clearQueue();
    await vi.advanceTimersByTimeAsync(1000);
    await run;

    expect(generate).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().isGenerating).toBe(false);
  });

  it("#26: job enqueued during prep (balance refresh / quote) is preserved and executed after initial batch", async () => {
    const initialQuote = deferred<{ ok: boolean; amount: number; balance: number }>();
    const submittedPrompts: string[] = [];
    const generate = vi.fn().mockImplementation(async (params: { positivePrompt: string }) => {
      submittedPrompts.push(params.positivePrompt);
      return generationResult(`img-${submittedPrompts.length}`, submittedPrompts.length);
    });
    const quoteAnlas = vi
      .fn()
      .mockImplementationOnce(() => initialQuote.promise)
      .mockResolvedValue({ ok: true, amount: 0, balance: 500 });

    vi.stubGlobal("window", {
      naiDesktop: {
        hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 500, tierName: "Opus" }),
        quoteAnlas,
        generate,
        cancel: vi.fn(),
        listHistory: vi.fn().mockResolvedValue([]),
        listHistoryDates: vi.fn().mockResolvedValue([]),
        listHistoryGroups: vi.fn().mockResolvedValue([]),
        getSettings: vi.fn().mockResolvedValue(useAppStore.getState().settings),
      },
    });

    const s = useAppStore.getState();
    useAppStore.setState({
      params: { ...s.params, positivePrompt: "initial-prompt", preservePromptText: true },
      account: { hasToken: true, anlasBalance: 500, tierName: "Opus" },
      batchCount: 1,
    });

    const run = s.generate();
    // Wait a microtask so generate() is parked awaiting initialQuote.
    await Promise.resolve();
    await Promise.resolve();
    expect(useAppStore.getState().isGenerating).toBe(true);
    expect(useAppStore.getState().generationPhase).toBe("preparing");

    // Enqueue a second prompt while initial quote is still pending!
    useAppStore.setState((cur) => ({
      params: { ...cur.params, positivePrompt: "queued-during-prep", preservePromptText: true },
    }));
    await useAppStore.getState().enqueueGeneration();
    expect(useAppStore.getState().generationQueue).toHaveLength(1);
    expect(useAppStore.getState().queueProgress?.total).toBe(2);

    // Now release the initial quote — queued job MUST survive and execute!
    initialQuote.resolve({ ok: true, amount: 0, balance: 500 });
    await run;

    expect(submittedPrompts).toEqual(["initial-prompt", "queued-during-prep"]);
    expect(useAppStore.getState().isGenerating).toBe(false);
  });

  it("#25c & New E: clearing queue during prep submits 0 paid images and does NOT report singleDone ('已保存 1 张')", async () => {
    const initialQuote = deferred<{ ok: boolean; amount: number; balance: number }>();
    const generate = vi.fn().mockResolvedValue(generationResult("should-not-run", 1));
    vi.stubGlobal("window", {
      naiDesktop: {
        hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 500, tierName: "Opus" }),
        quoteAnlas: vi.fn().mockImplementationOnce(() => initialQuote.promise),
        generate,
        cancel: vi.fn(),
        listHistory: vi.fn().mockResolvedValue([]),
        listHistoryDates: vi.fn().mockResolvedValue([]),
        listHistoryGroups: vi.fn().mockResolvedValue([]),
        getSettings: vi.fn().mockResolvedValue(useAppStore.getState().settings),
      },
    });
    const s = useAppStore.getState();
    useAppStore.setState({
      params: { ...s.params, positivePrompt: "prep clear test" },
      account: { hasToken: true, anlasBalance: 500, tierName: "Opus" },
      batchCount: 2,
    });

    const run = s.generate();
    await Promise.resolve();
    await Promise.resolve();
    useAppStore.getState().clearQueue();
    initialQuote.resolve({ ok: true, amount: 0, balance: 500 });
    await run;

    expect(generate).toHaveBeenCalledTimes(0);
    expect(useAppStore.getState().isGenerating).toBe(false);
    expect(useAppStore.getState().statusText).not.toContain("已保存 1 张");
    expect(useAppStore.getState().toast).not.toContain("已保存 1 张");
  });

  it("#25d: clearQueue stops remaining batch I2I iterations without submitting another paid image", async () => {
    vi.useFakeTimers();
    const generateI2I = vi
      .fn()
      .mockResolvedValueOnce(generationResult("i2i-1", 301))
      .mockResolvedValueOnce(generationResult("i2i-2", 302))
      .mockResolvedValueOnce(generationResult("i2i-3", 303));
    vi.stubGlobal("window", {
      naiDesktop: {
        hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 500, tierName: "Opus" }),
        quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 500 }),
        generateI2I,
        cancel: vi.fn(),
        listHistory: vi.fn().mockResolvedValue([]),
        listHistoryDates: vi.fn().mockResolvedValue([]),
        listHistoryGroups: vi.fn().mockResolvedValue([]),
        getSettings: vi.fn().mockResolvedValue(useAppStore.getState().settings),
      },
    });
    const s = useAppStore.getState();
    useAppStore.setState({
      params: { ...s.params, positivePrompt: "i2i batch clear" },
      account: { hasToken: true, anlasBalance: 500, tierName: "Opus" },
      workbenchImage: { filePath: "source.png", fileUrl: "local-media://source.png", width: 832, height: 1216 },
      batchCount: 3,
      batchIntervalSeconds: 4,
    });

    const run = s.generateI2I();
    await vi.advanceTimersByTimeAsync(100);
    expect(generateI2I).toHaveBeenCalledTimes(1);

    useAppStore.getState().clearQueue();
    await vi.advanceTimersByTimeAsync(5000);
    await run;

    expect(generateI2I).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().isGenerating).toBe(false);
  });

  it("P1-04: real MCP tasks/clear accepts 2-image I2I waiting before image 2 and rejects single-shot op with stale queueProgress", async () => {
    vi.useFakeTimers();
    const generateI2I = vi
      .fn()
      .mockResolvedValueOnce(generationResult("i2i-1", 401))
      .mockResolvedValueOnce(generationResult("i2i-2", 402));
    vi.stubGlobal("window", {
      naiDesktop: {
        hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 500, tierName: "Opus" }),
        quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 500 }),
        generateI2I,
        cancel: vi.fn(),
        listHistory: vi.fn().mockResolvedValue([]),
        listHistoryDates: vi.fn().mockResolvedValue([]),
        listHistoryGroups: vi.fn().mockResolvedValue([]),
        getSettings: vi.fn().mockResolvedValue(useAppStore.getState().settings),
      },
    });
    const service = createStudioAgentService({
      getState: () => useAppStore.getState(),
      setState: (patch) => useAppStore.setState(patch),
      uuid: () => "mcp-clear-test",
      api: {} as StudioAgentDependencies["api"],
    });

    // Case 1: 2-image I2I, image 1 done, waiting in batch interval before image 2.
    // total=2, done=1, failed=0, activeBatchRemaining=1 -> MCP clear MUST succeed and stop image 2!
    const s = useAppStore.getState();
    useAppStore.setState({
      params: { ...s.params, positivePrompt: "two-image i2i" },
      account: { hasToken: true, anlasBalance: 500, tierName: "Opus" },
      workbenchImage: { filePath: "source.png", fileUrl: "local-media://source.png", width: 832, height: 1216 },
      batchCount: 2,
      batchIntervalSeconds: 4,
    });
    const run = s.generateI2I();
    await vi.advanceTimersByTimeAsync(100);
    expect(generateI2I).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().activeBatchKind).toBe("i2i");
    expect(useAppStore.getState().activeBatchRemaining).toBe(1);

    const listed1 = await service.handle({ id: "t1", action: "tasks", args: { action: "list" } });
    const cleared1 = await service.handle({
      id: "t2",
      action: "tasks",
      args: { action: "clear", expectedRevision: (listed1.data as any).revision },
    });
    expect(cleared1.ok).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    await run;
    expect(generateI2I).toHaveBeenCalledTimes(1);

    // Case 2: Single-shot upscale running even with stale unfinished queueProgress from a prior batch
    // MUST be rejected by MCP clear!
    useAppStore.setState({
      isGenerating: true,
      isGenerateQueueRunning: false,
      activeBatchKind: null,
      activeBatchRemaining: 0,
      generationQueue: [],
      queueProgress: { done: 0, failed: 1, total: 3 },
    });
    const listed2 = await service.handle({ id: "t3", action: "tasks", args: { action: "list" } });
    const cleared2 = await service.handle({
      id: "t4",
      action: "tasks",
      args: { action: "clear", expectedRevision: (listed2.data as any).revision },
    });
    expect(cleared2.ok).toBe(false);
    expect(cleared2.error).toContain("不支持清空队列");

    // Case 3: Cross-run revision isolation — Run A (2-image I2I, remaining=1) finishes,
    // Run B starts with identical queue/batch state except a new activeGenerationRunId.
    // Replaying Run A's stale revision MUST be rejected and MUST NOT cancel Run B!
    useAppStore.setState({
      isGenerating: false,
      isGenerateQueueRunning: false,
      activeGenerationRunId: null,
      activeBatchKind: null,
      activeBatchRemaining: 0,
      generationQueue: [],
      queueProgress: null,
    });
    generateI2I.mockReset();
    generateI2I
      .mockResolvedValueOnce(generationResult("runA-1", 501))
      .mockResolvedValueOnce(generationResult("runA-2", 502))
      .mockResolvedValueOnce(generationResult("runB-1", 601))
      .mockResolvedValueOnce(generationResult("runB-2", 602));
    useAppStore.setState({ batchCount: 2, batchIntervalSeconds: 4 });
    const runA = useAppStore.getState().generateI2I();
    await vi.advanceTimersByTimeAsync(100);
    const listedA = await service.handle({ id: "t5", action: "tasks", args: { action: "list" } });
    const revA = (listedA.data as any).revision;
    await vi.advanceTimersByTimeAsync(5000);
    await runA;

    // Start Run B without calling tasks/list in between; Run B enters the exact same
    // (isGenerating=true, activeBatchKind='i2i', activeBatchRemaining=1) shape!
    const runB = useAppStore.getState().generateI2I();
    await vi.advanceTimersByTimeAsync(100);
    const staleClearB = await service.handle({
      id: "t6",
      action: "tasks",
      args: { action: "clear", expectedRevision: revA },
    });
    expect(staleClearB.ok).toBe(false);
    expect(staleClearB.error).toContain("任务队列已变化");
    await vi.advanceTimersByTimeAsync(5000);
    await runB;
    expect(generateI2I).toHaveBeenCalledTimes(4);
  });

  it("P1-05: outer finally releases run-scoped vibe pins even when generate() throws mid-run during result handling", async () => {
    const releaseVibePins = vi.fn();
    const crashingResult = {
      ...generationResult("boom-1", 701),
      get actualSeed(): number {
        throw new Error("simulated post-result boom");
      },
    };
    vi.stubGlobal("window", {
      naiDesktop: {
        hasToken: vi.fn().mockResolvedValue({ hasToken: true, anlasBalance: 500, tierName: "Opus" }),
        quoteAnlas: vi.fn().mockResolvedValue({ ok: true, amount: 0, balance: 500 }),
        generate: vi.fn().mockResolvedValue(crashingResult),
        cancel: vi.fn(),
        releaseVibePins,
        listHistory: vi.fn().mockResolvedValue([]),
        listHistoryDates: vi.fn().mockResolvedValue([]),
        listHistoryGroups: vi.fn().mockResolvedValue([]),
        getSettings: vi.fn().mockResolvedValue(useAppStore.getState().settings),
      },
    });
    const s = useAppStore.getState();
    useAppStore.setState({
      isGenerating: false,
      isGenerateQueueRunning: false,
      activeGenerationRunId: null,
      params: { ...s.params, positivePrompt: "outer finally test" },
      account: { hasToken: true, anlasBalance: 500, tierName: "Opus" },
      batchCount: 1,
    });
    await expect(useAppStore.getState().generate()).rejects.toThrow("simulated post-result boom");
    expect(releaseVibePins).toHaveBeenCalledWith(expect.objectContaining({ runId: expect.any(String) }));
  });
});
