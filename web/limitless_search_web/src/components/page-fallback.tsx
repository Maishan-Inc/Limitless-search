"use client";

import Link from "next/link";
import { ArrowLeft, RotateCw, Search } from "lucide-react";
import { LanguageSelect } from "@/components/language-select";
import { useLanguage } from "@/lib/i18n";
import { getAdminCopy } from "@/lib/admin-i18n";

export function PageFallback({ reset }: { reset?: () => void }) {
  const { language } = useLanguage();
  const copy = getAdminCopy(language);
  return <main className="flex min-h-screen flex-col bg-neutral-50 px-6 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100"><div className="flex justify-end py-6"><LanguageSelect /></div><div className="m-auto max-w-lg pb-24 text-center"><span aria-hidden="true" className="mx-auto mb-7 flex h-14 w-14 items-center justify-center rounded-2xl border border-neutral-200 bg-white text-emerald-600 dark:border-neutral-800 dark:bg-neutral-900"><Search className="h-6 w-6" /></span>{!reset && <p className="mb-3 font-mono text-xs text-neutral-400">404</p>}<h1 className="text-2xl font-semibold tracking-tight">{reset ? copy.pageError : copy.notFound}</h1><p className="mt-3 text-sm leading-6 text-neutral-500 dark:text-neutral-400">{reset ? copy.pageErrorDescription : copy.notFoundDescription}</p><div className="mt-7 flex flex-wrap justify-center gap-3">{reset && <button type="button" onClick={reset} className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-3 text-sm font-medium text-white dark:bg-white dark:text-neutral-950"><RotateCw aria-hidden="true" className="h-4 w-4" />{copy.retry}</button>}<Link href="/" className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm font-medium dark:border-neutral-800 dark:bg-neutral-900"><ArrowLeft aria-hidden="true" className="h-4 w-4" />{copy.returnHome}</Link></div></div></main>;
}
