"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRight, ArrowUpRight, BookDown, BookOpen, ChevronDown, Cloud,
  FileText, GitBranch, Github, HardDrive, Languages, LibraryBig, Link2,
} from "lucide-react";
import type { HomeSearchType } from "@/lib/home-search";
import { useLanguage } from "@/lib/i18n";
import { LANGUAGE_CODES } from "@/lib/locale";
import { mangaContentLanguageName } from "@/lib/manga-language-i18n";
import { mangaBookshelfHref } from "@/lib/manga/routes";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { siteChallengeText } from "@/lib/site-api";
import { novelCopy } from "@/lib/novels/copy";
import { siteCopy } from "@/lib/site-i18n";
import { PROJECT_ISSUES, PROJECT_NEW_ISSUE } from "@/lib/site-links";
import { HomeNovelPreview } from "./home-novel-preview";
import { useMangaSourceSettings } from "./manga/source-settings";

const technologies = [
  { name: "Next.js 16", logo: "next-hei" },
  { name: "React 19", logo: "React-hei" },
  { name: "TypeScript", logo: "typescript" },
  { name: "Go", logo: "golang-hei" },
  { name: "PostgreSQL", logo: "postgresql" },
] as const;

function FeatureArt({ type }: { type: HomeSearchType }) {
  return <div className={`home-art home-art-${type}`} aria-hidden="true">
    {type === "cloud" && <>
      <span className="home-source-node"><HardDrive /></span>
      <span className="home-folder"><i className="home-folder-back" /><i className="home-folder-sheet" /><i className="home-folder-front"><Cloud /></i></span>
      <span className="home-source-node"><Link2 /></span>
    </>}
    {type === "manga" && <div className="home-panels"><i /><i /><i /></div>}
    {type === "novel" && <div className="home-book"><span className="home-book-cover"><b>Aa</b><i /></span><span className="home-export"><BookDown size={14} />EPUB</span></div>}
  </div>;
}

function SearchCard({ type, title, description, onChoose, children }: {
  type: HomeSearchType; title: string; description: string; onChoose: (type: HomeSearchType) => void; children: ReactNode;
}) {
  return <article className="home-feature-card" data-home-route-card>
    <FeatureArt type={type} />
    <div className="home-card-content">
      <div className="home-card-copy">
        <h3><button type="button" aria-controls="search-anchor-inline" onClick={() => onChoose(type)}>
          {title}<span className="home-card-arrow"><ArrowRight size={17} aria-hidden="true" /></span>
        </button></h3>
        <p>{description}</p>
      </div>
      <div className="home-card-meta">{children}</div>
    </div>
  </article>;
}

export function HomeShowcase({ mangaPath, onChoose }: { mangaPath: string; onChoose: (type: HomeSearchType) => void }) {
  const { language, t } = useLanguage();
  const copy = siteCopy[language], feature = copy.features;
  const novel = novelCopy[language];
  const settings = useMangaSourceSettings();
  const languages = LANGUAGE_CODES.filter(code => settings.sources.some(source => source.enabled && source.contentLanguages.includes(code)));
  const drives = [t.drives.baidu, t.drives.aliyun, t.drives.quark, t.drives.tianyi, t.drives.pan115, t.drives.xunlei, t.drives.uc, t.drives.yidong, t.drives.pikpak, t.drives.pan123, t.drives.google, t.drives.magnet, t.drives.ed2k];

  return <div className="home-experience" id="download">
    <section aria-labelledby="home-experience-title">
      <div className="home-section-heading">
        <h2 id="home-experience-title">{feature.title}</h2>
        <Link className="home-text-link" href={mangaBookshelfHref(mangaPath, language)}>
          <LibraryBig size={16} aria-hidden="true" />{copy.bookshelf}<ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="home-feature-grid">
        <SearchCard type="cloud" title={feature.cloudTitle} description={feature.cloudText} onChoose={onChoose}>
          <details>
            <summary><HardDrive size={15} aria-hidden="true" />{feature.driveTypes}<ChevronDown size={14} aria-hidden="true" /></summary>
            <ul>{drives.map(name => <li key={name}>{name}</li>)}</ul>
          </details>
        </SearchCard>
        <SearchCard type="manga" title={feature.mangaTitle} description={feature.mangaText} onChoose={onChoose}>
          <details>
            <summary><Languages size={15} aria-hidden="true" />{copy.supportedLanguages}<ChevronDown size={14} aria-hidden="true" /></summary>
            {!settings.loaded ? <p role="status">{t.search.loading}</p> : languages.length
              ? <ul>{languages.map(code => <li key={code}>{mangaContentLanguageName(code, language)}</li>)}</ul>
              : <p>{settings.challengeStatus ? siteChallengeText[language] : mangaUnifiedCopy[language].unavailable}</p>}
          </details>
        </SearchCard>
        <SearchCard type="novel" title={feature.novelTitle} description={feature.novelText} onChoose={onChoose}>
          <details>
            <summary><BookOpen size={15} aria-hidden="true" />{novel.range}<ChevronDown size={14} aria-hidden="true" /></summary>
            <ul>{[novel.current, novel.custom, novel.all].map(range => <li key={range}>{range}</li>)}</ul>
            <p>{novel.note}</p>
          </details>
        </SearchCard>
        <HomeNovelPreview />
      </div>
    </section>

    <aside className="home-feedback-card" aria-labelledby="home-feedback-title" data-home-route-loop="feedback">
      <div className="home-feedback-copy">
        <h2 id="home-feedback-title">{feature.communityTitle}</h2>
        <p>{feature.communityText}</p>
        <div className="home-feedback-actions">
          <a className="home-feedback-primary" href={PROJECT_NEW_ISSUE} target="_blank" rel="noopener noreferrer">
            <Github size={16} aria-hidden="true" />{feature.suggest}<ArrowUpRight size={15} aria-hidden="true" />
          </a>
          <a href={PROJECT_ISSUES} target="_blank" rel="noopener noreferrer">{feature.browseIssues}<ArrowRight size={15} aria-hidden="true" /></a>
        </div>
      </div>
      <div className="home-feedback-art" aria-hidden="true">
        <div className="home-issue-sheet"><FileText /><i /><i /></div>
        <div className="home-issue-sheet"><GitBranch /><i /><i /></div>
      </div>
      <ul className="home-feedback-technologies">{technologies.map(({ name, logo }) => <li key={name}>
        <span className="home-tech-logo" aria-hidden="true" style={{ maskImage: `url(/img/${logo}.svg)` }} />
        <span>{name}</span>
      </li>)}</ul>
    </aside>
  </div>;
}
