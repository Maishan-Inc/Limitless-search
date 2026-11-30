"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  LayoutDashboard,
  Menu,
  Moon,
  Settings2,
  Users,
  Fingerprint,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
import { AdminLogoutButton } from "@/components/admin/admin-logout-button";
import { AdminWordmark } from "@/components/admin/admin-wordmark";
import { LanguageSelect } from "@/components/language-select";
import { useLanguage } from "@/lib/i18n";
import { getAdminCopy } from "@/lib/admin-i18n";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { novelRequestLogCopy } from "@/lib/novel-request-log-i18n";

type AdminShellProps = {
  section: "dashboard" | "rankings" | "settings" | "users" | "oauth" | "manga-logs" | "novel-logs";
  currentUserEmail?: string;
  adminBasePath?: string;
  children: ReactNode;
};

export function AdminShell({
  section,
  currentUserEmail,
  adminBasePath = "/admin",
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const { language } = useLanguage();
  const copy = getAdminCopy(language);
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const title =
    section === "dashboard"
      ? copy.overview
      : section === "rankings"
        ? copy.rankings
        : section === "users" ? copy.users : section === "oauth" ? copy.oauth : section === "manga-logs" ? mangaUnifiedCopy[language].logs : section === "novel-logs" ? novelRequestLogCopy[language].title : copy.settings;
  const items = [
    { href: "/dashboard", label: copy.overview, icon: LayoutDashboard },
    { href: "/rankings", label: copy.rankings, icon: BarChart3 },
    { href: "/users", label: copy.users, icon: Users },
    { href: "/oauth", label: copy.oauth, icon: Fingerprint },
    { href: "/manga-logs", label: mangaUnifiedCopy[language].logs, icon: Search },
    { href: "/novel-logs", label: novelRequestLogCopy[language].title, icon: Search },
    { href: "/settings", label: copy.settings, icon: Settings2 },
  ];

  useEffect(() => {
    document.title = `${title} | FREEANIME.ORG`;
  }, [title]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const sidebar = (mobile = false) => (
    <div className="flex h-full flex-col bg-white dark:bg-neutral-950">
      <div className="flex h-[72px] shrink-0 items-center justify-between px-6">
        <Link
          href={`${adminBasePath}/dashboard`}
          onClick={() => setOpen(false)}
          className="inline-flex min-w-0 items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600"
        >
          <AdminWordmark />
        </Link>
        {mobile && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={copy.closeNavigation}
            className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>
      <nav aria-label={copy.siteManagement} className="space-y-1 px-3 pt-5">
        {items.map((item) => {
          const href = `${adminBasePath}${item.href}`;
          const active = pathname === href;
          const Icon = item.icon;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              onClick={() => setOpen(false)}
              className={`group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${active ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300" : "text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white"}`}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{item.label}</span>
              {active && (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
              )}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto px-4 pb-5 pt-8">
        <Link
          href="/"
          className="flex items-center justify-between rounded-xl border border-neutral-200 px-3.5 py-3 text-sm font-medium text-neutral-600 transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
        >
          {copy.returnHome}
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <div className="mt-5 border-t border-neutral-100 pt-5 dark:border-neutral-800">
          <div className="flex min-w-0 items-center gap-3 px-1">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-sm font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
            >
              {currentUserEmail?.slice(0, 1).toUpperCase() || "F"}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] text-neutral-400">
                {copy.currentAdmin}
              </p>
              <p
                title={currentUserEmail}
                className="truncate text-xs font-medium text-neutral-700 dark:text-neutral-200"
              >
                {currentUserEmail}
              </p>
            </div>
          </div>
          <div className="mt-4">
            <AdminLogoutButton adminBasePath={adminBasePath} />
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-neutral-900 dark:bg-[#0c0d10] dark:text-neutral-100">
      <a
        href="#admin-content"
        className="sr-only z-[100] rounded-lg bg-emerald-700 p-3 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        {copy.skipContent}
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-neutral-200/80 dark:border-neutral-800 lg:block">
        {sidebar()}
      </aside>
      <div className="min-w-0 lg:pl-60">
        <header className="sticky top-0 z-20 flex min-h-[72px] items-center justify-between gap-3 border-b border-neutral-200/80 bg-white/95 px-4 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/95 sm:px-7 xl:px-10">
          <div className="flex min-w-0 items-center gap-3">
            <button
              ref={menuRef}
              type="button"
              onClick={() => setOpen(true)}
              aria-label={copy.openNavigation}
              aria-expanded={open}
              aria-controls="admin-mobile-navigation"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 dark:border-neutral-800 dark:text-neutral-300 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 text-xs sm:flex">
              <span className="text-neutral-400">{copy.console}</span>
              <ChevronRight
                aria-hidden="true"
                className="h-3.5 w-3.5 text-neutral-300 dark:text-neutral-600"
              />
              <span className="font-medium text-neutral-700 dark:text-neutral-200">
                {title}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <LanguageSelect compact />
            <button
              type="button"
              onClick={() =>
                setTheme(resolvedTheme === "dark" ? "light" : "dark")
              }
              aria-label={
                resolvedTheme === "dark" ? copy.lightTheme : copy.darkTheme
              }
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <Link
              href="/"
              aria-label={copy.returnHome}
              className="hidden h-10 items-center gap-2 rounded-lg border border-neutral-200 px-3 text-xs font-medium text-neutral-600 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900 md:inline-flex"
            >
              {copy.returnHome}
              <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>
        <main
          id="admin-content"
          className="mx-auto w-full max-w-[1560px] px-4 py-7 sm:px-7 lg:py-9 xl:px-10"
        >
          <div className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">
              {title}
            </h1>
          </div>
          {children}
        </main>
      </div>
      <dialog
        id="admin-mobile-navigation"
        ref={dialogRef}
        aria-label={copy.siteManagement}
        onCancel={() => setOpen(false)}
        onClose={() => {
          setOpen(false);
          menuRef.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(288px,85vw)] max-w-none border-0 bg-transparent p-0 text-inherit shadow-2xl backdrop:bg-black/45"
      >
        {sidebar(true)}
      </dialog>
    </div>
  );
}
