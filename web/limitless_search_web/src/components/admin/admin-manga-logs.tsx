"use client";
import { CloudflareChallengeError, fetchSiteApi, siteChallengeText } from "@/lib/site-api";
import { Select } from "@/components/ui/select";
import { useState, type FormEvent } from "react";
import { useLanguage } from "@/lib/i18n";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { mangaCopy } from "@/lib/manga-i18n";
import { mangaSourceName } from "@/lib/manga-source-i18n";
import { mangaLineName } from "@/lib/manga/line-name";
import { mangaDate, mangaNumber } from "@/lib/manga/format";
import { MANGA_SOURCES } from "@/lib/manga/sources";
import type { MangaSourceSettings } from "@/lib/manga/source-settings";
import type { MangaSearchLogDetail, MangaSearchLogSummary } from "@/lib/manga-search-logs";
import { ReaderDialog } from "../manga/reader/reader-dialog";
import { AdminMangaLogRetention } from "./admin-manga-log-retention";

type Workspace = { logs: MangaSearchLogSummary[]; hasMore: boolean; retentionDays: number };
export function AdminMangaLogs({ workspace, sources }: { workspace: Workspace; sources: MangaSourceSettings["sources"] }) {
  const { language } = useLanguage(), copy = mangaUnifiedCopy[language], ui = mangaCopy[language];
  const [data, setData] = useState(workspace), [keyword, setKeyword] = useState(""), [provider, setProvider] = useState(""), [state, setState] = useState("");
  const [filters, setFilters] = useState({ keyword: "", provider: "", state: "" });
  const [busy, setBusy] = useState(false), [error, setError] = useState<"challenge" | "loadFailed">(), [detail, setDetail] = useState<MangaSearchLogDetail>();
  const [detailBusy, setDetailBusy] = useState<number>();
  const status = (value: string) => copy[value === "success" ? "success" : value === "empty" ? "emptyState" : value === "partial" ? "partial" : "failed"];
  const load = async (next = filters, append = false) => {
    if (busy) return;
    setBusy(true); setError(undefined);
    const params = new URLSearchParams({ q: next.keyword, provider: next.provider, state: next.state });
    if (append && data.logs.length) params.set("before", String(data.logs.at(-1)!.id));
    try {
      const response = await fetchSiteApi(`/api/admin/manga/logs?${params}`);
      if (!response.ok) throw new Error();
      const result = await response.json() as Workspace;
      setData(before => ({ ...result, logs: append ? [...before.logs, ...result.logs] : result.logs })); setFilters(next);
    } catch (error) { setError(error instanceof CloudflareChallengeError ? "challenge" : "loadFailed"); } finally { setBusy(false); }
  };
  const show = async (id: number) => {
    setDetailBusy(id); setError(undefined);
    try {
      const response = await fetchSiteApi(`/api/admin/manga/logs?id=${id}`);
      if (!response.ok) throw new Error();
      const result = await response.json() as { log: MangaSearchLogDetail }; setDetail(result.log);
    } catch (error) { setError(error instanceof CloudflareChallengeError ? "challenge" : "loadFailed"); } finally { setDetailBusy(undefined); }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); void load({ keyword, provider, state }); };
  return <div className="manga-source-settings manga-admin-logs">
    <p>{copy.logHint}</p><AdminMangaLogRetention days={data.retentionDays} saved={() => void load()} />
    <form className="manga-log-filters" onSubmit={submit}>
      <label><span className="sr-only">{copy.keyword}</span><input type="search" placeholder={copy.keyword} aria-label={copy.keyword} maxLength={100} value={keyword} onChange={event => setKeyword(event.target.value)} /></label>
      <label><span className="sr-only">{copy.source}</span><Select aria-label={copy.source} value={provider} onValueChange={value => setProvider(value)}><option value="">{copy.allSources}</option>{MANGA_SOURCES.map(source => <option value={source.id} key={source.id}>{mangaSourceName(source.id, language)}</option>)}</Select></label>
      <label><span className="sr-only">{copy.status}</span><Select aria-label={copy.status} value={state} onValueChange={value => setState(value)}><option value="">{copy.allStates}</option>{["success", "empty", "partial", "failed"].map(value => <option key={value} value={value}>{status(value)}</option>)}</Select></label>
      <button type="submit" className="manga-button" disabled={busy}>{copy.filter}</button><button type="button" className="manga-button" disabled={busy} onClick={() => void load()}>{copy.refresh}</button>
    </form>
    {error && <p role="alert">{error === "challenge" ? siteChallengeText[language] : copy.loadFailed}</p>}
    <div className="manga-log-table-wrap"><table className="manga-log-table"><thead><tr><th>{copy.keyword}</th><th>{copy.source}</th><th>{copy.status}</th><th>{copy.returned}</th><th>{copy.pages}</th><th>{copy.duration}</th><th>{copy.time}</th><th>{copy.expires}</th><th>{copy.view}</th></tr></thead><tbody>{data.logs.map(log => <tr key={log.id} data-search-log-id={log.id}>
      <td><strong>{log.keyword}</strong>{log.searchedKeyword !== log.keyword && <small>{copy.searchedKeyword} · {log.searchedKeyword}</small>}<small>{log.contentLanguage} · {log.searchId.slice(0, 8)}</small></td>
      <td>{mangaSourceName(log.providerId, language)}<small>{mangaLineName(log.providerId, sources, language)}</small></td>
      <td><span data-log-state={log.state}>{status(log.state)}</span></td><td>{mangaNumber(log.count, language)}</td><td>{mangaNumber(log.pages, language)}</td><td>{mangaNumber(log.elapsedMs, language)} ms</td>
      <td><time dateTime={log.createdAt}>{mangaDate(log.createdAt, language)}</time></td><td><time dateTime={log.expiresAt}>{mangaDate(log.expiresAt, language)}</time></td>
      <td><button className="manga-button" type="button" disabled={detailBusy === log.id} onClick={() => void show(log.id)}>{copy.view}</button></td>
    </tr>)}</tbody></table></div>
    {!data.logs.length && <p>{copy.noLogs}</p>}{data.hasMore && <button className="manga-button" type="button" disabled={busy} onClick={() => void load(filters, true)}>{copy.moreLogs}</button>}
    {detail && <ReaderDialog title={copy.view} close={() => setDetail(undefined)} className="manga-search-log-dialog" descriptionId="manga-search-log-query">
      <p id="manga-search-log-query"><strong>{detail.keyword}</strong> · {mangaSourceName(detail.providerId, language)}</p><p>{copy.requestId} · {detail.searchId}</p><p>{copy.searchedKeyword} · {detail.searchedKeyword}</p>
      {detail.error && <div className="manga-log-error"><h3>{copy.error}</h3><pre>{JSON.stringify(detail.error, null, 2)}</pre></div>}
      <p>{copy.returned} · {mangaNumber(detail.items.length, language)}</p>
      <ul className="manga-log-results">{detail.items.map(item => <li key={JSON.stringify([item.providerId, item.itemId, item.sourceId])}><strong>{item.title}</strong>{item.authors?.length ? <span>{ui.authors} · {item.authors.join(" / ")}</span> : null}<a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{item.sourceUrl}</a><small>{item.itemId}</small></li>)}</ul>
      <button type="button" data-dialog-initial-focus className="manga-button" onClick={() => setDetail(undefined)}>{copy.close}</button>
    </ReaderDialog>}
  </div>;
}
