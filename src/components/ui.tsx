import {cancelPortalExits,retainPortalExit,manageModalPortal,animatePortalEntry} from '../motion-system';
import {RangeInput} from './RangeInput';
import { resolveSelectPortalLayer } from './portal-layer';
// Shared presentational primitives used across the app's panels.
import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import {useDisclosurePresence, disclosureAttributes} from "./disclosure-motion";
import { Icon, iconNameForLegacyGlyph, isIconName } from "./icons";

export function Button({
  children,
  variant = "secondary",
  size = "md",
  loading = false,
  disabled = false,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "md" | "sm";
  loading?: boolean;
}) {
  return (
    <button className={clsx("btn", `btn-${variant}`, size === "sm" && "btn-sm", loading && "is-loading", className)}
      {...props} disabled={disabled || loading} aria-busy={loading ? true : props["aria-busy"]}>
      {children}
    </button>
  );
}

export function IconText({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  const normalizedIcon = typeof icon === "string"
    ? (() => {
        const iconName = isIconName(icon) ? icon : iconNameForLegacyGlyph(icon);
        return iconName ? <Icon name={iconName} /> : icon;
      })()
    : icon;
  return (
    <span className="icon-text">
      <span className="btn-icon" aria-hidden="true">{normalizedIcon}</span>
      <span>{children}</span>
    </span>
  );
}

export function AppPortal({ children, container }: { children: ReactNode; container?: Element }) {
  const portal=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{cancelPortalExits();const host=portal.current,release=manageModalPortal(host),stop=animatePortalEntry(host);return()=>{stop();retainPortalExit(host);release();};},[]);
  if (typeof document === "undefined") return <>{children}</>;
  return createPortal(<div ref={portal} data-studio-portal style={{display:"contents"}}>{children}</div>, container ?? document.body);
}

export type SelectMenuOption = { value: string; label: string; icon?: ReactNode; disabled?: boolean };

export function findTypeaheadOptionIndex(
  options: SelectMenuOption[],
  query: string,
  startIndex: number,
) {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle || options.length === 0) return -1;
  for (let offset = 1; offset <= options.length; offset += 1) {
    const index = (Math.max(-1, startIndex) + offset) % options.length;
    const option = options[index];
    if (!option.disabled && option.label.trim().toLocaleLowerCase().startsWith(needle)) return index;
  }
  return -1;
}

function optionText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(optionText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return optionText(node.props.children);
  return String(node);
}

function collectSelectOptions(children: ReactNode, inheritedDisabled = false): SelectMenuOption[] {
  const options: SelectMenuOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) {
      options.push(...collectSelectOptions((child.props as { children?: ReactNode }).children, inheritedDisabled));
      return;
    }
    if (child.type === "optgroup") {
      const props = child.props as { children?: ReactNode; disabled?: boolean };
      options.push(...collectSelectOptions(props.children, inheritedDisabled || Boolean(props.disabled)));
      return;
    }
    if (child.type !== "option") return;
    const props = (child as ReactElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>).props;
    const label = optionText(props.children).trim();
    options.push({
      value: String(props.value ?? label),
      label,
      disabled: inheritedDisabled || Boolean(props.disabled),
    });
  });
  return options;
}

