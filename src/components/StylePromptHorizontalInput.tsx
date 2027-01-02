import { useCallback, useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import clsx from "clsx";
import { normalizeAppLanguage } from "../i18n";

function clampOffset(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}

export function computeHorizontalScrollMetrics(
  scrollWidth: number, clientWidth: number, scrollLeft: number, trackWidth: number, minThumbPx = 28,
) {
  const maxScroll = Math.max(0, scrollWidth - clientWidth);
  const overflows = maxScroll > 0 && clientWidth > 0;
  const width = Math.max(0, trackWidth);
  const thumbWidth = overflows
    ? Math.min(width, Math.max(minThumbPx, width * clientWidth / scrollWidth))
    : width;
  const thumbLeft = overflows ? (width - thumbWidth) * clampOffset(scrollLeft, maxScroll) / maxScroll : 0;
  return { overflows, maxScroll, thumbWidth, thumbLeft };
}

export function scrollLeftFromTrackPosition(
  clickOffsetPx: number, trackWidth: number, thumbWidth: number, maxScroll: number,
): number {
  const travel = trackWidth - thumbWidth;
  if (travel <= 0 || maxScroll <= 0) return 0;
  return clampOffset((clickOffsetPx - thumbWidth / 2) * maxScroll / travel, maxScroll);
}

export function nextScrollLeftForKey(
  key: string, current: number, maxScroll: number, clientWidth: number, shiftKey = false,
): number | null {
  const step = shiftKey ? Math.max(40, Math.round(clientWidth * 0.8)) : 40;
  switch (key) {
    case "Home": return 0;
    case "End": return Math.max(0, maxScroll);
    case "ArrowLeft": return clampOffset(current - step, maxScroll);
    case "ArrowRight": return clampOffset(current + step, maxScroll);
    default: return null;
  }
}

const scrollbarLabels = {
  "zh-CN": "横向滚动风格提示词",
  "zh-TW": "水平捲動風格提示詞",
  "en-US": "Scroll style prompt horizontally",
  "ja-JP": "スタイルプロンプトを横にスクロール",
  "ko-KR": "스타일 프롬프트 가로 스크롤",
};

export interface StylePromptHorizontalInputProps {
  id?: string;
  value: string;
  placeholder?: string;
  ariaLabel?: string;
  language?: unknown;
  disabled?: boolean;
  onChange: (value: string) => void;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  className?: string;
}

export function StylePromptHorizontalInput({
  id, value, placeholder, ariaLabel, language, disabled, onChange, onFocus, onBlur, className,
}: StylePromptHorizontalInputProps) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const inputRef = useRef<HTMLInputElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);
  const [view, setView] = useState({ scrollWidth: 0, clientWidth: 0, scrollLeft: 0, trackWidth: 0 });
  const [drag, setDrag] = useState<{ pointerId: number; startX: number; startLeft: number } | null>(null);
  const { scrollWidth, clientWidth, scrollLeft, trackWidth } = view;
  const { overflows, maxScroll, thumbWidth, thumbLeft } =
    computeHorizontalScrollMetrics(scrollWidth, clientWidth, scrollLeft, trackWidth);

  // The native input owns editing, selection and caret scrolling. Only mirror its viewport.
  const sync = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    const { clientWidth } = input;
    // A long placeholder is not a prompt. Update the native offset, not only
    // the mirrored thumb, when a preset shrinks the range or clears the field.
    const scrollWidth = input.value === "" ? clientWidth : input.scrollWidth;
    const scrollLeft = clampOffset(input.scrollLeft, scrollWidth - clientWidth);
    if (input.scrollLeft !== scrollLeft) input.scrollLeft = scrollLeft;
    const track = trackRef.current;
    const trackWidth = track?.clientWidth || track?.getBoundingClientRect().width || clientWidth;
    setView((prev) => prev.scrollWidth === scrollWidth && prev.clientWidth === clientWidth &&
      prev.scrollLeft === scrollLeft && prev.trackWidth === trackWidth
      ? prev : { scrollWidth, clientWidth, scrollLeft, trackWidth });
  }, []);

  // Re-measure once the conditional track mounts, before the first visible paint.
  useLayoutEffect(sync, [sync, value, placeholder, className, overflows]);
  // A pointer delta from the previous text no longer maps to this viewport.
  useLayoutEffect(() => { setDrag(null); }, [value]);
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    if (!overflows) setDrag(null);
    const events = ["scroll", "input", "keyup", "mouseup", "select"];
    for (const event of events) input.addEventListener(event, sync);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    observer?.observe(input);
    if (trackRef.current) observer?.observe(trackRef.current);
    if (!observer) window.addEventListener("resize", sync);
    return () => {
      for (const event of events) input.removeEventListener(event, sync);
      observer?.disconnect();
      if (!observer) window.removeEventListener("resize", sync);
    };
  }, [sync, overflows]);

  function scrollTo(left: number) {
    const input = inputRef.current;
    if (!input) return;
    input.scrollLeft = clampOffset(left, maxScroll);
    sync();
  }

  function jumpTo(clientX: number) {
    const track = trackRef.current;
    if (!track) return;
    track.focus({ preventScroll: true });
    const offset = clientX - track.getBoundingClientRect().left - track.clientLeft;
    scrollTo(scrollLeftFromTrackPosition(offset, trackWidth, thumbWidth, maxScroll));
  }

  function endDrag(event: PointerEvent<HTMLSpanElement>) {
    if (drag?.pointerId !== event.pointerId) return;
    setDrag(null);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <span className="style-prompt-scroll-wrap">
      <input
        ref={inputRef} id={inputId} type="text" className={className} value={value}
        placeholder={placeholder} aria-label={ariaLabel} disabled={disabled}
        onChange={(event) => onChange(event.target.value)} onFocus={onFocus} onBlur={onBlur}
      />
      {overflows && (
        <span className={clsx("style-prompt-hscroll is-overflowing", drag && "is-dragging")}>
          <span
            ref={trackRef} className="style-prompt-hscroll-track" role="scrollbar" tabIndex={0}
            aria-label={scrollbarLabels[normalizeAppLanguage(language)]} aria-orientation="horizontal"
            aria-controls={inputId} aria-valuemin={0} aria-valuemax={Math.round(maxScroll)}
            aria-valuenow={Math.round(scrollLeft)}
            onPointerDown={(event) => {
              if (event.button !== 0 || event.target !== event.currentTarget) return;
              event.preventDefault();
              event.stopPropagation();
              jumpTo(event.clientX);
            }}
            onClick={(event) => {
              // The surrounding field may be a <label>; do not move focus back to the input.
              event.preventDefault();
              event.stopPropagation();
              if (event.target === event.currentTarget && event.detail === 0) jumpTo(event.clientX);
            }}
            onKeyDown={(event) => {
              // Native caret movement or key repeat can precede the next React render.
              const current = inputRef.current?.scrollLeft ?? scrollLeft;
              const next = nextScrollLeftForKey(event.key, current, maxScroll, clientWidth, event.shiftKey);
              if (next === null) return;
              event.preventDefault();
              event.stopPropagation();
              scrollTo(next);
            }}
          >
            <span
              className="style-prompt-hscroll-thumb" style={{ width: thumbWidth, left: thumbLeft }}
              onPointerDown={(event) => {
                if (event.button !== 0 || drag || trackWidth <= thumbWidth) return;
                event.preventDefault();
                event.stopPropagation();
                const startLeft = inputRef.current?.scrollLeft ?? scrollLeft;
                trackRef.current?.focus({ preventScroll: true });
                event.currentTarget.setPointerCapture?.(event.pointerId);
                setDrag({ pointerId: event.pointerId, startX: event.clientX, startLeft });
              }}
              onPointerMove={(event) => {
                if (!drag || event.pointerId !== drag.pointerId || trackWidth <= thumbWidth) return;
                scrollTo(drag.startLeft + (event.clientX - drag.startX) * maxScroll / (trackWidth - thumbWidth));
              }}
              onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
            />
          </span>
        </span>
      )}
    </span>
  );
}
