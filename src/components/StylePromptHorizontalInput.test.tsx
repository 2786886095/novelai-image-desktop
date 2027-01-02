import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  StylePromptHorizontalInput,
  computeHorizontalScrollMetrics,
  nextScrollLeftForKey,
  scrollLeftFromTrackPosition,
} from "./StylePromptHorizontalInput";

// Vitest runs in Node in this repository. Connect the actual handlers and
// layout effects to measurable input/track fixtures, without a browser dependency.
const hooks = vi.hoisted(() => {
  type Slot = { value?: unknown; deps?: unknown[]; cleanup?: () => void };
  const slots: Slot[] = [];
  const effects: Array<() => void> = [];
  let cursor = 0;
  const slot = (value?: unknown) => slots[cursor++] ??= { value };
  return {
    dirty: false,
    begin() { cursor = 0; this.dirty = false; },
    state(initial: unknown) {
      const s = slot(initial);
      return [s.value, (next: unknown) => {
        const value = typeof next === "function" ? next(s.value) : next;
        if (!Object.is(s.value, value)) this.dirty = true;
        s.value = value;
      }];
    },
    ref: (initial: unknown) => slot({ current: initial }).value,
    callback: (fn: unknown) => slot(fn).value,
    layout(fn: () => void | (() => void), deps: unknown[]) {
      const s = slot();
      if (s.deps && deps.length === s.deps.length && deps.every((d, i) => Object.is(d, s.deps![i]))) return;
      s.deps = deps;
      effects.push(() => {
        s.cleanup?.();
        const cleanup = fn();
        s.cleanup = typeof cleanup === "function" ? cleanup : undefined;
      });
    },
    flush() { while (effects.length) effects.shift()!(); },
    reset() { for (const s of slots) s.cleanup?.(); slots.length = 0; effects.length = 0; },
  };
});

vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useId: () => "style-field",
  useRef: hooks.ref,
  useState: (initial: unknown) => hooks.state(initial),
  useCallback: hooks.callback,
  useLayoutEffect: hooks.layout,
}));

beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("ResizeObserver", undefined);
});
afterEach(() => { hooks.reset(); vi.unstubAllGlobals(); });

function fixture(scrollWidth = 800) {
  const input = Object.assign(new EventTarget(), {
    value: "", scrollWidth, clientWidth: 200, scrollLeft: 0, selectionStart: 3, selectionEnd: 7,
  });
  const track = {
    clientWidth: 160, clientLeft: 1, focus: vi.fn(),
    getBoundingClientRect: () => ({ left: 19, width: 162 }),
  };
  const thumb = { setPointerCapture: vi.fn(), hasPointerCapture: vi.fn(() => true), releasePointerCapture: vi.fn() };
  const props = {
    value: "ink drawing, warm lighting", ariaLabel: "Style prompt", language: "en-US",
    placeholder: "Style", disabled: false, className: "fixture-input",
    onChange: vi.fn(), onFocus: vi.fn(), onBlur: vi.fn(),
  };
  function render() {
    for (let pass = 0; pass < 5; pass++) {
      hooks.begin();
      const tree = StylePromptHorizontalInput(props);
      const [field, bar] = tree.props.children;
      const rail = bar?.props?.children;
      input.value = field.props.value;
      field.props.ref.current = input;
      if (rail) rail.props.ref.current = track;
      hooks.flush();
      if (!hooks.dirty) return {
        field: field.props, bar: bar?.props, track: rail?.props, thumb: rail?.props.children.props,
      };
    }
    throw new Error("Layout did not settle");
  }
  return { props, input, track, thumb, render };
}

function pointer(target: object, clientX: number, pointerId = 7) {
  return { button: 0, target, currentTarget: target, clientX, pointerId, preventDefault: vi.fn(), stopPropagation: vi.fn() };
}

