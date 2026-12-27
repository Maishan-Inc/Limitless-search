"use client";

import { useRef, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Settings, X } from "lucide-react";
import { useTheme } from "next-themes";
import { useLanguage } from "@/lib/i18n";
import { getPublicCopy } from "@/lib/public-i18n";
import { COMMUNITY_LINKS, COMMUNITY_URL } from "@/lib/site-links";
import { siteCopy } from "@/lib/site-i18n";
import { LanguageSelect } from "./language-select";
import { MemberNav } from "./member/member-nav";
import { SiteLogo } from "./site-logo";
import "./navbar.css";

const subscribeToMount = () => () => {};
const labels = {
  zh: ["更新日志", "设置", "通用", "切换主题", "自动", "关闭"],
  "zh-TW": ["更新日誌", "設定", "一般", "切換主題", "自動", "關閉"],
  en: ["Release notes", "Settings", "General", "Theme", "System", "Close"],
  ja: ["更新履歴", "設定", "一般", "テーマ", "自動", "閉じる"],
  fr: ["Notes de version", "Paramètres", "Général", "Thème", "Système", "Fermer"],
  ru: ["История обновлений", "Настройки", "Общие", "Тема", "Системная", "Закрыть"],
};

export function Navbar({ search }: { search?: ReactNode } = {}) {
  const { setTheme, resolvedTheme, theme } = useTheme();
  const { language } = useLanguage();
  const ui = getPublicCopy(language), copy = siteCopy[language];
  const [updates, settings, general, toggle, system, close] = labels[language];
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useSyncExternalStore(subscribeToMount, () => true, () => false);
  const dark = mounted && resolvedTheme === "dark";

  return <header className="site-header community-header" data-search={search ? "compact" : undefined}>
    <div className="site-header-inner">
      <Link href={`/?lang=${language}`} className="site-header-brand" aria-label="FREEANIME.ORG"><SiteLogo /></Link>
      {search ? <div className="site-header-search">{search}</div> : <nav aria-label={copy.footer.categories}>
        <Link href={`/?lang=${language}`}>{copy.home}</Link>
        {COMMUNITY_LINKS.categories.map((url, i) => <a href={url} key={url}>{copy.footer.anime[i]}</a>)}
      </nav>}
      <div className="site-header-actions">
        <LanguageSelect label={ui.language} variant="header" />
        <button type="button" onClick={() => setTheme(dark ? "light" : "dark")} className="site-header-theme" aria-label={dark ? ui.lightMode : ui.darkMode} title={toggle}>
          <svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            {dark ? <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" /> : <>
              <circle cx="12" cy="12" r="4" /><path d="M12 4V2M12 22v-2M5.64 18.36l1.41-1.41M20 12h2M2 12h2M16.36 5.64l-1.41-1.41M7.05 7.05 5.64 5.64" />
            </>}
          </svg>
        </button>
        <a className="community-updates" href={COMMUNITY_URL + "/release-notes"} title={updates} aria-label={updates}>
          <svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h8M8 9h2" />
          </svg>
        </a>
        <button className="community-settings" type="button" title={settings} aria-label={settings} onClick={() => dialog.current?.showModal()}><Settings size={19} /></button>
        <div className="community-member"><MemberNav /></div>
      </div>
    </div>
    <dialog ref={dialog} className="community-preferences" aria-label={settings}>
      <div><strong>{settings}</strong><button type="button" aria-label={close} onClick={() => dialog.current?.close()}><X size={18} /></button></div>
      <h2>{general}</h2>
      <section><h3>{ui.language}</h3><LanguageSelect label={ui.language} /></section>
      <section><h3>{toggle}</h3>{["system", "dark", "light"].map((mode, i) => <button key={mode} type="button" aria-pressed={mounted && theme === mode} onClick={() => setTheme(mode)}>{[system, ui.darkMode, ui.lightMode][i]}</button>)}</section>
    </dialog>
  </header>;
}
