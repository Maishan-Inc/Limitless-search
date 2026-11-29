"use client";

import Link from "next/link";
import { ArrowUpRight, BookOpen, Cloud, LibraryBig } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { LANGUAGE_CODES } from "@/lib/locale";
import { siteCopy } from "@/lib/site-i18n";
import { mangaContentLanguageName } from "@/lib/manga-language-i18n";
import { mangaUnifiedCopy } from "@/lib/manga-unified-i18n";
import { mangaBookshelfHref } from "@/lib/manga/routes";
import { novelCopy } from "@/lib/novels/copy";
import { useMangaSourceSettings } from "./manga/source-settings";
import { ContentSkeleton } from "./ui/content-skeleton";

export function HomeShowcase({ mangaPath }: { mangaPath: string }) {
  const { language, t } = useLanguage(), copy = siteCopy[language], novel = novelCopy[language];
  const settings = useMangaSourceSettings();
  const languages = LANGUAGE_CODES.filter(code => settings.sources.some(source => source.enabled && source.contentLanguages.includes(code)));
  const drives = [t.drives.baidu, t.drives.aliyun, t.drives.quark, t.drives.tianyi, t.drives.pan115, t.drives.xunlei,
    t.drives.uc, t.drives.yidong, t.drives.pikpak, t.drives.pan123, t.drives.google, t.drives.magnet, t.drives.ed2k];
  return <section className="home-showcase" id="download" aria-label={copy.type}>
    <article className="home-cloud-feature" aria-labelledby="home-cloud-title">
      <div className="home-feature-heading"><Cloud aria-hidden="true" /><span aria-hidden="true">01</span></div>
      <h2 id="home-cloud-title">{copy.cloud}</h2>
      <ul className="home-drive-list">{drives.map(name => <li key={name}>{name}</li>)}</ul>
    </article>
    <article aria-labelledby="home-manga-title">
      <div className="home-feature-heading"><LibraryBig aria-hidden="true" /><span aria-hidden="true">02</span></div>
      <h2 id="home-manga-title">{copy.manga}</h2>
      <div className="home-feature-body">
        <p className="home-language-label">{copy.supportedLanguages}</p>
        {!settings.loaded ? <ContentSkeleton count={1} label={t.search.loading} /> : languages.length
          ? <ul className="home-language-list">{languages.map(code => <li key={code}>{mangaContentLanguageName(code, language)}</li>)}</ul>
          : <p>{mangaUnifiedCopy[language].unavailable}</p>}
        <Link href={mangaBookshelfHref(mangaPath, language)}>{copy.bookshelf}<ArrowUpRight size={14} aria-hidden="true" /></Link>
      </div>
    </article>
    <article aria-labelledby="home-novel-title">
      <div className="home-feature-heading"><BookOpen aria-hidden="true" /><span aria-hidden="true">03</span></div>
      <h2 id="home-novel-title">{novel.name}</h2>
      <p className="home-feature-body">{copy.novelIntro}</p>
    </article>
  </section>;
}
