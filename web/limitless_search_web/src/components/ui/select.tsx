"use client";

import { Children, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

type Option = { value: string; label: ReactNode; text: string; disabled: boolean; group?: string };
type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onChange" | "value" | "defaultValue" | "type"> & {
  children: ReactNode;
  value?: string | number;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  required?: boolean;
};

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return Children.toArray(node).map(textOf).join("");
}

function optionsOf(children: ReactNode, group?: string, groupDisabled = false): Option[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<{ children?: ReactNode; value?: string | number; label?: string; disabled?: boolean }>(child)) return [];
    if (child.type === "option") return [{ value: String(child.props.value ?? textOf(child.props.children)), label: child.props.children, text: textOf(child.props.children), disabled: groupDisabled || !!child.props.disabled, group }];
    return optionsOf(child.props.children, child.type === "optgroup" ? child.props.label : group, groupDisabled || !!child.props.disabled);
  });
}

/** Styled selection with keyboard navigation and a popup that stays inside modal dialogs. */
export function Select({ children, value, defaultValue, onValueChange, className = "", disabled, name, required, id, onKeyDown, onClick, ...props }: Props) {
  const generated = useId(), triggerId = id ?? `select-${generated}`, menuId = `select-options-${generated}`;
  const options = useMemo(() => optionsOf(children), [children]);
  const [localValue, setLocalValue] = useState(String(defaultValue ?? options[0]?.value ?? ""));
  const selectedValue = String(value ?? localValue), selectedIndex = options.findIndex(option => option.value === selectedValue);
  const selected = options[selectedIndex];
  const [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number; width: number; maxHeight: number }>();
  const trigger = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const typeahead = useRef({ query: "", time: 0 });
  const firstEnabled = options.findIndex(option => !option.disabled);
  const activeId = open && options[active] ? `${menuId}-${active}` : undefined;

  if (open && disabled) setOpen(false);

  const place = useCallback(() => {
    if (!trigger.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 180), window.innerWidth - 24);
    const below = window.innerHeight - rect.bottom - 16, above = rect.top - 16;
    const desired = Math.min(320, options.length * 40 + 12);
    const upward = below < Math.min(desired, 160) && above > below;
    const maxHeight = Math.max(80, Math.min(320, upward ? above : below));
    setPosition({ width, left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)), top: upward ? Math.max(12, rect.top - Math.min(desired, maxHeight) - 6) : rect.bottom + 6, maxHeight });
  }, [options.length]);

  const show = (last = false) => {
    if (disabled || firstEnabled < 0 || !trigger.current) return;
    setContainer(trigger.current.closest("dialog") ?? document.body);
    place();
    setActive(selectedIndex >= 0 && !options[selectedIndex].disabled ? selectedIndex : last ? options.findLastIndex(option => !option.disabled) : firstEnabled);
    setOpen(true);
  };
  const commit = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
    setLocalValue(option.value);
    if (option.value !== selectedValue) onValueChange?.(option.value);
  };
  const move = (direction: number) => {
    for (let next = active + direction; next >= 0 && next < options.length; next += direction) {
      if (!options[next].disabled) { setActive(next); return; }
    }
  };

  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const resize = new ResizeObserver(place);
    resize.observe(trigger.current);
    const outside = (event: PointerEvent) => {
      if (!trigger.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const scroll = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) place();
    };
    window.addEventListener("resize", place);
    document.addEventListener("scroll", scroll, true);
    document.addEventListener("pointerdown", outside, true);
    return () => { resize.disconnect(); window.removeEventListener("resize", place); document.removeEventListener("scroll", scroll, true); document.removeEventListener("pointerdown", outside, true); };
  }, [open, place]);

  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>(`[data-option-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, position?.width]);

  return <span className="app-select">
    {name && <input type="hidden" name={name} value={selectedValue} form={props.form} />}
    <button {...props} id={triggerId} ref={trigger} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? menuId : undefined} aria-activedescendant={activeId} aria-required={required || undefined} disabled={disabled} className={`app-select-trigger ${className}`} onClick={event => { onClick?.(event); if (!event.defaultPrevented) { if (open) setOpen(false); else show(); } }} onBlur={event => { if (!menu.current?.contains(event.relatedTarget as Node)) setOpen(false); }} onKeyDown={event => {
      onKeyDown?.(event);
      if (event.defaultPrevented) return;
      if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); return; }
      if (event.key === "Tab") { setOpen(false); return; }
      if (["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        if (!open) { show(event.key === "End"); return; }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") move(event.key === "ArrowDown" ? 1 : -1);
        else if (event.key === "Home") setActive(firstEnabled);
        else if (event.key === "End") setActive(options.findLastIndex(option => !option.disabled));
        else commit(active);
        return;
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        const now = Date.now();
        const query = (now - typeahead.current.time < 700 ? typeahead.current.query : "") + event.key.toLocaleLowerCase();
        typeahead.current = { query, time: now };
        const found = options.findIndex(option => !option.disabled && option.text.toLocaleLowerCase().startsWith(query));
        if (found >= 0) { show(); setActive(found); }
      }
    }}>
      <span className="app-select-value">{selected?.label ?? selectedValue}</span><ChevronDown className="app-select-chevron" size={15} aria-hidden="true" />
    </button>
    {open && container && position && createPortal(<div ref={menu} id={menuId} role="listbox" aria-label={props["aria-label"]} aria-labelledby={props["aria-label"] ? undefined : triggerId} className="app-select-menu" style={position}>
      {options.map((option, index) => <div key={`${option.value}-${index}`}>
        {option.group && option.group !== options[index - 1]?.group && <div className="app-select-group" role="presentation">{option.group}</div>}
        <button type="button" role="option" id={`${menuId}-${index}`} aria-selected={option.value === selectedValue} aria-disabled={option.disabled || undefined} disabled={option.disabled} tabIndex={-1} data-option-index={index} data-highlighted={index === active || undefined} className="app-select-option" onPointerDown={event => event.preventDefault()} onPointerMove={() => { if (!option.disabled) setActive(index); }} onClick={() => commit(index)}><span>{option.label}</span>{option.value === selectedValue && <Check size={15} aria-hidden="true" />}</button>
      </div>)}
    </div>, container)}
  </span>;
}
