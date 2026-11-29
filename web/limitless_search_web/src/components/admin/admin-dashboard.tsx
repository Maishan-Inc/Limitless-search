"use client";

import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCheck,
  CircleCheck,
  FileStack,
  FileText,
  ListChecks,
  Settings2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AdminDashboardPreview } from "@/lib/admin-preview";
import { useLanguage } from "@/lib/i18n";
import { formatRankingVersionName } from "@/lib/admin-rankings-i18n";
import { formatAdminDate, getAdminCopy } from "@/lib/admin-i18n";

type AdminDashboardProps = {
  preview: AdminDashboardPreview;
  adminBasePath: string;
};
const panel =
  "rounded-2xl border border-neutral-200/80 bg-white dark:border-neutral-800 dark:bg-neutral-950";
const muted = "text-neutral-500 dark:text-neutral-400";

export function AdminDashboard({
  preview,
  adminBasePath,
}: AdminDashboardProps) {
  const { language } = useLanguage();
  const copy = getAdminCopy(language);
  const versionName = (name: string, sourceType?: "ai" | "manual" | "clone") =>
    formatRankingVersionName(name, language, sourceType);
  const number = (value: number) =>
    new Intl.NumberFormat(language === "zh" ? "zh-CN" : language).format(value);
  const summary = [
    {
      label: copy.totalVersions,
      value: number(preview.totalVersions),
      icon: FileStack,
    },
    {
      label: copy.drafts,
      value: number(preview.draftCount),
      icon: FileText,
    },
    {
      label: copy.pending,
      value: number(preview.pendingCount),
      icon: ListChecks,
    },
    {
      label: copy.live,
      value: preview.liveVersion ? copy.liveYes : copy.liveNo,
      hint: preview.liveVersion
        ? versionName(preview.liveVersion.name, preview.liveVersion.sourceType)
        : copy.noVersions,
      icon: CircleCheck,
    },
  ];
  const services = [
    { label: copy.aiSuggestions, state: preview.aiState, icon: Sparkles },
    { label: copy.captcha, state: preview.captchaState, icon: ShieldCheck },
    {
      label: copy.automation,
      state: preview.automationEnabled ? "enabled" : "disabled",
      icon: Bot,
    },
  ] as const;
  return (
    <div className="space-y-6">
      <section
        aria-label={copy.overview}
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {summary.map(({ label, value, hint, icon: Icon }) => (
          <article key={label} className={`${panel} min-w-0 p-5`}>
            <div className="flex items-center justify-between gap-3">
              <p className={`text-xs font-medium ${muted}`}>{label}</p>
              <Icon
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-neutral-400"
              />
            </div>
            <div
              className="mt-4 truncate text-[28px] font-semibold tracking-tight"
              title={value}
            >
              {value}
            </div>
            {hint ? (
              <p title={hint} className={`mt-2 truncate text-xs ${muted}`}>
                {hint}
              </p>
            ) : null}
          </article>
        ))}
      </section>

      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.8fr)_minmax(270px,1fr)]">
        <div className="min-w-0 space-y-6">
          <section className={`${panel} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-5 dark:border-neutral-800 sm:px-6">
              <div>
                <h2 className="text-sm font-semibold">{copy.recentVersions}</h2>
              </div>
              <Link
                href={`${adminBasePath}/rankings`}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                {copy.viewAll}
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Link>
            </div>
            {preview.recentVersions.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead className="bg-neutral-50/80 text-neutral-400 dark:bg-neutral-900/50">
                    <tr>
                      <th scope="col" className="px-6 py-3 font-medium">
                        {copy.version}
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        {copy.source}
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        {copy.status}
                      </th>
                      <th scope="col" className="px-6 py-3 font-medium">
                        {copy.updated}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {preview.recentVersions.map((version) => (
                      <tr
                        key={version.id}
                        className="hover:bg-neutral-50/70 dark:hover:bg-neutral-900/50"
                      >
                        <td className="max-w-[220px] px-6 py-4">
                          <Link
                            href={`${adminBasePath}/rankings`}
                            className="line-clamp-2 font-medium hover:text-emerald-700 dark:hover:text-emerald-400"
                          >
                            {versionName(version.name, version.sourceType)}
                          </Link>
                        </td>
                        <td className={`whitespace-nowrap px-3 py-4 ${muted}`}>
                          {copy[version.sourceType]}
                        </td>
                        <td className="px-3 py-4">
                          <span
                            className={`inline-flex whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium ${version.statusCode === "published" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400" : version.statusCode === "draft" ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400" : "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-400"}`}
                          >
                            {copy[version.statusCode]}
                          </span>
                        </td>
                        <td className={`whitespace-nowrap px-6 py-4 ${muted}`}>
                          {formatAdminDate(version.updatedAt, language)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex min-h-64 flex-col items-center justify-center px-5 py-10 text-center">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-50 text-neutral-400 dark:bg-neutral-900">
                  <FileStack aria-hidden="true" className="h-5 w-5" />
                </span>
                <h3 className="text-sm font-medium">{copy.noVersions}</h3>
                <p className={`mt-2 text-xs leading-6 ${muted}`}>
                  {copy.noVersionsDescription}
                </p>
                <Link
                  href={`${adminBasePath}/rankings`}
                  className="mt-5 inline-flex items-center gap-2 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  {copy.manageRankings}
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </section>
          <section className={`${panel} p-5 sm:p-6`}>
            <div className="mb-4 flex items-center gap-2">
              <ArrowDownToLine
                aria-hidden="true"
                className="h-4 w-4 text-emerald-600"
              />
              <h2 className="text-sm font-semibold">
                {copy.latestPublication}
              </h2>
            </div>
            {preview.liveVersion ? (
              <div>
                <p className="text-lg font-semibold">
                  {versionName(
                    preview.liveVersion.name,
                    preview.liveVersion.sourceType,
                  )}
                </p>
                <dl
                  className={`mt-4 flex flex-wrap gap-x-8 gap-y-3 text-xs ${muted}`}
                >
                  <div>
                    <dt className="mb-1 text-neutral-400">
                      {copy.publishedAt}
                    </dt>
                    <dd>
                      {formatAdminDate(
                        preview.liveVersion.publishedAt,
                        language,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="mb-1 text-neutral-400">{copy.operator}</dt>
                    <dd>{preview.liveVersion.operator || copy.notAvailable}</dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-xl bg-neutral-50 p-4 dark:bg-neutral-900">
                <CheckCheck
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                />
                <div>
                  <p className="text-sm font-medium">{copy.liveNo}</p>
                  <p className={`mt-1 text-xs leading-6 ${muted}`}>
                    {copy.noPublishedDescription}
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
        <aside className="min-w-0 space-y-6">
          <section className={`${panel} p-5 sm:p-6`}>
            <h2 className="mb-5 text-sm font-semibold">{copy.quickActions}</h2>
            <div className="space-y-3">
              {[
                {
                  href: "rankings",
                  title: copy.manageRankings,
                  icon: ListChecks,
                },
                {
                  href: "settings",
                  title: copy.configure,
                  icon: Settings2,
                },
              ].map(({ href, title, icon: Icon }) => (
                <Link
                  key={href}
                  href={`${adminBasePath}/${href}`}
                  className="group flex items-center gap-3 rounded-xl border border-neutral-200/80 p-3.5 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 dark:border-neutral-800 dark:hover:border-emerald-800 dark:hover:bg-emerald-500/5"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-50 text-neutral-500 group-hover:text-emerald-700 dark:bg-neutral-900 dark:group-hover:text-emerald-400">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold">{title}</p>
                  </div>
                  <ArrowUpRight
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-neutral-400"
                  />
                </Link>
              ))}
            </div>
          </section>
          <section className={`${panel} p-5 sm:p-6`}>
            <div className="mb-5 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {copy.serviceConfiguration}
              </h2>
              <Link
                href={`${adminBasePath}/settings`}
                aria-label={copy.openSettings}
                className="rounded p-1 text-neutral-400 hover:text-emerald-600"
              >
                <Settings2 aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
            <dl className="space-y-4">
              {services.map(({ label, state, icon: Icon }) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-3"
                >
                  <dt className={`flex items-center gap-2 text-xs ${muted}`}>
                    <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    {label}
                  </dt>
                  <dd
                    className={`shrink-0 text-[11px] font-medium ${state === "enabled" ? "text-emerald-700 dark:text-emerald-400" : state === "needsConfiguration" ? "text-amber-700 dark:text-amber-400" : muted}`}
                  >
                    {copy[state]}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="px-1">
            <p className="text-xs font-medium text-neutral-400">
              {copy.account}
            </p>
            <p className={`mt-2 text-xs leading-6 ${muted}`}>
              {copy.lastLogin}
              <br />
              {formatAdminDate(preview.lastLoginAt, language)}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
