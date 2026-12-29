"use client";
import { CloudflareChallengeError, fetchSiteApi, siteChallengeText } from "@/lib/site-api";

import { SiteLogo } from "@/components/site-logo";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowUpRight, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useLanguage, languageToLocale } from "@/lib/i18n";
import { memberCopy } from "@/lib/member-i18n";
import type { SiteUser } from "@/lib/member-types";
import { LanguageSelect } from "@/components/language-select";

export function MemberAccount({ user }: { user: SiteUser }) {
  const { language } = useLanguage(), copy = memberCopy(language);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const name = user.displayName || user.nickname || user.username;
  async function logout() {
    if (busy) return;
    setBusy(true); setError("");
    try { const response = await fetchSiteApi("/api/auth/logout", { method: "POST" }); if (!response.ok) throw new Error(); window.location.assign("/"); }
    catch (error) { setBusy(false); setError(error instanceof CloudflareChallengeError ? siteChallengeText[language] : copy.network); }
  }
  const rows = [[copy.username, user.username], [copy.nickname, user.nickname || copy.unavailableField], [copy.email, user.email || copy.unavailableField], [copy.upstreamGroup, user.upstreamGroup || copy.unavailableField], [copy.upstreamLevel, user.upstreamLevel === null ? copy.unavailableField : `Lv. ${user.upstreamLevel}`], [copy.source, user.issuer]];
  return <div className="min-h-screen bg-[#fafafa] text-neutral-900 dark:bg-[#0b0b0b] dark:text-neutral-100"><header className="flex min-h-20 items-center justify-between gap-3 border-b border-neutral-200 bg-white px-5 dark:border-neutral-800 dark:bg-neutral-950 sm:px-10"><Link href="/" className="shrink-0 text-base sm:text-lg"><SiteLogo /></Link><LanguageSelect compact /></header>
    <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-16"><Link href="/" className="mb-9 inline-flex items-center gap-2 text-xs text-neutral-500"><ArrowLeft size={14} />{copy.home}</Link><div className="flex flex-wrap items-center gap-5"><span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-neutral-200 bg-white text-2xl font-semibold dark:border-neutral-800 dark:bg-neutral-900">{name.slice(0, 1).toUpperCase()}</span><div className="min-w-0 flex-1"><p className="mb-1 text-[10px] tracking-widest text-neutral-400">{copy.account}</p><h1 className="break-words text-2xl font-semibold tracking-tight">{name}</h1></div><button onClick={logout} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 px-4 py-2.5 text-xs font-medium dark:border-neutral-800 disabled:opacity-40"><LogOut size={15} />{busy ? copy.saving : copy.logout}</button></div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2"><div className="flex items-center justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-950"><div><p className="text-xs text-neutral-400">{copy.level}</p><p className="mt-2 text-3xl font-semibold">Lv. {user.level}</p></div><ShieldCheck size={25} strokeWidth={1.3} className="text-neutral-400" /></div><div className="flex items-center justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-950"><div><p className="text-xs text-neutral-400">{copy.group}</p><p className="mt-3 text-xl font-semibold">{user.groupName}</p></div><UserRound size={24} strokeWidth={1.3} className="text-neutral-400" /></div></div>
      <section className="mt-7 overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"><div className="border-b border-neutral-100 px-6 py-6 dark:border-neutral-900"><h2 className="text-sm font-semibold">{copy.profile}</h2><p className="mt-2 text-xs leading-6 text-neutral-500">{copy.profileIntro}</p></div><dl className="divide-y divide-neutral-100 px-6 dark:divide-neutral-900">{rows.map(([label, value]) => <div key={label} className="grid gap-2 py-5 text-xs sm:grid-cols-[180px_1fr]"><dt className="text-neutral-400">{label}</dt><dd className="break-all font-medium">{value}</dd></div>)}</dl></section>
      <p className="mt-5 text-[11px] leading-6 text-neutral-400">{copy.snapshot}</p><div className="mt-6 flex flex-wrap gap-x-7 gap-y-2 text-[10px] text-neutral-400"><span>{copy.joined} · {new Date(user.createdAt).toLocaleDateString(languageToLocale(language))}</span><span>{copy.lastLogin} · {new Date(user.lastLoginAt).toLocaleString(languageToLocale(language))}</span></div><a href={`${user.issuer}/user/apps`} target="_blank" rel="noopener noreferrer" className="mt-7 inline-flex items-center gap-2 text-xs font-medium text-neutral-500">{copy.source} · {copy.account}<ArrowUpRight size={13} /></a>{error && <p role="alert" className="mt-5 text-xs">{error}</p>}
    </main></div>;
}
