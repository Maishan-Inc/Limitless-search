"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mangaReaderCopy } from "@/lib/manga-reader-i18n";

export function ReaderDialog({ title, close, children, className = "", descriptionId, fallbackFocusId, brand }: { title: string; close: () => void; children: ReactNode; className?: string; descriptionId?: string; fallbackFocusId?: string; brand?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { language } = useLanguage();
  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.showModal();
    element.querySelector<HTMLElement>("[data-dialog-initial-focus]")?.focus();
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { element.close(); document.body.style.overflow = bodyOverflow; const target = previous?.isConnected && !previous.matches(":disabled") ? previous : fallbackFocusId ? document.getElementById(fallbackFocusId) : null; target?.focus({ preventScroll: true }); };
  }, [fallbackFocusId]);
  return <dialog ref={dialog} className={`manga-reader-dialog ${className}`} aria-labelledby={titleId} aria-describedby={descriptionId} onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => {
    if (event.key !== "Tab") return;
    const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')].filter(element => element.tabIndex >= 0 && !element.matches(":disabled") && element.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1);
    if (!first) { event.preventDefault(); event.currentTarget.focus(); }
    else if (event.shiftKey && (document.activeElement === first || !event.currentTarget.contains(document.activeElement))) { event.preventDefault(); last!.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !event.currentTarget.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
  }} onClick={event => { if (event.target === dialog.current) { const r = dialog.current.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close(); } }}>
    <div className="manga-reader-dialog-heading">{brand}<h2 id={titleId}>{title}</h2><button type="button" className="manga-button" aria-label={mangaReaderCopy[language].close} onClick={close}><X aria-hidden="true" size={18} /></button></div><div className="manga-reader-dialog-body">{children}</div>
  </dialog>;
}
