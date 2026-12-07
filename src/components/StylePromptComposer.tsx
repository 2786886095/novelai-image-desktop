import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { Icon } from "./icons";
import {
  DEFAULT_STYLE_WEIGHT_STEP,
  adjustStyleSegmentWeight,
  adjustStyleSubItemWeight,
  formatStyleWeight,
  parseStylePromptSegments,
  removeStylePromptSegment,
  removeStyleSubItem,
  styleComposerCopy,
  type StylePromptSegment,
} from "../style-prompt-segments";
import type { StylePromptPreset } from "../types";

/**
 * Only intercepts wheel scrolling when `active` is true (user clicked to select
 * this item for weight editing). When inactive, wheel events scroll normally.
 */
function WheelWeightSlot({
  active,
  onDelta,
  title,
  className,
  children,
}: {
  active: boolean;
  onDelta: (delta: number) => void;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onDeltaRef = useRef(onDelta);
  onDeltaRef.current = onDelta;

  useEffect(() => {
    const node = ref.current;
    if (!node || !active) return;
    const handleWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 1) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? 0.1 : DEFAULT_STYLE_WEIGHT_STEP;
      const direction = event.deltaY < 0 ? 1 : -1;
      onDeltaRef.current(direction * step);
    };
    node.addEventListener("wheel", handleWheel, { passive: false });
    return () => node.removeEventListener("wheel", handleWheel);
  }, [active]);

  return (
    <div ref={ref} className={className} title={title}>
      {children}
    </div>
  );
}