describe("horizontal scroll geometry", () => {
  it("hides fitting or unmeasured text and never divides by zero", () => {
    expect(computeHorizontalScrollMetrics(0, 0, 0, 0)).toEqual({ overflows: false, maxScroll: 0, thumbWidth: 0, thumbLeft: 0 });
    expect(computeHorizontalScrollMetrics(120, 200, 80, 160)).toEqual({ overflows: false, maxScroll: 0, thumbWidth: 160, thumbLeft: 0 });
    expect(computeHorizontalScrollMetrics(200, 200, 0, 160).overflows).toBe(false);
    expect(scrollLeftFromTrackPosition(32, 20, 20, 1000)).toBe(0);
  });

  it("uses the viewport ratio, clamps offsets and caps the minimum thumb at the track width", () => {
    expect(computeHorizontalScrollMetrics(800, 200, 300, 160)).toEqual({
      overflows: true, maxScroll: 600, thumbWidth: 40, thumbLeft: 60,
    });
    expect(computeHorizontalScrollMetrics(800, 200, -12, 160).thumbLeft).toBe(0);
    expect(computeHorizontalScrollMetrics(800, 200, 999, 160).thumbLeft).toBe(120);
    expect(computeHorizontalScrollMetrics(9000, 100, 0, 220).thumbWidth).toBe(28);
    expect(computeHorizontalScrollMetrics(9000, 100, 0, 220, 46).thumbWidth).toBe(46);
    expect(computeHorizontalScrollMetrics(9000, 100, 8000, 18)).toMatchObject({ thumbWidth: 18, thumbLeft: 0 });
  });

  it("centers clicks on the thumb and inverts the position even when the minimum thumb size applies", () => {
    expect(scrollLeftFromTrackPosition(-5, 160, 40, 600)).toBe(0);
    expect(scrollLeftFromTrackPosition(80, 160, 40, 600)).toBe(300);
    expect(scrollLeftFromTrackPosition(180, 160, 40, 600)).toBe(600);
    for (const left of [0, 0.5, 100, 2536.5, 9800]) {
      const m = computeHorizontalScrollMetrics(10000, 200, left, 195);
      expect(scrollLeftFromTrackPosition(m.thumbLeft + m.thumbWidth / 2, 195, m.thumbWidth, m.maxScroll)).toBeCloseTo(left, 8);
    }
  });

  it("clamps keyboard steps, accelerates Shift+Arrow and ignores unrelated keys", () => {
    expect(nextScrollLeftForKey("ArrowLeft", 1, 600, 200)).toBe(0);
    expect(nextScrollLeftForKey("ArrowRight", 599, 600, 200)).toBe(600);
    expect(nextScrollLeftForKey("ArrowRight", 10, 600, 200, true)).toBe(170);
    expect(nextScrollLeftForKey("Tab", 100, 600, 200)).toBeNull();
  });
});

