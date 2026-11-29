"use client";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { mangaCopy, mangaText } from "@/lib/manga-i18n";
import { mangaLibraryCopy } from "@/lib/manga-library-i18n";
import { cleanMangaLocalRecords, clearMangaLocalRecords, removeMangaHistory, mangaHistoryKey, LIBRARY_LIMITS, type MangaHistoryRecord } from "@/lib/manga/library-storage";
import { mangaDate } from "@/lib/manga/format";
import { mangaSourceCopy } from "@/lib/manga-source-i18n";
import { mangaContentLanguageName } from "@/lib/manga-language-i18n";
import { MangaClearDialog, MangaLocalWarning, useMangaLocalData, useMangaLocalNotice } from "./local-data";

export function MangaHistoryPanel({ reuse }: { reuse: (record: MangaHistoryRecord) => void }) {
  const { language } = useLanguage(), copy = mangaLibraryCopy[language], ui = mangaCopy[language];
  const { history, initialized, mutate } = useMangaLocalData();
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false);
  const notice = useMangaLocalNotice();
  const [visible, setVisible] = useState(5);
  const remove = async (record: MangaHistoryRecord) => { const result = await mutate(storage => removeMangaHistory(storage, record)); notice.report(result, "historyRemoved"); };
  const clear = async () => {
    if (busy) return; setBusy(true);
    const result = await mutate(storage => clearMangaLocalRecords(storage, "history"));
    notice.report(result, "historyCleared"); setBusy(false); setConfirm(false);
  };
  const clean = async () => { const result = await mutate(storage => cleanMangaLocalRecords(storage, "history")); notice.report(result, "cleaned"); };
  return <section className="manga-history" aria-labelledby="manga-history-heading" data-history-count={history.records.length} data-local-ready={initialized}>
    <div className="manga-section-heading"><h2 id="manga-history-heading">{copy.history}</h2><button type="button" className="manga-button" disabled={!initialized || (!history.records.length && history.status === "ready")} aria-haspopup="dialog" onClick={() => setConfirm(true)}>{copy.clearHistory}</button></div>
    <p className="manga-muted">{copy.historyScope}</p><p className="manga-muted">{mangaText(copy.historyLimit, { n: LIBRARY_LIMITS.history, days: LIBRARY_LIMITS.historyDays }, language)}</p>
    <MangaLocalWarning view={history} clean={() => void clean()} />
    {initialized && !history.records.length && <p role="status" className="manga-feedback">{copy.historyEmpty}</p>}
    <ol className="manga-history-list">{history.records.slice(0, visible).map(record => <li key={mangaHistoryKey(record)} data-history-key={mangaHistoryKey(record)} data-history-keyword={record.keyword} data-history-sources={record.providers.join(",")} data-content-language={record.contentLanguage ?? "zh"} data-category={record.category}>
      <div className="manga-history-copy"><h3>{record.keyword}</h3><p className="manga-muted">{ui.manga} · {mangaContentLanguageName(record.contentLanguage ?? "zh", language)}</p><time className="manga-muted" dateTime={new Date(record.submittedAt).toISOString()}>{mangaDate(record.submittedAt, language) ?? mangaSourceCopy[language].dateUnknown}</time></div>
      <div className="manga-history-actions"><button type="button" className="manga-button" aria-label={`${copy.reuse} · ${record.keyword}`} onClick={() => reuse(record)}>{copy.reuse}</button><button type="button" className="manga-button" aria-label={`${copy.deleteHistory} · ${record.keyword}`} onClick={() => void remove(record)}>{copy.deleteHistory}</button></div>
    </li>)}</ol>
    {visible < history.records.length && <button type="button" className="manga-button" onClick={() => setVisible(n => n + 10)}>{ui.more}</button>}
    <p role="status" className="manga-muted">{notice.message}</p>
    {confirm && <MangaClearDialog kind="history" cancel={() => setConfirm(false)} confirm={() => void clear()} busy={busy} />}
  </section>;
}
