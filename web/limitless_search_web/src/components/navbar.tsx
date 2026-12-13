"use client";

import { SiteLogo } from "@/components/site-logo";

import { useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Github, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useLanguage } from "@/lib/i18n";
import { getPublicCopy } from "@/lib/public-i18n";
import { PROJECT_REPOSITORY } from "@/lib/site-links";
import { LanguageSelect } from "@/components/language-select";
import { MemberNav } from "@/components/member/member-nav";

const subscribeToMount = () => () => {};

export function Navbar({ search }: { search?: ReactNode } = {}) {
  const { setTheme, resolvedTheme } = useTheme();
  const { language } = useLanguage();
  const ui = getPublicCopy(language);
  const mounted = useSyncExternalStore(subscribeToMount, () => true, () => false);
  const dark = mounted && resolvedTheme === "dark";

  return (
    <header className="site-header" data-search={search ? "compact" : undefined}>
      <div className="site-header-inner">
        <Link href={`/?lang=${language}`} className="site-header-brand" aria-label="FREEANIME.ORG">
          <SiteLogo />
        </Link>
        {search && <div className="site-header-search">{search}</div>}
        <div className="site-header-actions">
          <LanguageSelect label={ui.language} variant="header" />
          <button type="button" onClick={() => setTheme(dark ? "light" : "dark")} className="site-header-theme" aria-label={dark ? ui.lightMode : ui.darkMode}>
            {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
          <MemberNav />
          <a href={PROJECT_REPOSITORY} target="_blank" rel="noopener noreferrer" className="site-header-github" aria-label={ui.githubRepository} title={ui.githubRepository}>
            <Github size={18} aria-hidden="true" />
          </a>
        </div>
      </div>
    </header>
  );
}