describe("StylePromptHorizontalInput", () => {
  it("keeps a standard controlled editor, omits a redundant bar and reacts to programmatic text changes", () => {
    const f = fixture(190);
    const { field, bar } = f.render();
    expect(bar).toBeUndefined();
    expect(field).toMatchObject({ type: "text", placeholder: "Style", value: f.props.value, "aria-label": "Style prompt", className: "fixture-input" });
    field.onFocus({ target: f.input });
    field.onChange({ target: { value: "new prompt" } });
    field.onBlur({ target: f.input });
    expect(f.props.onChange).toHaveBeenCalledExactlyOnceWith("new prompt");
    expect(f.props.onFocus).toHaveBeenCalledOnce();
    expect(f.props.onBlur).toHaveBeenCalledOnce();
    f.input.scrollWidth = 800;
    f.props.value = "new prompt".repeat(15);
    expect(f.render().bar.className).toContain("is-overflowing");
    f.props.disabled = true;
    f.props.value = "";
    f.input.scrollWidth = 200;
    expect(f.render().field.disabled).toBe(true);
    expect(f.render().bar).toBeUndefined();
  });

  it("clamps the real viewport on external replacements, drops a stale drag and ignores placeholder overflow", () => {
    const f = fixture();
    f.input.scrollLeft = 600;
    f.render().thumb.onPointerDown(pointer(f.thumb, 140));
    expect(f.render().bar.className).toContain("is-dragging");
    f.props.value = "shorter preset";
    f.input.scrollWidth = 250;
    const next = f.render();
    expect(next.bar.className).not.toContain("is-dragging");
    expect(next.track).toMatchObject({ "aria-valuenow": 50, "aria-valuemax": 50 });
    expect(f.input.scrollLeft).toBe(50);
    next.thumb.onPointerMove(pointer(f.thumb, 0));
    expect(f.input.scrollLeft).toBe(50);
    f.props.value = "";
    f.input.scrollWidth = 550; // The placeholder itself can be wider than the input.
    expect(f.render().bar).toBeUndefined();
    expect(f.input.scrollLeft).toBe(0);
    f.props.value = "other preset".repeat(20);
    expect(f.render().track).toMatchObject({ "aria-valuemax": 350, "aria-valuenow": 0 });
    expect(f.props.onChange).not.toHaveBeenCalled();
  });

  it("tracks native selection, keyboard, mouse, input and scroll changes without ResizeObserver", () => {
    const f = fixture();
    const initial = f.render();
    expect(initial.track).toMatchObject({
      role: "scrollbar", tabIndex: 0, "aria-orientation": "horizontal", "aria-controls": initial.field.id,
      "aria-valuemin": 0, "aria-valuemax": 600, "aria-valuenow": 0, "aria-label": "Scroll style prompt horizontally",
    });
    expect(initial.thumb.style).toEqual({ width: 40, left: 0 });
    for (const event of ["scroll", "input", "keyup", "mouseup", "select"]) {
      f.input.scrollLeft += 50;
      f.input.dispatchEvent(new Event(event));
      const view = f.render();
      expect(view.track["aria-valuenow"]).toBe(f.input.scrollLeft);
      expect(view.thumb.style.left).toBe(f.input.scrollLeft / 5);
    }
    f.input.clientWidth = 800;
    window.dispatchEvent(new Event("resize"));
    expect(f.render().track).toBeUndefined();
    expect(f.props.onChange).not.toHaveBeenCalled();
  });

  it("observes both the field and the mounted track and disconnects on unmount", () => {
    let notify!: () => void;
    const observe = vi.fn(), disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      observe = observe;
      disconnect = disconnect;
      constructor(sync: () => void) { notify = sync; }
    });
    const f = fixture();
    f.render();
    expect(observe).toHaveBeenCalledWith(f.input);
    expect(observe).toHaveBeenCalledWith(f.track);
    f.track.clientWidth = 200;
    notify();
    expect(f.render().thumb.style.width).toBe(50);
    disconnect.mockClear();
    hooks.reset();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("focuses and jumps to the clicked track position without allowing a wrapping label to refocus the input", () => {
    const f = fixture();
    const down = pointer(f.track, 100);
    f.render().track.onPointerDown(down);
    expect(down.preventDefault).toHaveBeenCalledOnce();
    expect(f.track.focus).toHaveBeenCalledOnce();
    expect(f.input.scrollLeft).toBe(300);
    expect(f.render().thumb.style.left).toBe(60);
    const click = { ...pointer(f.track, 100), detail: 1 };
    f.render().track.onClick(click);
    expect(click.preventDefault).toHaveBeenCalledOnce();
    expect(click.stopPropagation).toHaveBeenCalledOnce();
    f.render().track.onClick({ ...pointer(f.track, 180), detail: 0 });
    expect(f.input.scrollLeft).toBe(600);
    expect(f.props.onChange).not.toHaveBeenCalled();
  });

  it("drags from the actual grab point, ignores other pointers, clamps and releases capture", () => {
    const f = fixture();
    f.input.scrollLeft = 300;
    f.render().thumb.onPointerDown(pointer(f.thumb, 85));
    expect(f.thumb.setPointerCapture).toHaveBeenCalledWith(7);
    expect(f.track.focus).toHaveBeenCalledOnce();
    expect(f.render().bar.className).toContain("is-dragging");
    f.render().thumb.onPointerMove(pointer(f.thumb, 200, 8));
    expect(f.input.scrollLeft).toBe(300);
    f.render().thumb.onPointerMove(pointer(f.thumb, 97));
    expect(f.input.scrollLeft).toBe(360);
    f.render().thumb.onPointerMove(pointer(f.thumb, 300));
    expect(f.input.scrollLeft).toBe(600);
    f.render().thumb.onPointerMove(pointer(f.thumb, 0));
    expect(f.input.scrollLeft).toBe(0);
    f.render().thumb.onPointerUp(pointer(f.thumb, 0));
    expect(f.thumb.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(f.render().bar.className).not.toContain("is-dragging");
    f.render().thumb.onPointerMove(pointer(f.thumb, 100));
    expect(f.input.scrollLeft).toBe(0);
    expect(f.props.onChange).not.toHaveBeenCalled();
  });

  it.each(["onPointerCancel", "onLostPointerCapture"])("ends a drag on %s without accepting stray moves", (end) => {
    const f = fixture();
    f.render().thumb.onPointerDown(pointer(f.thumb, 30));
    f.render().thumb.onPointerMove(pointer(f.thumb, 40));
    f.thumb.hasPointerCapture.mockReturnValue(false);
    f.render().thumb[end](pointer(f.thumb, 40));
    f.render().thumb.onPointerMove(pointer(f.thumb, 90));
    expect(f.input.scrollLeft).toBe(50);
    expect(f.render().bar.className).not.toContain("is-dragging");
    expect(f.thumb.releasePointerCapture).not.toHaveBeenCalled();
  });

  it("uses the live native offset when repeated key presses arrive before a render", () => {
    const f = fixture();
    const { track } = f.render();
    f.input.scrollLeft = 120;
    const right = { key: "ArrowRight", preventDefault: vi.fn(), stopPropagation: vi.fn() };
    track.onKeyDown(right);
    track.onKeyDown(right);
    expect(f.input.scrollLeft).toBe(200);
    expect(f.render().track["aria-valuenow"]).toBe(200);
  });

  it("handles arrows, Home and End on the focused bar only and preserves input selection", () => {
    const f = fixture();
    f.render().track.onPointerDown(pointer(f.track, 100));
    expect(f.track.focus).toHaveBeenCalledOnce();
    for (const [key, left] of [["ArrowLeft", 260], ["ArrowRight", 300], ["End", 600], ["Home", 0]] as const) {
      const event = { key, preventDefault: vi.fn(), stopPropagation: vi.fn() };
      f.render().track.onKeyDown(event);
      expect(f.input.scrollLeft).toBe(left);
      expect(f.render().track["aria-valuenow"]).toBe(left);
      expect(event.preventDefault).toHaveBeenCalledOnce();
      expect(event.stopPropagation).toHaveBeenCalledOnce();
    }
    const tab = { key: "Tab", preventDefault: vi.fn(), stopPropagation: vi.fn() };
    f.render().track.onKeyDown(tab);
    expect(tab.preventDefault).not.toHaveBeenCalled();
    expect(tab.stopPropagation).not.toHaveBeenCalled();
    expect(f.render().field.onKeyDown).toBeUndefined();
    expect([f.input.selectionStart, f.input.selectionEnd]).toEqual([3, 7]);
    expect(f.props.onChange).not.toHaveBeenCalled();
  });

  it("provides distinct accessible scrollbar labels in all five locales", () => {
    const f = fixture();
    const labels = ["zh-CN", "zh-TW", "en-US", "ja-JP", "ko-KR"].map((language) => {
      f.props.language = language;
      return f.render().track["aria-label"];
    });
    expect(labels.every(Boolean)).toBe(true);
    expect(new Set(labels).size).toBe(5);
  });
});
