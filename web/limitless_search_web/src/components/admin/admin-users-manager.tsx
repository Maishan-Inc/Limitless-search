"use client";
import { fetchSiteApi } from "@/lib/site-api";
import { Select } from "@/components/ui/select";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Pencil, RefreshCw, Search, ShieldCheck, Trash2, Users, X } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { formatAdminDate } from "@/lib/admin-i18n";
import { memberCopy, memberError } from "@/lib/member-i18n";
import type { SiteUser, UserWorkspace } from "@/lib/member-types";

const inputClass = "w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-neutral-600 dark:border-neutral-800 dark:bg-neutral-950 dark:focus:border-neutral-400";
const buttonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium transition-colors hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-800 dark:hover:bg-neutral-900";

type UserValues = Pick<SiteUser, "displayName" | "level" | "groupName" | "status">;

export function AdminUsersManager({ workspace }: { workspace: UserWorkspace }) {
  const { language } = useLanguage();
  const copy = memberCopy(language);
  const [data, setData] = useState(workspace);
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("");
  const [filter, setFilter] = useState({ keyword: "", status: "" });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<"saved" | "deleted" | "">("");
  const [selected, setSelected] = useState<SiteUser | null>(null);
  const [mode, setMode] = useState<"edit" | "ban" | "delete">("edit");
  const [values, setValues] = useState<UserValues>({ displayName: "", level: 1, groupName: "", status: "active" });
  const [dialogError, setDialogError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal();
    if (!selected && dialog.current?.open) dialog.current.close();
  }, [selected]);

  async function reload(page = data.page, activeFilter = filter) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetchSiteApi(`/api/admin/users?${new URLSearchParams({ ...activeFilter, page: String(page) })}`, { signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "network");
      if (controller.signal.aborted) return;
      setData(result);
      setFilter(activeFilter);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "network");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function open(user: SiteUser, nextMode: "edit" | "delete") {
    setValues({ displayName: user.displayName, level: user.level, groupName: user.groupName, status: user.status });
    setMode(nextMode);
    setSelected(user);
    setDialogError("");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!selected || busy) return;
    if (mode === "edit" && values.status === "banned" && selected.status !== "banned") {
      setMode("ban");
      return;
    }
    setBusy(true);
    setDialogError("");
    try {
      const response = await fetchSiteApi("/api/admin/users", { method: mode === "delete" ? "DELETE" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: selected.id, ...(mode === "delete" ? {} : { values }) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "network");
      setNotice(mode === "delete" ? "deleted" : "saved");
      setSelected(null);
      await reload(mode === "delete" && data.users.length === 1 ? Math.max(1, data.page - 1) : data.page);
    } catch (failure) {
      setDialogError(failure instanceof Error ? failure.message : "network");
    } finally { setBusy(false); }
  }

  return <div className="space-y-5">
    <p className="text-sm leading-6 text-neutral-500 dark:text-neutral-400">{copy.usersIntro}</p>
    <div className="grid grid-cols-3 divide-x divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
      {([[copy.total, data.stats.total, Users], [copy.active, data.stats.active, ShieldCheck], [copy.banned, data.stats.banned, Users]] as const).map(([label, count, Icon]) => <div key={label} className="px-4 py-4 sm:px-6"><div className="flex items-center justify-between gap-2 text-xs text-neutral-500"><span>{label}</span><Icon size={16} className="hidden sm:block" /></div><p className="mt-2 text-2xl font-semibold tabular-nums">{count}</p></div>)}
    </div>
    <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
      <form className="flex flex-wrap items-center gap-2 border-b border-neutral-100 p-4 dark:border-neutral-800" onSubmit={event => { event.preventDefault(); void reload(1, { keyword, status }); }}>
        <label className="relative min-w-44 flex-1 sm:max-w-sm"><span className="sr-only">{copy.search}</span><Search size={15} className="absolute left-3 top-3.5 text-neutral-400" /><input value={keyword} onChange={event => setKeyword(event.target.value)} maxLength={120} placeholder={copy.searchPlaceholder} className={`${inputClass} pl-9`} /></label>
        <label><span className="sr-only">{copy.status}</span><Select aria-label={copy.status} value={status} onValueChange={value => setStatus(value)} className={inputClass}><option value="">{copy.allStatuses}</option><option value="active">{copy.active}</option><option value="banned">{copy.banned}</option></Select></label>
        <button type="submit" disabled={loading} className={buttonClass}>{copy.search}</button>
        <button type="button" onClick={() => void reload()} disabled={loading} className={buttonClass}><RefreshCw size={14} className={loading ? "animate-spin" : ""} />{copy.refresh}</button>
      </form>
      {error && <p role="alert" className="border-b border-neutral-200 px-4 py-3 text-sm dark:border-neutral-800">{memberError(copy, error)}</p>}
      {notice && <p role="status" className="border-b border-neutral-100 px-4 py-3 text-xs text-neutral-500 dark:border-neutral-800">{copy[notice]}</p>}
      <div className="overflow-x-auto" aria-busy={loading}>
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="bg-neutral-50 text-neutral-500 dark:bg-neutral-900/50"><tr>{[copy.account, copy.email, copy.group, copy.level, copy.status, copy.lastLogin, copy.edit].map(label => <th key={label} className="whitespace-nowrap px-4 py-3 font-medium">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {data.users.map(user => <tr key={user.id} className="hover:bg-neutral-50/60 dark:hover:bg-neutral-900/40">
              <td className="max-w-[240px] px-4 py-4"><p className="truncate font-semibold" title={user.displayName || user.nickname || user.username}>{user.displayName || user.nickname || user.username}</p><p className="mt-1 truncate text-[11px] text-neutral-400">#{user.id} · {user.username}</p></td>
              <td className="max-w-[220px] truncate px-4 py-4" title={user.email || undefined}>{user.email || copy.unavailableField}</td>
              <td className="max-w-[150px] truncate px-4 py-4">{user.groupName}</td><td className="whitespace-nowrap px-4 py-4 font-medium">Lv. {user.level}</td>
              <td className="px-4 py-4"><span className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] ${user.status === "banned" ? "border-neutral-500 text-neutral-700 dark:text-neutral-300" : "border-neutral-200 text-neutral-500 dark:border-neutral-700"}`}>{copy[user.status]}</span></td>
              <td className="whitespace-nowrap px-4 py-4 text-neutral-500">{formatAdminDate(user.lastLoginAt, language)}</td>
              <td className="px-4 py-4"><div className="flex gap-2"><button type="button" onClick={() => open(user, "edit")} className={buttonClass} aria-label={`${copy.edit} ${user.username}`}><Pencil size={13} />{copy.edit}</button><button type="button" onClick={() => open(user, "delete")} className={buttonClass} aria-label={`${copy.remove} ${user.username}`}><Trash2 size={13} /></button></div></td>
            </tr>)}
            {!data.users.length && <tr><td colSpan={7} className="px-4 py-14 text-center"><Users size={25} className="mx-auto mb-3 text-neutral-300" /><p className="font-medium">{copy.noUsers}</p><p className="mt-2 text-neutral-400">{copy.noUsersHint}</p></td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-4 border-t border-neutral-100 px-4 py-3 text-xs dark:border-neutral-800"><span className="text-neutral-400">{copy.total} · {data.total}</span><div className="flex items-center gap-3"><button type="button" className={buttonClass} disabled={loading || data.page <= 1} onClick={() => void reload(data.page - 1)} aria-label={copy.previous}><ChevronLeft size={14} /></button><span className="tabular-nums">{data.page} / {data.pages}</span><button type="button" className={buttonClass} disabled={loading || data.page >= data.pages} onClick={() => void reload(data.page + 1)} aria-label={copy.next}><ChevronRight size={14} /></button></div></div>
    </section>
    <p className="text-xs leading-6 text-neutral-400">{copy.snapshot}</p>
    <dialog ref={dialog} aria-labelledby="user-dialog-title" onCancel={event => { if (busy) event.preventDefault(); else setSelected(null); }} onClose={() => { if (!busy) setSelected(null); }} className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-auto rounded-2xl border border-neutral-200 bg-white p-0 text-neutral-900 shadow-xl backdrop:bg-black/45 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100">
      <form onSubmit={save}><div className="flex items-center justify-between border-b border-neutral-100 px-6 py-5 dark:border-neutral-800"><h2 id="user-dialog-title" className="font-semibold">{mode === "delete" ? copy.remove : mode === "ban" ? copy.banned : copy.edit} · {selected?.username}</h2><button type="button" aria-label={copy.close} className="rounded-lg p-1 text-neutral-400" disabled={busy} onClick={() => setSelected(null)}><X size={18} /></button></div>
        <div className="space-y-5 px-6 py-5">
          {mode === "edit" ? <>
            <label className="block text-xs font-medium">{copy.displayName}<input value={values.displayName} maxLength={80} placeholder={copy.displayNameHint} onChange={event => setValues({ ...values, displayName: event.target.value })} className={`${inputClass} mt-2`} /></label>
            <div className="grid grid-cols-2 gap-4"><label className="block text-xs font-medium">{copy.level}<Select aria-label={copy.level} value={values.level} onValueChange={value => setValues({ ...values, level: Number(value) })} className={`${inputClass} mt-2`}>{[1, 2, 3, 4, 5, 6].map(level => <option key={level} value={level}>Lv. {level}</option>)}</Select></label><label className="block text-xs font-medium">{copy.status}<Select aria-label={copy.status} value={values.status} onValueChange={value => setValues({ ...values, status: value as SiteUser["status"] })} className={`${inputClass} mt-2`}><option value="active">{copy.active}</option><option value="banned">{copy.banned}</option></Select></label></div>
            <label className="block text-xs font-medium">{copy.group}<input required value={values.groupName} maxLength={50} onChange={event => setValues({ ...values, groupName: event.target.value })} className={`${inputClass} mt-2`} /></label>
            <dl className="grid grid-cols-[1fr_1fr] gap-3 rounded-xl bg-neutral-50 p-4 text-xs dark:bg-neutral-900"><dt className="text-neutral-400">{copy.upstreamGroup}</dt><dd className="break-words">{selected?.upstreamGroup || copy.unavailableField}</dd><dt className="text-neutral-400">{copy.upstreamLevel}</dt><dd>{selected?.upstreamLevel == null ? copy.unavailableField : `Lv. ${selected.upstreamLevel}`}</dd></dl>
          </> : <p className="text-sm leading-7 text-neutral-500">{mode === "delete" ? copy.deleteHint : copy.banHint}</p>}
          {dialogError && <p role="alert" className="text-sm">{memberError(copy, dialogError)}</p>}
        </div><div className="flex justify-end gap-3 border-t border-neutral-100 px-6 py-4 dark:border-neutral-800"><button type="button" disabled={busy} className={buttonClass} onClick={() => mode === "ban" ? setMode("edit") : setSelected(null)}>{copy.cancel}</button><button type="submit" disabled={busy} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-black px-5 py-2 text-xs font-medium text-white disabled:opacity-40 dark:bg-white dark:text-black">{busy ? copy.saving : mode === "delete" ? copy.remove : copy.save}</button></div>
      </form>
    </dialog>
  </div>;
}
