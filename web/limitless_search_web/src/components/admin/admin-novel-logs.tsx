"use client";
import { CloudflareChallengeError, fetchSiteApi, siteChallengeText } from "@/lib/site-api";

import { useState, type FormEvent } from "react";
import { useLanguage } from "@/lib/i18n";
import { novelRequestLogCopy } from "@/lib/novel-request-log-i18n";
import type { NovelRequestLog } from "@/lib/novel-request-logs";

type Workspace = { logs: NovelRequestLog[]; hasMore: boolean; retentionDays: number };

export function AdminNovelLogs({ workspace }: { workspace: Workspace }) {
  const { language } = useLanguage();
  const copy = novelRequestLogCopy[language];
  const [data, setData] = useState(workspace);
  const [query, setQuery] = useState("");
  const [operation, setOperation] = useState("");
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState({ query: "", operation: "", failed: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"challenge" | "loadFailed">();

  const load = async (next = filters, append = false) => {
    if (busy) return;
    setBusy(true); setError(undefined);
    const params = new URLSearchParams({ q: next.query, operation: next.operation, failed: next.failed ? "1" : "" });
    if (append && data.logs.length) params.set("before", String(data.logs.at(-1)!.id));
    try {
      const response = await fetchSiteApi(`/api/admin/novel-logs?${params}`);
      if (!response.ok) throw new Error();
      const result = await response.json() as Workspace;
      setData(previous => ({ ...result, logs: append ? [...previous.logs, ...result.logs] : result.logs }));
      setFilters(next);
    } catch (error) { setError(error instanceof CloudflareChallengeError ? "challenge" : "loadFailed"); } finally { setBusy(false); }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); void load({ query, operation, failed }); };
  const operationLabel = (value: string) => copy[value as keyof typeof copy] ?? value;
  const inputClass = "rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-500/10 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100";

  return <div className="manga-source-settings manga-admin-logs">
    <p>{copy.hint}</p>
    <p className="text-xs text-neutral-500">{copy.retention.replace("{days}", String(data.retentionDays))}</p>
    <form className="manga-log-filters" onSubmit={submit}>
      <label><span className="sr-only">{copy.request}</span><input className={inputClass} type="search" maxLength={100} placeholder={copy.request} aria-label={copy.request} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label><span className="sr-only">{copy.operation}</span><select className={inputClass} aria-label={copy.operation} value={operation} onChange={event => setOperation(event.target.value)}><option value="">{copy.allOperations}</option>{["search", "book", "chapter", "config", "font"].map(value => <option key={value} value={value}>{operationLabel(value)}</option>)}</select></label>
      <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={failed} onChange={event => setFailed(event.target.checked)} />{copy.failedOnly}</label>
      <button type="submit" className="manga-button" disabled={busy}>{copy.filter}</button>
      <button type="button" className="manga-button" disabled={busy} onClick={() => void load()}>{copy.refresh}</button>
    </form>
    {error && <p role="alert">{error === "challenge" ? siteChallengeText[language] : copy.loadFailed}</p>}
    <div className="manga-log-table-wrap"><table className="manga-log-table"><thead><tr><th>{copy.operation}</th><th>{copy.request}</th><th>{copy.bookId}</th><th>{copy.chapterId}</th><th>{copy.status}</th><th>{copy.results}</th><th>{copy.duration}</th><th>{copy.time}</th></tr></thead><tbody>
      {data.logs.map(log => <tr key={log.id} data-novel-log-id={log.id}>
        <td>{operationLabel(log.operation)}</td><td><strong>{log.query || "—"}</strong>{log.errorCode && <small>{log.errorCode}</small>}</td><td><small>{log.bookId || "—"}</small></td><td><small>{log.chapterId || "—"}</small></td>
        <td><span data-log-status={log.statusCode >= 400 ? "error" : "ok"}>{log.statusCode} · {log.statusCode >= 400 ? copy.error : copy.ok}</span></td><td>{log.resultCount}</td><td>{log.elapsedMs} ms</td><td><time dateTime={log.createdAt}>{new Date(log.createdAt).toLocaleString()}</time></td>
      </tr>)}
    </tbody></table></div>
    {!data.logs.length && <p>{copy.noLogs}</p>}
    {data.hasMore && <button className="manga-button" type="button" disabled={busy} onClick={() => void load(filters, true)}>{copy.more}</button>}
  </div>;
}
