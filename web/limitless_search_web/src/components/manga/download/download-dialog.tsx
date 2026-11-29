"use client";
import { Select } from "@/components/ui/select";
import { useMemo, useState } from "react";
import { Download, ListChecks, Info } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mangaCountText } from "@/lib/manga-count-i18n";
import { mangaLineName } from "@/lib/manga/line-name";
import { MangaSourceStatus, useMangaSourceSettings } from "../source-settings";
import { MangaRequestError } from "@/lib/manga/errors";
import { mangaCopy, mangaText } from "@/lib/manga-i18n";
import { mangaDownloadCopy, downloadFailureText } from "@/lib/manga-download-i18n";
import { mangaBrowserRuntime } from "@/lib/manga/browser-runtime";
import { DEFAULT_DOWNLOAD_OPTIONS, DOWNLOAD_BOUNDS, MiB } from "@/lib/manga/download/limits";
import { chapterDownloadAvailable, chapterRange, selectedChapters } from "@/lib/manga/download/selection";
import { pickDownloadDirectory, supportsStreamingSave } from "@/lib/manga/download/save";
import { DownloadError, type DownloadFailure, type DownloadTaskSnapshot } from "@/lib/manga/download/types";
import type { MangaDownloadQueue } from "@/lib/manga/download/queue";
import { readerChapters } from "@/lib/manga/reader-core";
import { chapterKey } from "@/lib/manga/types";
import { ReaderDialog } from "../reader/reader-dialog";
import { MangaFailure } from "../shared";
import type { DownloadPanelItem } from "./provider";