export function SelectMenu({
  value,
  options,
  onChange,
  label,
  ariaLabel,
  ariaDescribedBy,
  className,
  disabled = false,
  defaultOpen = false,
  popoverClassName,
  minMenuWidth = 220,
  id,
}: {
  value: string;
  options: SelectMenuOption[];
  popoverClassName?: string;
  minMenuWidth?: number;
  onChange: (value: string) => void;
  label?: ReactNode;
  ariaLabel: string;
  ariaDescribedBy?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
  /** Deterministic open state for visual-regression captures; normal product use leaves this false. */
  defaultOpen?: boolean;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const generatedId = useId();
  const menuId = `${id ?? `select-menu-${generatedId.replace(/:/g, "")}`}-listbox`;
  const [open, setOpen] = useState(defaultOpen);
  const [portalContainer, setPortalContainer] = useState<Element>();
  const renderMenu = useDisclosurePresence(open, menuRef);
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState({ left: 0, top: 0, width: 220, maxHeight: 320, opensUp: false, bottom: 0, zIndex: 20000 });
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const firstEnabledIndex = options.findIndex((option) => !option.disabled);
  const pendingActiveIndexRef = useRef<number | null>(null);
  const typeaheadBufferRef = useRef("");
  const typeaheadResetRef = useRef<number | null>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    // Native modal dialogs make body portals inert; keep the menu in the active top layer.
    setPortalContainer(trigger.closest("dialog[open]") ?? undefined);
    const rect = trigger.getBoundingClientRect();
    const viewportGap = 8;
    const gap = 6;
    const width = Math.min(Math.max(rect.width, minMenuWidth), window.innerWidth - viewportGap * 2);
    const maxAllowed = Math.min(480, Math.max(320, Math.floor(window.innerHeight * 0.56)));
    const estimatedHeight = Math.min(maxAllowed, options.length * 44 + 8);
    const below = window.innerHeight - rect.bottom - viewportGap;
    const above = rect.top - viewportGap;
    const opensUp = below < Math.min(280, estimatedHeight) && above > below;
    const maxHeight = Math.max(132, Math.min(maxAllowed, opensUp ? above - gap : below - gap));
    const left = Math.min(Math.max(viewportGap, rect.left), window.innerWidth - width - viewportGap);
    const top = opensUp ? Math.max(viewportGap, rect.top - Math.min(estimatedHeight, maxHeight) - gap) : rect.bottom + gap;
    setPosition({ left, top, width, maxHeight, opensUp, bottom: window.innerHeight - rect.top + gap, zIndex: resolveSelectPortalLayer(trigger) });
  }, [options.length, minMenuWidth]);


  useLayoutEffect(() => {
    if (open && renderMenu) updatePosition();
  }, [open, renderMenu, updatePosition]);

  useEffect(() => {
    if (!open || !renderMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
      }
    };
    const onViewportChange = () => updatePosition();
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open, renderMenu, updatePosition]);


  useEffect(() => {
    if (!open || !renderMenu) return;
    const nextIndex = pendingActiveIndexRef.current ?? (selectedIndex >= 0 ? selectedIndex : firstEnabledIndex);
    pendingActiveIndexRef.current = null;
    if (nextIndex < 0) return;
    setActiveIndex(nextIndex);
    const frame = requestAnimationFrame(() => {
      const option = menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=option]")[nextIndex];
      option?.focus();
      option?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [firstEnabledIndex, open, renderMenu, selectedIndex]);

  useEffect(() => () => {
    if (typeaheadResetRef.current != null) window.clearTimeout(typeaheadResetRef.current);
  }, []);

  const enabledIndexes = useMemo(
    () => options.map((option, index) => option.disabled ? -1 : index).filter((index) => index >= 0),
    [options],
  );
  const move = (direction: 1 | -1) => {
    if (!enabledIndexes.length) return;
    const current = Math.max(0, enabledIndexes.indexOf(activeIndex));
    const next = enabledIndexes[(current + direction + enabledIndexes.length) % enabledIndexes.length];
    setActiveIndex(next);
    menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=option]")[next]?.focus();
  };
  const choose = (option: SelectMenuOption) => {
    if (option.disabled) return;
    onChange(option.value);
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };
  const typeahead = (key: string, openAfterMatch: boolean) => {
    const normalizedKey = key.toLocaleLowerCase();
    const previous = typeaheadBufferRef.current;
    const repeatedKey = previous.length > 0 && [...previous].every((character) => character === normalizedKey);
    let query = repeatedKey ? normalizedKey : `${previous}${normalizedKey}`;
    let nextIndex = findTypeaheadOptionIndex(options, query, activeIndex);
    if (nextIndex < 0 && query.length > 1) {
      query = normalizedKey;
      nextIndex = findTypeaheadOptionIndex(options, query, activeIndex);
    }
    typeaheadBufferRef.current = query;
    if (typeaheadResetRef.current != null) window.clearTimeout(typeaheadResetRef.current);
    typeaheadResetRef.current = window.setTimeout(() => { typeaheadBufferRef.current = ""; }, 700);
    if (nextIndex < 0) return;
    setActiveIndex(nextIndex);
    if (openAfterMatch && !open) {
      updatePosition();
      pendingActiveIndexRef.current = nextIndex;
      setOpen(true);
      return;
    }
    const option = menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=option]")[nextIndex];
    option?.focus();
    option?.scrollIntoView({ block: "nearest" });
  };
  const accessibleLabel = selected?.label ? `${ariaLabel}: ${selected.label}` : ariaLabel;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={clsx("select-menu-trigger", className)}
        aria-label={accessibleLabel}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={disabled}
        onClick={() => {
          if (open) {
            setOpen(false);
            requestAnimationFrame(() => triggerRef.current?.focus());
          } else {
            updatePosition();
            setOpen(true);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            return;
          }
          if (event.key === "Tab" && open) {
            setOpen(false);
            return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            updatePosition();
            setOpen(true);
          } else if (event.key.length === 1 && event.key !== " " && !event.altKey && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            typeahead(event.key, true);
          }
        }}
      >
        {label != null && <span className="select-menu-label">{label}</span>}
        {selected?.icon && <span className="select-menu-option-icon" aria-hidden="true">{selected.icon}</span>}
        <strong className="select-menu-value">{selected?.label ?? ""}</strong>
        <Icon name="chevronDown" className={clsx("select-menu-chevron", open && "open")} />
      </button>
      {renderMenu && <AppPortal container={portalContainer}><div
        ref={menuRef}
        id={menuId}
        className={clsx("select-menu-popover disclosure-popover", popoverClassName)}
        {...disclosureAttributes(open)}
        role={open ? "listbox" : undefined}
        aria-label={ariaLabel}
        style={{ left: position.left, top: position.opensUp ? undefined : position.top, bottom: position.opensUp ? position.bottom : undefined, width: position.width, maxHeight: position.maxHeight, zIndex: position.zIndex }}
        onKeyDown={(event) => {
          if (event.key === "Tab") {
            triggerRef.current?.focus({preventScroll: true});
            setOpen(false);
          }
          else if (event.key === "ArrowDown") { event.preventDefault(); move(1); }
          else if (event.key === "ArrowUp") { event.preventDefault(); move(-1); }
          else if (event.key === "Home") {
            event.preventDefault();
            const next = enabledIndexes[0] ?? 0;
            setActiveIndex(next);
            menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=option]")[next]?.focus();
          }
          else if (event.key === "End") {
            event.preventDefault();
            const next = enabledIndexes.at(-1) ?? 0;
            setActiveIndex(next);
            menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=option]")[next]?.focus();
          }
          else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); triggerRef.current?.focus(); }
          else if (event.key.length === 1 && event.key !== " " && !event.altKey && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            typeahead(event.key, false);
          }
        }}
      >
        <div className="disclosure-options">{options.map((option, index) => <button
          key={option.value}
          type="button"
          role="option"
          aria-selected={option.value === value}
          className={clsx("select-menu-option", option.value === value && "selected")}
          disabled={option.disabled}
          tabIndex={index === activeIndex ? 0 : -1}
          onFocus={() => setActiveIndex(index)}
          onClick={() => choose(option)}
        >
          <span className="select-menu-option-content">{option.icon && <span className="select-menu-option-icon" aria-hidden="true">{option.icon}</span>}<span>{option.label}</span></span>
          {option.value === value && <Icon name="check" />}
        </button>)}</div>
      </div></AppPortal>}
    </>
  );
}

