"use client";
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Download } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { mangaCopy } from "@/lib/manga-i18n";
import { mangaDownloadCopy } from "@/lib/manga-download-i18n";
import { mangaBrowserRuntime, mangaOperation } from "@/lib/manga/browser-runtime";
import { MangaDownloadQueue } from "@/lib/manga/download/queue";
import { BlobZipSink, browserSaveBlob, directoryZipSink } from "@/lib/manga/download/save";
import { WorkerZipPacker, type ZipWorkerLike } from "@/lib/manga/download/worker-client";
import type { DownloadTaskSnapshot } from "@/lib/manga/download/types";
import { mangaNumber } from "@/lib/manga/format";
import type { ChapterCatalog, ChapterIdentity, MangaItem } from "@/lib/manga/types";
import { DownloadDialog } from "./download-dialog";

export interface DownloadPanelItem { base: string; item: MangaItem; catalog?: ChapterCatalog; current?: ChapterIdentity; }
const empty: readonly DownloadTaskSnapshot[] = [];
const noopSubscribe = () => () => {};
const DownloadContext = createContext<{ open: (item: DownloadPanelItem) => void } | null>(null);

function createQueue() {
  const runtime = mangaBrowserRuntime();
  return new MangaDownloadQueue({
    sourcePermission: id => runtime.settings.denied(id, "zip"),
    adapter: id => runtime.adapters.find(a => a.providerId === id), operation: mangaOperation, diagnostics: runtime.diagnostics, origin: location.origin,
    packer: (sink, signal, limits) => new WorkerZipPacker(new Worker("/manga-zip-worker.js", { type: "module", name: "manga-zip" }) as unknown as ZipWorkerLike, sink, signal, limits),
    sink: (name, limit, directory) => directory ? directoryZipSink(directory, name, limit) : Promise.resolve(new BlobZipSink(limit)),
    saveBlob: browserSaveBlob,
  });
}
/** Root ownership preserves tasks during manga navigation; route components never start downloads on mount. */
export function MangaDownloadProvider({ children }: { children: ReactNode }) {
  const [queue] = useState(() => typeof window === "undefined" ? null : createQueue());
  const tasks = useSyncExternalStore(queue?.subscribe ?? noopSubscribe, queue?.snapshot ?? (() => empty), () => empty);
  const [panel, setPanel] = useState<DownloadPanelItem>(), [opened, setOpened] = useState(false), [selectionVisible, setSelectionVisible] = useState(true);
  const pathname = usePathname(), { language } = useLanguage(), ui = mangaDownloadCopy[language];
  const inManga = !!panel && (pathname === panel.base || pathname.startsWith(panel.base + "/"));
  useEffect(() => {
    if (!queue) return;
    const release = queue.retain();
    const settings = mangaBrowserRuntime().settings;
    const stopSettings = settings.subscribe(() => { for (const source of settings.snapshot().sources) { const denied = settings.denied(source.id, "zip"); if (settings.snapshot().loaded && denied) queue.cancelSource(source.id, denied); } });
    const leave = () => queue.cancelAll();
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); stopSettings(); release(); };
  }, [queue]);
  useEffect(() => { if (panel && !inManga) queue?.cancelAll(); }, [panel, inManga, queue]);
  const value = useMemo(() => ({ open: (item: DownloadPanelItem) => { setPanel(item); setSelectionVisible(true); setOpened(true); } }), []);
  const active = tasks.filter(t => !["complete", "incomplete", "failed", "cancelled"].includes(t.state) || !!t.activity).length;
  return <DownloadContext.Provider value={value}>{children}
    {inManga && tasks.length > 0 && <aside className="manga-download-notice" aria-label={ui.tasks}><button id="manga-download-task-button" className="manga-button" onClick={() => { setSelectionVisible(false); setOpened(true); }} aria-haspopup="dialog"><Download size={18} aria-hidden="true" />{ui.tasks} · {mangaNumber(active, language)} / {mangaNumber(tasks.length, language)}</button></aside>}
    {opened && panel && queue && inManga && <DownloadDialog panel={panel} selectionVisible={selectionVisible} queue={queue} tasks={tasks} close={() => setOpened(false)} />}
  </DownloadContext.Provider>;
}
export function MangaDownloadTrigger(props: DownloadPanelItem) {
  const context = useContext(DownloadContext), { language } = useLanguage();
  return <button id="manga-download-trigger" type="button" className="manga-button" aria-haspopup="dialog" onClick={() => context?.open(props)}><Download size={16} aria-hidden="true" />{mangaCopy[language].zip}</button>;
}
