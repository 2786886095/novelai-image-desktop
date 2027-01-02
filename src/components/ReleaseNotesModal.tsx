import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  releaseNotesLabels,
  splitInlineCode,
  type ParsedReleaseNotes,
} from "../release-notes";
import { Icon } from "./icons";
import { AppPortal } from "./ui";

function RichReleaseText({ text }: { text: string }) {
  const segments = splitInlineCode(text);
  return (
    <>
      {segments.map((segment, index) =>
        segment.code
          ? <code key={index} className="release-notes-code">{segment.text}</code>
          : <span key={index}>{segment.text}</span>,
      )}
    </>
  );
}

export function ReleaseNotesModal({
  notes,
  language,
  onAcknowledge,
}: {
  notes: ParsedReleaseNotes;
  language: unknown;
  onAcknowledge: () => void;
}) {
  const text = releaseNotesLabels(language);
  const titleId = useId();
  const ackButtonRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);

  const syncScrollCue = useCallback(() => {
    const el = bodyRef.current;
    if (!el) return;
    const more = el.scrollHeight - el.clientHeight - el.scrollTop > 8;
    setHasMoreBelow((prev) => (prev === more ? prev : more));
  }, []);

  useEffect(() => {
    ackButtonRef.current?.focus?.({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    syncScrollCue();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(syncScrollCue);
    observer?.observe(el);
    window.addEventListener("resize", syncScrollCue);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", syncScrollCue);
    };
  }, [notes, syncScrollCue]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      onAcknowledge();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onAcknowledge]);

  const subtitle = text.subtitle.replace("{version}", notes.version);

  return (
    <AppPortal>
      <div className="modal-backdrop release-notes-backdrop" onClick={onAcknowledge}>
        <section
          className="modal release-notes-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(event) => event.stopPropagation()}
        >
          <header className="release-notes-header">
            <div className="release-notes-title-group">
              <span className="release-notes-icon" aria-hidden="true">
                <Icon name="sparkles" />
              </span>
              <div className="release-notes-heading">
                <div className="release-notes-title-row">
                  <h2 id={titleId}>{text.title}</h2>
                  {notes.version && (
                    <span className="release-notes-version">v{notes.version}</span>
                  )}
                </div>
                <small>{subtitle}</small>
              </div>
            </div>
            <button
              type="button"
              className="release-notes-close"
              aria-label={text.close}
              title={text.close}
              onClick={onAcknowledge}
            >
              <Icon name="close" />
            </button>
          </header>

          <div className="release-notes-body-shell" data-has-more={hasMoreBelow ? "true" : undefined}>
            <div
              ref={bodyRef}
              className="release-notes-body"
              tabIndex={0}
              aria-label={text.title}
              onScroll={syncScrollCue}
            >
              {notes.headline && (
                <p className="release-notes-headline">
                  <RichReleaseText text={notes.headline} />
                </p>
              )}
              {notes.items.length > 0 ? (
                <ul className="release-notes-list">
                  {notes.items.map((item, index) => (
                    <li key={`${item.title}-${index}`} className="release-notes-item">
                      <span className="release-notes-dot" aria-hidden="true" />
                      <div className="release-notes-item-copy">
                        {item.title && (
                          <strong>
                            <RichReleaseText text={item.title} />
                          </strong>
                        )}
                        {item.detail && (
                          <p>
                            <RichReleaseText text={item.detail} />
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="release-notes-empty">{text.empty}</p>
              )}
            </div>
          </div>

          <footer className="release-notes-footer">
            <small className="release-notes-reopen-hint">{text.reopenHint}</small>
            <button
              ref={ackButtonRef}
              type="button"
              className="btn btn-primary release-notes-ack-btn"
              onClick={onAcknowledge}
            >
              {text.ack}
            </button>
          </footer>
        </section>
      </div>
    </AppPortal>
  );
}