/**
 * Migration adapter for former native selects. It intentionally renders the
 * shared SelectMenu and only preserves the familiar option/onChange authoring
 * shape, so feature panels cannot silently fall back to browser-native UI.
 */
export function SelectMenuCompat({
  value,
  defaultValue,
  children,
  onChange,
  disabled,
  className,
  popoverClassName,
  name,
  title,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "defaultValue" | "multiple" | "size"> & {
  value?: string | number;
  defaultValue?: string | number;
  popoverClassName?: string;
}) {
  const options = useMemo(() => collectSelectOptions(children), [children]);
  const triggerId = useId();
  const [inferredLabel, setInferredLabel] = useState("");
  const [uncontrolledValue, setUncontrolledValue] = useState(
    () => String(defaultValue ?? options[0]?.value ?? ""),
  );
  const selectedValue = value == null ? uncontrolledValue : String(value);
  useLayoutEffect(() => {
    if (ariaLabel || title || name || typeof document === "undefined") return;
    const trigger = document.getElementById(triggerId);
    const field = trigger?.closest("label");
    const fieldLabel = field
      ? Array.from(field.children).find((element) => element.tagName === "SPAN")?.textContent?.trim()
      : "";
    if (fieldLabel) setInferredLabel((current) => current === fieldLabel ? current : fieldLabel);
  }, [ariaLabel, children, name, title, triggerId]);
  const resolvedLabel = ariaLabel || title || name || inferredLabel || "Select option";

  const commit = (nextValue: string) => {
    if (value == null) setUncontrolledValue(nextValue);
    if (!onChange) return;
    const target = { value: nextValue } as EventTarget & HTMLSelectElement;
    onChange({ target, currentTarget: target } as ChangeEvent<HTMLSelectElement>);
  };

  return (
    <SelectMenu
      value={selectedValue}
      options={options}
      onChange={commit}
      ariaLabel={resolvedLabel}
      ariaDescribedBy={ariaDescribedBy}
      id={triggerId}
      className={clsx("select-menu-compat", className)}
      popoverClassName={popoverClassName}
      disabled={disabled}
    />
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description: string;
}) {
  return (
    <label className="toggle-card">
      <span className="toggle-copy">
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <span className={clsx("toggle", checked && "toggle-on")}>
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span />
      </span>
    </label>
  );
}

export function SecretInput({
  label,
  showLabel = "Show",
  hideLabel = "Hide",
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: ReactNode;
  showLabel?: string;
  hideLabel?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label className={clsx("field", className)}>
      <span>{label}</span>
      <span className="secret-field">
        <input type={visible ? "text" : "password"} {...props} />
        <button
          type="button"
          className="secret-field-toggle"
          aria-label={visible ? hideLabel : showLabel}
          onClick={() => setVisible((value) => !value)}
        >
          <Icon name={visible ? "eye" : "eyeOff"} />
        </button>
      </span>
    </label>
  );
}

export function NumberInput({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled = false,
}: {
  disabled?: boolean;
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <CommittedNumberInput
      disabled={disabled}
      label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      normalize={(next) => Math.min(max ?? next, Math.max(min ?? next, next))}
      onCommit={onChange}
    />
  );
}

/**
 * Numeric field that keeps a local text draft and only commits after the user
 * has finished typing (blur or Enter).  This avoids turning `1024` into `64`
 * as soon as the first `1` is entered when a normalizer snaps to 64-pixel
 * generation blocks.
 */
export function CommittedNumberInput({
  label,
  value,
  min,
  max,
  step = 1,
  normalize = (next) => next,
  onCommit,
  disabled = false,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  normalize?: (value: number) => number;
  onCommit: (value: number) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));

  const cancelEdit = useRef(false);

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(draft);
    const next = !cancelEdit.current && draft.trim() && Number.isFinite(parsed) ? normalize(parsed) : value;
    cancelEdit.current = false;
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };

  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        value={draft}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            cancelEdit.current = true;
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

export function SliderInput({
  label,
  value,
  min,
  max,
  step,
  editable = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  editable?: boolean;
  onChange: (value: number) => void;
}) {
  const range = (
    <RangeInput aria-label={label} value={value} min={min} max={max} step={step}
      onChange={(event) => onChange(Number(event.target.value))} />
  );
  if (editable) {
    return (
      <div className="slider-field slider-field-editable">
        <CommittedNumberInput label={label} value={value} min={min} max={max} step={step}
          normalize={(next) => {
            const bounded = Math.min(max, Math.max(min, next));
            return Number((min + Math.round((bounded - min) / step) * step).toFixed(10));
          }}
          onCommit={onChange} />
        {range}
      </div>
    );
  }
  return (
    <label className="slider-field">
      <span>{label}<strong>{value}</strong></span>
      {range}
    </label>
  );
}
