"use client";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useLanguage, type Language } from "@/lib/i18n";
import { mangaLibraryCopy, type MangaLibraryTextKey } from "@/lib/manga-library-i18n";
import { BOOKSHELF_KEY, MANGA_HISTORY_KEY, readBookshelf, readMangaHistory, type BookshelfRecord, type MangaHistoryRecord, type LocalRecords, type LocalWriteResult } from "@/lib/manga/library-storage";
import { progressRecords, READER_PROGRESS_KEY, type LocalStorageLike, type ReadingProgress } from "@/lib/manga/reader-storage";
import { subscribeMangaLocalChanges, withMangaLocalLock } from "@/lib/manga/local-events";
import { ReaderDialog } from "./reader/reader-dialog";

const empty = <T,>(): LocalRecords<T> => ({ records: [], status: "ready", discarded: 0 });
const keys = [BOOKSHELF_KEY, MANGA_HISTORY_KEY, READER_PROGRESS_KEY];
const serverSnapshot = { initialized: false, bookshelf: empty<BookshelfRecord>(), history: empty<MangaHistoryRecord>(), progress: [] as ReadingProgress[] };
let snapshot = serverSnapshot, inputs: (string | null | number)[] = [];
function localSnapshot() {
  try {
    const storage = window.localStorage;
    const current = [...keys.map(key => storage.getItem(key)), Math.floor(Date.now() / 60_000)];
    if (current.every((value, i) => value === inputs[i]) && snapshot.initialized) return snapshot;
    inputs = current;
    snapshot = { initialized: true, bookshelf: readBookshelf(storage), history: readMangaHistory(storage), progress: progressRecords(storage) };
  } catch {
    inputs = [];
    if (!snapshot.initialized || snapshot.bookshelf.status !== "unavailable") snapshot = { initialized: true, bookshelf: { ...empty<BookshelfRecord>(), status: "unavailable" }, history: { ...empty<MangaHistoryRecord>(), status: "unavailable" }, progress: [] };
  }
  return snapshot;
}
function subscribe(refresh: () => void) {
  const unsubscribe = subscribeMangaLocalChanges(window, keys, refresh);
  const visible = () => { if (document.visibilityState === "visible") refresh(); };
  window.addEventListener("pageshow", refresh); window.addEventListener("focus", refresh); document.addEventListener("visibilitychange", visible);
  return () => { unsubscribe(); window.removeEventListener("pageshow", refresh); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", visible); };
}
export function useMangaLocalData() {
  const data = useSyncExternalStore(subscribe, localSnapshot, () => serverSnapshot);
  const mutate = useCallback(async (work: (storage: LocalStorageLike) => LocalWriteResult): Promise<LocalWriteResult> => {
    try { return await withMangaLocalLock(() => work(window.localStorage)); }
    catch { return { ok: false, reason: "unavailable" }; }
  }, []);
  return { ...data, mutate };
}

export function localWriteMessage(result: LocalWriteResult, language: Language, success: string): string {
  const copy = mangaLibraryCopy[language];
  return result.ok ? success : result.reason === "full" ? copy.full : result.reason === "quota" ? copy.quota : result.reason === "old_version" ? copy.oldVersion : result.reason === "invalid" ? copy.identityChanged : copy.storageUnavailable;
}
export function useMangaLocalNotice() {
  const { language } = useLanguage();
  const [notice, setNotice] = useState<{ result: LocalWriteResult; key: MangaLibraryTextKey }>();
  return { message: notice ? localWriteMessage(notice.result, language, mangaLibraryCopy[language][notice.key]) : "", report: (result: LocalWriteResult, key: MangaLibraryTextKey) => setNotice({ result, key }), clear: () => setNotice(undefined) };
}
export function MangaLocalWarning({ view, clean }: { view: Pick<LocalRecords<unknown>, "status" | "discarded">; clean: () => void }) {
  const { language } = useLanguage(), copy = mangaLibraryCopy[language];
  if (view.status === "ready") return null;
  return <div className="manga-error" role="status" data-storage-status={view.status}>
    <p>{view.status === "unavailable" ? copy.storageUnavailable : view.status === "old_version" ? copy.oldVersion : copy.invalidRecords}</p>
    {view.status !== "unavailable" && <button type="button" className="manga-button" onClick={clean}>{copy.clean}</button>}
  </div>;
}
export function MangaClearDialog({ kind, confirm, cancel, busy }: { kind: "bookshelf" | "history"; confirm: () => void; cancel: () => void; busy: boolean }) {
  const { language } = useLanguage(), copy = mangaLibraryCopy[language];
  return <ReaderDialog title={kind === "bookshelf" ? copy.clearShelfTitle : copy.clearHistoryTitle} close={cancel} className="manga-confirm-dialog" descriptionId="manga-clear-scope" fallbackFocusId={kind === "bookshelf" ? "manga-bookshelf-heading" : "manga-keyword"}>
    <p id="manga-clear-scope">{kind === "bookshelf" ? copy.clearShelfScope : copy.clearHistoryScope}</p>
    <div className="manga-detail-actions"><button data-dialog-initial-focus type="button" className="manga-button" onClick={cancel} disabled={busy}>{copy.cancel}</button><button type="button" className="manga-button manga-primary" onClick={confirm} disabled={busy}>{copy.confirm}</button></div>
  </ReaderDialog>;
}