export const StylePromptComposer = memo(function StylePromptComposer({
  value,
  presets,
  segments: providedSegments,
  language,
  ariaLabel,
  onChange,
}: {
  value: string;
  presets: readonly StylePromptPreset[];
  segments?: readonly StylePromptSegment[];
  language: unknown;
  ariaLabel: string;
  onChange: (next: string) => void;
}) {
  const ui = useMemo(() => styleComposerCopy(language), [language]);
  const computedSegments = useMemo(
    () => (providedSegments ? providedSegments : parseStylePromptSegments(value, presets)),
    [providedSegments, value, presets],
  );
  const segments = computedSegments;
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [looseExpanded, setLooseExpanded] = useState(false);
  const [activeWheelKey, setActiveWheelKey] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Clicking outside or pressing Escape exits wheel-weight selection cleanly.
  useEffect(() => {
    if (!activeWheelKey) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setActiveWheelKey(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveWheelKey(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [activeWheelKey]);

  if (segments.length === 0) return null;

  const hasMultiChildGroup = segments.some((segment) => segment.children.length > 1 || Boolean(segment.preset));
  const shouldFoldLoose = !hasMultiChildGroup && segments.length > 2;

  const segmentKey = (segment: StylePromptSegment, index: number) =>
    segment.preset ? `preset:${segment.preset.id}:${index}` : `seg:${index}`;

  const toggleExpand = (key: string) => {
    setExpandedKeys((current) => ({ ...current, [key]: !current[key] }));
  };

  const toggleWheelSelect = (key: string) => {
    setActiveWheelKey((current) => (current === key ? null : key));
  };

  if (shouldFoldLoose && !looseExpanded) {
    return (
      <div ref={rootRef} className="style-segments-bar is-folded" role="region" aria-label={ariaLabel}>
        <button
          type="button"
          className="style-segments-fold-trigger"
          aria-expanded={false}
          onClick={() => setLooseExpanded(true)}
        >
          <span className="style-segment-visual" aria-hidden="true">
            <Icon name="palette" />
          </span>
          <span className="style-segments-fold-copy">
            <strong>{ui.expandAllArtists.replace("{count}", String(segments.length))}</strong>
            <small>{segments.slice(0, 3).map((s) => s.label).join(", ")}{segments.length > 3 ? "…" : ""}</small>
          </span>
          <Icon name="chevronDown" />
        </button>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="style-segments-bar" role="list" aria-label={ariaLabel}>
      {shouldFoldLoose && (
        <div className="style-segments-loose-header">
          <small>{ui.artistCount.replace("{count}", String(segments.length))}</small>
          <button
            type="button"
            className="style-segments-collapse-btn"
            aria-expanded={true}
            onClick={() => {
              setLooseExpanded(false);
              setActiveWheelKey(null);
            }}
          >
            {ui.collapseAllArtists}
            <Icon name="chevronDown" className="is-open" />
          </button>
        </div>
      )}
      {segments.map((segment, segIndex) => {
        const key = segmentKey(segment, segIndex);
        const wheelKey = `seg:${key}`;
        const wheelActive = activeWheelKey === wheelKey;
        const canExpand = segment.children.length > 1;
        const expanded = canExpand && Boolean(expandedKeys[key]);
        return (
          <div
            key={key}
            role="listitem"
            className={clsx(
              "style-segment-card",
              segment.preset && "is-preset",
              expanded && "is-expanded",
              wheelActive && "is-wheel-selected",
            )}
          >
            <WheelWeightSlot
              active={wheelActive}
              className="style-segment-row"
              title={wheelActive ? ui.wheelHint : segment.raw}
              onDelta={(delta) => onChange(adjustStyleSegmentWeight(value, segIndex, delta, presets))}
            >
              {canExpand ? (
                <button
                  type="button"
                  className="style-segment-main-trigger"
                  aria-expanded={expanded}
                  title={expanded ? ui.collapse : ui.expand}
                  onClick={() => toggleExpand(key)}
                >
                  <span className="style-segment-visual" aria-hidden="true">
                    {segment.coverUrl ? (
                      <img src={segment.coverUrl} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <Icon name={segment.isArtistTag ? "palette" : "sparkles"} />
                    )}
                  </span>
                  <strong className="style-segment-name">{segment.label}</strong>
                  <span className="style-segment-subcount">
                    {ui.artistCount.replace("{count}", String(segment.children.length))}
                  </span>
                  <Icon name="chevronDown" className={clsx("style-segment-chevron", expanded && "is-open")} />
                </button>
              ) : (
                <button
                  type="button"
                  className="style-segment-main-trigger is-select-only"
                  aria-pressed={wheelActive}
                  title={ui.wheelHint}
                  onClick={() => toggleWheelSelect(wheelKey)}
                >
                  <span className="style-segment-visual" aria-hidden="true">
                    {segment.coverUrl ? (
                      <img src={segment.coverUrl} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <Icon name={segment.isArtistTag ? "palette" : "sparkles"} />
                    )}
                  </span>
                  <strong className="style-segment-name">{segment.label}</strong>
                </button>
              )}
              <span className="style-segment-controls">
                <button
                  type="button"
                  className={clsx(
                    "style-segment-weight-pill",
                    segment.weight !== null && "is-active",
                    wheelActive && "is-selected",
                  )}
                  aria-pressed={wheelActive}
                  title={ui.wheelHint}
                  onClick={() => toggleWheelSelect(wheelKey)}
                >
                  {segment.weight !== null ? `${formatStyleWeight(segment.weight)}×` : "1×"}
                </button>
                <button
                  type="button"
                  className="style-segment-ctrl"
                  title={ui.weightDown}
                  aria-label={`${ui.weightDown}: ${segment.label}`}
                  onClick={() => onChange(adjustStyleSegmentWeight(value, segIndex, -DEFAULT_STYLE_WEIGHT_STEP, presets))}
                >
                  <Icon name="minus" />
                </button>
                <button
                  type="button"
                  className="style-segment-ctrl"
                  title={ui.weightUp}
                  aria-label={`${ui.weightUp}: ${segment.label}`}
                  onClick={() => onChange(adjustStyleSegmentWeight(value, segIndex, DEFAULT_STYLE_WEIGHT_STEP, presets))}
                >
                  <Icon name="plus" />
                </button>
                <button
                  type="button"
                  className="style-segment-ctrl is-remove"
                  title={ui.removeSegment}
                  aria-label={`${ui.removeSegment}: ${segment.label}`}
                  onClick={() => {
                    if (activeWheelKey?.startsWith(`child:${key}:`) || activeWheelKey === wheelKey) {
                      setActiveWheelKey(null);
                    }
                    onChange(removeStylePromptSegment(value, segIndex, presets));
                  }}
                >
                  <Icon name="close" />
                </button>
              </span>
            </WheelWeightSlot>

            {expanded && (
              <div className="style-segment-children" role="list" aria-label={segment.label}>
                {segment.children.map((child, subIndex) => {
                  const childWheelKey = `child:${key}:${subIndex}`;
                  const childWheelActive = activeWheelKey === childWheelKey;
                  const effectiveWeight = segment.outerWrapped
                    ? Math.round((child.weight ?? 1) * (segment.weight ?? 1) * 100) / 100
                    : child.weight;
                  const showWeight = effectiveWeight !== null && Math.abs(effectiveWeight - 1) >= 0.001
                    ? `${formatStyleWeight(effectiveWeight)}×`
                    : "1×";
                  return (
                    <WheelWeightSlot
                      key={`${key}:child:${subIndex}:${child.label}`}
                      active={childWheelActive}
                      className={clsx("style-segment-child-row", childWheelActive && "is-wheel-selected")}
                      title={childWheelActive ? ui.wheelHint : child.raw}
                      onDelta={(delta) => onChange(adjustStyleSubItemWeight(value, segIndex, subIndex, delta, presets))}
                    >
                      <button
                        type="button"
                        role="listitem"
                        className="style-segment-child-trigger"
                        aria-pressed={childWheelActive}
                        title={ui.wheelHint}
                        onClick={() => toggleWheelSelect(childWheelKey)}
                      >
                        <span className="style-segment-child-name">{child.label}</span>
                      </button>
                      <span className="style-segment-controls">
                        <button
                          type="button"
                          className={clsx(
                            "style-segment-weight-pill",
                            showWeight !== "1×" && "is-active",
                            childWheelActive && "is-selected",
                          )}
                          aria-pressed={childWheelActive}
                          title={ui.wheelHint}
                          onClick={() => toggleWheelSelect(childWheelKey)}
                        >
                          {showWeight}
                        </button>
                        <button
                          type="button"
                          className="style-segment-ctrl"
                          title={ui.weightDown}
                          aria-label={`${ui.weightDown}: ${child.label}`}
                          onClick={() => onChange(adjustStyleSubItemWeight(value, segIndex, subIndex, -DEFAULT_STYLE_WEIGHT_STEP, presets))}
                        >
                          <Icon name="minus" />
                        </button>
                        <button
                          type="button"
                          className="style-segment-ctrl"
                          title={ui.weightUp}
                          aria-label={`${ui.weightUp}: ${child.label}`}
                          onClick={() => onChange(adjustStyleSubItemWeight(value, segIndex, subIndex, DEFAULT_STYLE_WEIGHT_STEP, presets))}
                        >
                          <Icon name="plus" />
                        </button>
                        <button
                          type="button"
                          className="style-segment-ctrl is-remove"
                          title={ui.removeSubItem}
                          aria-label={`${ui.removeSubItem}: ${child.label}`}
                          onClick={() => {
                            if (activeWheelKey === childWheelKey) setActiveWheelKey(null);
                            onChange(removeStyleSubItem(value, segIndex, subIndex, presets));
                          }}
                        >
                          <Icon name="close" />
                        </button>
                      </span>
                    </WheelWeightSlot>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
});
