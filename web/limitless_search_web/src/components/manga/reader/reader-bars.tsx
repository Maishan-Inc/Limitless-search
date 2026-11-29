"use client";

import { useCallback, useEffect, useReducer, useRef, useState, type PointerEvent, type CSSProperties, type ReactNode } from "react";
import { LockKeyhole, LockKeyholeOpen, Settings } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mangaNavigationCopy } from "@/lib/manga-navigation-i18n";
import { mangaReaderCopy } from "@/lib/manga-reader-i18n";
import { INITIAL_READER_CONTROLS, readerControlsReducer, ReaderTapTracker, type ReaderControls } from "@/lib/manga/reader-controls";

export function useReaderControls() {
  const [controls, dispatch] = useReducer(readerControlsReducer, INITIAL_READER_CONTROLS);
  const onTap = useCallback(() => dispatch({ type: "tap", now: Date.now() }), []);
  const onLock = () => dispatch({ type: "lock", now: Date.now() });
  const onReadingGesture = useCallback(() => dispatch({ type: "gesture" }), []);
  useEffect(() => {
    const deadline = controls.hideLockAt;
    if (deadline === null) return;
    const timer = setTimeout(() => dispatch({ type: "timeout", deadline }), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [controls.hideLockAt]);
  const tracker = useRef(new ReaderTapTracker());
  const pointer = (e: PointerEvent) => ({
    id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, primary: e.isPrimary, button: e.button,
    scrollX: window.scrollX, scrollY: (e.target as Element).closest(".novel-reader-scroll")?.scrollTop ?? window.scrollY,
  });
  const surface = {
    onPointerDown(e: PointerEvent) {
      if ((e.target as Element).closest("button,a,input,select,textarea,dialog,[role=toolbar]")) { tracker.current.cancel(); return; }
      tracker.current.begin(pointer(e));
    },
    onPointerMove(e: PointerEvent) { if (tracker.current.move(pointer(e))) onReadingGesture(); },
    onPointerCancel() { tracker.current.cancel(); onReadingGesture(); },
    onPointerUp(e: PointerEvent) {
      if (tracker.current.finish(pointer(e)) && !window.getSelection()?.toString()) onTap();
    },
  };
  return { controls, onTap, onLock, onReadingGesture, surface };
}

export function ReaderTopBar({ visible, source, title, chapter, label, leading, children }: {
  visible: boolean; source: string; title: string; chapter: string; label: string; leading: ReactNode; children: ReactNode;
}) {
  return <div className="manga-reader-gui-top" inert={!visible} aria-hidden={!visible}>
    <div className="manga-reader-toolbar" role="toolbar" aria-label={label}>
      <div className="reader-leading">{leading}</div>
      <header className="manga-reader-heading">
        <div><span className="manga-eyebrow">{source}</span><h1 title={title}>{title}</h1></div>
        <h2 title={chapter}>{chapter}</h2>
      </header>
      <div className="reader-trailing">{children}</div>
    </div>
  </div>;
}

export function ReaderBottomBar({ controls, onLock, canLock = true, progress, previewProgress, percent, position, max, disabled, seekLabel, onSeek, onSettings }: {
  controls: ReaderControls; canLock?: boolean; onLock: () => void; progress: string; percent: number; position: number; max: number;
  disabled: boolean; seekLabel: string; previewProgress?: (page: number) => string; onSeek: (value: number) => void; onSettings: () => void;
}) {
  const { language } = useLanguage();
  const copy = mangaReaderCopy[language], navigation = mangaNavigationCopy[language];
  const lockLabel = controls.locked ? navigation.unlock : navigation.lock;
  const [preview, setPreview] = useState<number | null>(null);
  const dragging = useRef(false);
  const value = preview ?? position;
  const label = preview !== null && previewProgress ? previewProgress(Math.round(preview)) : progress;
  const fill = previewProgress && max > 0 ? value / max * 100 : percent;
  const cancelDrag = () => { dragging.current = false; setPreview(null); };
  return <>
    <div className="manga-reader-bottom-bar" inert={!controls.visible} aria-hidden={!controls.visible}>
      <div className="manga-reader-bottom-inner">
        <p className="manga-reader-progress" aria-live="off">{label}</p>
        <input className="manga-reader-seek" type="range" min={0} max={max} step={previewProgress ? "any" : 1} value={value} aria-label={seekLabel}
          aria-valuetext={label} disabled={disabled || max === 0} style={{ "--reader-progress": `${fill}%` } as CSSProperties}
          onKeyDown={event => {
            if (!previewProgress || event.altKey || event.metaKey || event.ctrlKey) return;
            const jumps: Record<string, number> = {
              ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10,
            };
            if (!(event.key in jumps) && event.key !== "Home" && event.key !== "End") return;
            event.preventDefault();
            const page = event.key === "Home" ? 0 : event.key === "End" ? max : Math.floor(position) + jumps[event.key];
            onSeek(Math.max(0, Math.min(max, page)));
          }}
          onPointerDown={event => {
            if (!previewProgress || !event.isPrimary || event.button !== 0) return;
            dragging.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onChange={event => {
            const target = event.currentTarget.valueAsNumber;
            if (dragging.current) setPreview(target); else onSeek(Math.round(target));
          }}
          onPointerUp={event => {
            if (dragging.current) onSeek(Math.round(event.currentTarget.valueAsNumber));
            cancelDrag();
          }}
          onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag} onBlur={cancelDrag} />
        <button type="button" className="manga-button manga-reader-settings-button" onClick={onSettings} aria-label={copy.settings} title={copy.settings} aria-haspopup="dialog">
          <Settings size={17} aria-hidden="true" /><span>{copy.settings}</span>
        </button>
      </div>
    </div>
    <button type="button" className="manga-reader-lock" hidden={!controls.lockVisible || !canLock} aria-label={lockLabel} title={lockLabel} aria-pressed={controls.locked} onClick={onLock}>
      {controls.locked ? <LockKeyhole size={19} aria-hidden="true" /> : <LockKeyholeOpen size={19} aria-hidden="true" />}
    </button>
    <p className="sr-only" role="status">{controls.locked ? navigation.locked : navigation.unlocked}</p>
  </>;
}