export function DownloadDialog({ panel, selectionVisible, queue, tasks, close }: { panel: DownloadPanelItem; selectionVisible: boolean; queue: MangaDownloadQueue; tasks: readonly DownloadTaskSnapshot[]; close: () => void }) {
  const { language } = useLanguage(), ui = mangaDownloadCopy[language], common = mangaCopy[language];
  const { item, catalog, current } = panel;
  const sourceSettings = useMangaSourceSettings(), sourceEnabled = !!sourceSettings.sources.find(s => s.id === item.providerId)?.enabled;
  const chapters = useMemo(() => { try { return catalog ? readerChapters(catalog) : []; } catch { return []; } }, [catalog]);
  const [selection, setSelection] = useState(() => new Set(current && chapters.some(c => chapterKey(c) === chapterKey(current) && chapterDownloadAvailable(c)) ? [chapterKey(current)] : []));
  const [filter, setFilter] = useState(""), [visible, setVisible] = useState(150);
  const [first, setFirst] = useState(current ? chapterKey(current) : chapters[0] ? chapterKey(chapters[0]) : ""), [last, setLast] = useState(current ? chapterKey(current) : chapters[0] ? chapterKey(chapters[0]) : "");
  const [options, setOptions] = useState({ ...DEFAULT_DOWNLOAD_OPTIONS });
  const [tab, setTab] = useState<"selection" | "tasks">(selectionVisible ? "selection" : "tasks");
  const [failure, setFailure] = useState<DownloadFailure>(), [duplicate, setDuplicate] = useState(false), [picking, setPicking] = useState(false);
  const number = new Intl.NumberFormat(language), bytes = (n: number) => `${new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(n / MiB)} MiB`;
  const diagnostic = mangaBrowserRuntime().diagnostics.get(item.providerId, "imageBytes");
  const matching = chapters.filter(c => !filter.trim() || c.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  const shown = new Set(matching.slice(0, visible).map(chapterKey));
  const error = (e: unknown) => { setFailure(e instanceof MangaRequestError ? { error: e.diagnostic, attempts: 0, retryable: false } : { code: e instanceof DownloadError ? e.code : "INVALID_OPTIONS", attempts: 0, retryable: false }); };
  const start = async (stream: boolean) => {
    setFailure(undefined); setDuplicate(false);
    const denied = mangaBrowserRuntime().settings.denied(item.providerId, "zip"); if (denied) { error(denied); return; }
    if (!catalog || catalog.completeness !== "complete") { error(new DownloadError("CATALOG_INCOMPLETE")); return; }
    const selected = selectedChapters(catalog, selection);
    if (!selected.length) { error(new DownloadError("NO_SELECTION")); return; }
    try {
      setPicking(stream);
      const directory = stream ? await pickDownloadDirectory() : undefined;
      const before = new Set(queue.snapshot().map(t => t.id));
      const id = queue.add({ item, catalog, chapters: selected, options }, directory);
      setDuplicate(before.has(id));
      setTab("tasks");
    } catch (e) { error(e); } finally { setPicking(false); }
  };
  const stats = queue.stats();
  return <ReaderDialog title={ui.title} close={close} className="manga-download-dialog" descriptionId="manga-download-life" fallbackFocusId="manga-download-trigger">
    <div className="manga-download-tabs" role="group" aria-label={ui.title}>
      {selectionVisible && <button type="button" aria-pressed={tab === "selection"} onClick={() => setTab("selection")}><ListChecks size={16} aria-hidden="true" />{ui.choose}</button>}
      <button type="button" aria-pressed={tab === "tasks"} onClick={() => setTab("tasks")}><Download size={16} aria-hidden="true" />{ui.tasks}<span>{number.format(tasks.length)}</span></button>
    </div>
    {selectionVisible && tab === "selection" && <section aria-label={ui.choose} className="manga-download-selection" data-download-item={item.itemId} data-download-provider={item.providerId}>
      <div className="manga-download-work"><h3>{item.title}</h3><p className="manga-muted">{mangaLineName(item.providerId, sourceSettings.global.sources, language)}</p></div>
      <MangaSourceStatus id={item.providerId} />
      {diagnostic.error && <MangaFailure error={diagnostic.error} />}
      {catalog?.completeness !== "complete" && <p role="status" className="manga-error">{ui.badCatalog}</p>}
      <div className="manga-download-selection-actions manga-download-selection-toolbar">
        <button data-dialog-initial-focus className="manga-button" disabled={!current} onClick={() => setSelection(new Set(current ? [chapterKey(current)] : []))}>{ui.current}</button>
        <button className="manga-button" onClick={() => setSelection(new Set(chapters.filter(chapterDownloadAvailable).map(chapterKey)))}>{ui.all}</button>
        <button className="manga-button" onClick={() => setSelection(new Set())}>{ui.clear}</button>
        <p role="status" data-download-selected={selection.size}>{mangaCountText("selected", selection.size, language)}</p>
      </div>
      <div className="manga-download-range">
        {([[ui.from, first, setFirst], [ui.to, last, setLast]] as const).map(([label, value, change]) => <label key={label}><span>{label}</span><Select aria-label={label} value={value} onValueChange={value => change(value)}>{!chapters.length && <option value="">{common.emptyCatalog}</option>}{catalog?.sections.map(section => <optgroup label={section.title} key={section.sectionId}>{[...section.chapters].sort((a, b) => a.sourceOrder - b.sourceOrder).map(c => <option value={chapterKey(c)} key={chapterKey(c)} disabled={!chapterDownloadAvailable(c)}>{c.title}</option>)}</optgroup>)}</Select></label>)}
        <button className="manga-button" onClick={() => { if (!catalog) return; const a = chapters.find(c => chapterKey(c) === first), b = chapters.find(c => chapterKey(c) === last); if (a && b) setSelection(new Set(chapterRange(catalog, a, b).map(chapterKey))); }}>{ui.range}</button>
      </div>
      <label className="manga-download-filter"><span className="sr-only">{ui.filter}</span><input type="search" value={filter} placeholder={ui.filter} onChange={e => { setFilter(e.target.value); setVisible(150); }} /></label>
      <div className="manga-download-chapters">{catalog?.sections.map(section => <fieldset key={section.sectionId} data-section-id={section.sectionId}><legend>{section.title}</legend>{[...section.chapters].sort((a, b) => a.sourceOrder - b.sourceOrder).filter(c => shown.has(chapterKey(c))).map(c => <label key={chapterKey(c)} data-chapter-id={c.chapterId} data-source-order={c.sourceOrder}><input type="checkbox" checked={selection.has(chapterKey(c))} disabled={!chapterDownloadAvailable(c)} onChange={e => setSelection(before => { const next = new Set(before); if (e.target.checked) next.add(chapterKey(c)); else next.delete(chapterKey(c)); return next; })} /><span>{c.title}</span></label>)}</fieldset>)}</div>
      {!chapters.length && <p>{common.emptyCatalog}</p>}
      {matching.length > visible && <button className="manga-button" onClick={() => setVisible(n => n + 150)}>{common.more}</button>}
      <details className="manga-download-limits"><summary>{ui.limits}</summary><div>
        {([["runningTasks", [1, 2]], ["imageConcurrency", [1, 2, 3]], ["retries", [0, 1, 2]], ["volumeBytes", [16, 32, 64, 128].map(n => n * MiB)], ["taskBytes", [128, 256, 512, 1024].map(n => n * MiB)]] as const).map(([key, values]) => <label key={key}><span>{ui[key]}</span><Select aria-label={ui[key]} value={options[key]} onValueChange={value => setOptions(previous => ({ ...previous, [key]: Number(value) }))}>{values.map(n => <option key={n} value={n}>{key.endsWith("Bytes") ? bytes(n) : number.format(n)}</option>)}</Select></label>)}
        <p className="manga-muted">ZIP32 · {bytes(DOWNLOAD_BOUNDS.imageBytes)} / {number.format(DOWNLOAD_BOUNDS.volumeEntries)} · {ui.manifest}</p>
      </div></details>
      <div className="manga-download-selection-actions manga-download-start-actions"><button className="manga-button manga-primary" disabled={!sourceEnabled || picking || !selection.size || catalog?.completeness !== "complete"} onClick={() => void start(false)}><Download size={16} aria-hidden="true" />{ui.start}</button><button className="manga-button" disabled={!sourceEnabled || picking || !selection.size || catalog?.completeness !== "complete" || !supportsStreamingSave()} onClick={() => void start(true)}>{ui.stream}</button></div>
      {!supportsStreamingSave() && <p className="manga-muted">{ui.unsupported}</p>}
      {failure && <p role="alert" className="manga-error" data-download-error={failure.code}>{downloadFailureText(failure, language)}</p>}
      {duplicate && <p role="status" className="manga-feedback">{ui.duplicateNote}</p>}
    </section>}
    {duplicate && tab === "tasks" && <p role="status" className="manga-feedback">{ui.duplicateNote}</p>}
    {(tab === "tasks" || !selectionVisible) && <section className="manga-download-tasks" aria-label={ui.tasks} data-download-queue data-workers={stats.workers} data-buffered-bytes={stats.bufferedBytes} data-prefetched-bytes={stats.prefetchedBytes} data-requests={stats.requests} data-timers={stats.timers}>
      {!tasks.length && <div className="manga-download-empty"><Download size={30} aria-hidden="true" /><p>{ui.emptyTasks}</p></div>}
      {tasks.map(task => <article key={task.id} data-download-task={task.id} data-download-state={task.state} data-download-activity={task.activity} data-successful-pages={task.successfulPages} data-received-bytes={task.receivedBytes}>
        <div className="manga-download-task-heading"><h4>{task.item.title}</h4><p role="status" className="manga-download-state">{ui[task.state]}</p></div><p className="manga-muted">{mangaLineName(task.item.providerId, sourceSettings.global.sources, language)} {mangaCountText("chapters", task.chapters.length, language)}</p>
        <progress className="manga-download-task-progress" value={task.resolvedChapters} max={Math.max(1, task.chapters.length)} aria-label={mangaText(ui.progress, { resolved: number.format(task.resolvedChapters), chapters: number.format(task.chapters.length), pages: number.format(task.successfulPages), discovered: number.format(task.discoveredPages) })} />
        <p aria-live="off">{mangaText(ui.progress, { resolved: number.format(task.resolvedChapters), chapters: number.format(task.chapters.length), pages: number.format(task.successfulPages), discovered: number.format(task.discoveredPages) })}</p><p>{mangaText(ui.received, { bytes: bytes(task.receivedBytes) })}</p>
        {task.activity && <p role="status" className="manga-feedback">{ui[task.activity]}</p>}
        {task.activity === "retry_review" && <div className="manga-download-selection-actions"><button className="manga-button" disabled={!task.canRetry} onClick={() => queue.retry(task.id)}>{ui.retry}</button><button className="manga-button" onClick={() => queue.finishIncomplete(task.id)}>{ui.finishIncomplete}</button></div>}
        {task.error && <p role="alert" className="manga-error" data-download-error={task.error.code ?? task.error.error?.code}>{downloadFailureText(task.error, language)}</p>}
        {!!task.failures.length && <details className="manga-download-failures"><summary>{ui.failed} · {number.format(task.failures.length)}</summary><ol>{task.failures.slice(0, 10).map(f => <li key={JSON.stringify([f.chapterId, f.imageId, f.pageIndex, f.code])}>{task.chapters.find(c => c.chapter.chapterId === f.chapterId)?.chapter.title} {f.pageIndex !== undefined ? mangaText(common.page, { n: number.format(f.pageIndex + 1) }) : ""} · {downloadFailureText(f, language)}</li>)}</ol><p className="manga-muted">{ui.manifest}</p></details>}
        {task.volumes.map(volume => <div className="manga-download-volume" key={volume.id} data-download-volume={volume.index} data-save-state={volume.saveState} data-volume-bytes={volume.bytes}><p className="manga-download-file-name">{volume.name}</p><p>{bytes(volume.bytes)} · {ui[volume.result]} · {ui[volume.saveState]}</p>
          {volume.saveError && <p role="alert" className="manga-error">{downloadFailureText({ code: volume.saveError, attempts: 0, retryable: false }, language)}</p>}
          {["generated", "save_failed", "save_cancelled"].includes(volume.saveState) && <div className="manga-download-selection-actions"><button className="manga-button manga-primary" onClick={() => void queue.save(task.id, volume.id)}>{ui.save}</button><button className="manga-button" onClick={() => queue.discard(task.id, volume.id)}>{ui.discard}</button></div>}
        </div>)}
        {task.discardedVolumes && <p role="status" className="manga-error">{ui.discardWarning}</p>}
        <div className="manga-download-selection-actions">{(!["complete", "incomplete", "failed", "cancelled"].includes(task.state) || task.activity) && <button className="manga-button" onClick={() => queue.cancel(task.id)}>{ui.cancel}</button>}{["complete", "incomplete", "failed", "cancelled"].includes(task.state) && !task.activity && <button className="manga-button" onClick={() => queue.remove(task.id)}>{ui.remove}</button>}</div>
      </article>)}
    </section>}
    <details className="manga-download-help"><summary><Info size={15} aria-hidden="true" /><span>{ui.unknownSize}</span></summary><p id="manga-download-life" className="manga-muted">{ui.life}</p><p className="manga-muted">{ui.availability}</p><p className="manga-muted">{ui.restricted}</p><p className="manga-muted">{ui.readyExplanation}</p></details>
  </ReaderDialog>;
}
