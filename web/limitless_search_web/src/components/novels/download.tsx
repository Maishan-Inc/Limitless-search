"use client";
import { useEffect, useRef, useState } from "react";
import { ReaderDialog } from "@/components/manga/reader/reader-dialog";
import { Download } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { CloudflareChallengeError, siteChallengeText } from "@/lib/site-api";
import { novelCopy } from "@/lib/novels/copy";
import type { Novel } from "@/lib/novels/types";
import { browserSaveBlob } from "@/lib/manga/download/save";

export function NovelDownloadButton({ book, index }: { book: Novel; index: number }) {
  const { language } = useLanguage(), copy = novelCopy[language];
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("current");
  const [from, setFrom] = useState(String(index + 1));
  const [to, setTo] = useState(String(index + 1));
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<"done" | "error" | "challenge" | null>(null);
  const [skipped, setSkipped] = useState(0);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => { job.current?.abort(); }, []);
  const start = mode === "custom" ? Number(from) : mode === "all" ? 1 : index + 1;
  const end = mode === "custom" ? Number(to) : mode === "all" ? book.chapters.length : index + 1;
  const valid = Number.isInteger(start) && Number.isInteger(end) && start >= 1 && start <= end && end <= book.chapters.length;
  const range = valid ? book.chapters.slice(start - 1, end) : [];
  const available = range.filter(ch => ch.available);
  async function download() {
    if (job.current || !available.length) return;
    const controller = new AbortController();
    job.current = controller;
    setProgress(0); setResult(null);
    try {
      const { createEpub } = await import("@/lib/novels/epub");
      const { blob, skipped } = await createEpub(book, range, controller.signal, setProgress);
      controller.signal.throwIfAborted();
      const name = book.title.replace(/[<>:"/\\|?*]/g, "_").slice(0, 90);
      await browserSaveBlob(blob, `${name} (${start}-${end}).epub`, controller.signal);
      setSkipped(skipped);
      setResult("done");
    } catch (error) {
      if (!controller.signal.aborted) setResult(error instanceof CloudflareChallengeError ? "challenge" : "error");
    } finally {
      job.current = null;
      setProgress(null);
    }
  }
  return <>
    <button type="button" className="manga-button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Download size={16} aria-hidden="true" /><span>{copy.download}</span>
    </button>
    {open && <ReaderDialog title={copy.download} close={() => setOpen(false)}><section className="novel-download">
    <h3>{book.title}</h3><p>{book.chapters[index]?.title}</p><p className="novel-muted">{copy.note}</p>
    <fieldset className="novel-controls" disabled={progress !== null} onChange={() => setResult(null)}>
      <label>{copy.range}<select value={mode} onChange={e => setMode(e.target.value)}>
        <option value="current">{copy.current}</option><option value="custom">{copy.custom}</option><option value="all">{copy.all}</option>
      </select></label>
      {mode === "custom" && <><label>{copy.from}<input type="number" min={1} max={book.chapters.length} value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label>{copy.to}<input type="number" min={start || 1} max={book.chapters.length} value={to} onChange={e => setTo(e.target.value)} /></label></>}
      <button type="button" className="manga-button manga-primary" disabled={!available.length} onClick={download}><Download size={16}/>{copy.download}</button>
    </fieldset>
    {range.length > available.length && <p>{copy.locked} · {range.length - available.length}</p>}
    {progress !== null && <div className="novel-controls"><progress max={range.length} value={progress} aria-label={copy.download}/><span role="status">{progress} / {range.length}</span><button className="novel-link" onClick={() => job.current?.abort()}>{copy.cancel}</button></div>}
    {result && <p role="status">{result === "challenge" ? siteChallengeText[language] : result === "done" ? copy.done : copy.error}{result === "done" && skipped > 0 && ` · ${copy.locked} · ${skipped}`}</p>}
    </section></ReaderDialog>}
  </>;
}
