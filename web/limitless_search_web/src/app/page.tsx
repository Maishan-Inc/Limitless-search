import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import HomeClient from "@/components/unified-home-client";
import { getAdminPath, getSettingValue, settingDefinitions } from "@/lib/app-settings";
import { novelBasePath, novelHref } from "@/lib/novels/routes";
import { mangaBasePath } from "@/lib/manga/routes";
import { LANGUAGE_STORAGE_KEY, languageToLocale, resolveLanguagePreference } from "@/lib/i18n";
import { getPublicCopy } from "@/lib/public-i18n";
import { isInstalled } from "@/lib/install-state";
import { readRankingDataset } from "@/lib/rankings";
import { rankingsEnabled } from "@/lib/rankings-config";
import { novelCopy } from "@/lib/novels/copy";
import { mangaCopy } from "@/lib/manga-i18n";
import { siteCopy } from "@/lib/site-i18n";

export const dynamic = "force-dynamic";

const siteUrl = "https://search.freeanime.org";

type LangConfig = {
  title: string;
  description: string;
  keywords: string[];
  ogLocale: string;
};

type HomeSearchParams = { book?: string; chapter?: string; lang?: string; q?: string; auto?: string; type?: string; contentLanguage?: string; draft?: string };

const langMap: Record<string, LangConfig> = {
  "zh-CN": {
    title: "Limitless Search 无限搜索",
    description: "免费搜索网盘资源与多语漫画 无需登录 内置在线阅读器与本地书架",
    keywords: ["网盘搜索", "漫画搜索", "免费漫画", "无需登录", "在线阅读器", "本地书架"],
    ogLocale: "zh_CN",
  },
  "zh-TW": {
    title: "Limitless Search 無限搜尋",
    description: "免費搜尋網盤資源與多語漫畫 無需登入 內建線上閱讀器與本地書架",
    keywords: ["網盤搜尋", "漫畫搜尋", "免費漫畫", "無需登入", "線上閱讀器", "本地書架"],
    ogLocale: "zh_TW",
  },
  en: {
    title: "Limitless Search Cloud and Manga Search",
    description: "Search cloud resources and multilingual manga without logging in Read online and keep a local bookshelf",
    keywords: ["manga search", "cloud search", "online reader", "no login", "local bookshelf"],
    ogLocale: "en_US",
  },
  ja: {
    title: "Limitless Search 漫画 クラウド検索",
    description: "ログイン不要でクラウド資料と多言語の漫画を検索 オンラインリーダーと端末の本棚を利用できます",
    keywords: ["漫画検索", "オンラインリーダー", "ログイン不要", "クラウド検索"],
    ogLocale: "ja_JP",
  },
  ru: {
    title: "Limitless Search Поиск манги и облачных ресурсов",
    description: "Поиск облачных ресурсов и манги на разных языках без входа Онлайн-чтение и локальная книжная полка",
    keywords: ["поиск манги", "чтение онлайн", "без входа", "облачный поиск"],
    ogLocale: "ru_RU",
  },
  fr: {
    title: "Limitless Search Recherche cloud et manga",
    description: "Recherchez des ressources cloud et des mangas multilingues sans connexion Lecteur en ligne et bibliothèque locale",
    keywords: ["recherche manga", "lecture en ligne", "sans connexion", "recherche cloud"],
    ogLocale: "fr_FR",
  },
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<HomeSearchParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const requestHeaders = await headers();
  const cookieStore = await cookies();
  const language = resolveLanguagePreference(params?.lang, cookieStore.get(LANGUAGE_STORAGE_KEY)?.value, requestHeaders.get("accept-language"));
  const lang = languageToLocale(language);
  const config = langMap[lang];
  const mangaMode = params?.type === "manga";
  const novelMode = params?.type === "novel";
  const modeSuffix = novelMode ? "&type=novel" : mangaMode ? "&type=manga" : "";
  const defaultTitle = novelMode ? `${novelCopy[language].name} · Limitless Search` : mangaMode ? `${mangaCopy[language].manga} Limitless Search` : config.title;
  const defaultDescription = mangaMode || novelMode ? siteCopy[language].intro : config.description;
  const canonicalParams = new URLSearchParams({ lang });
  if (novelMode) canonicalParams.set("type", "novel");
  if (mangaMode) canonicalParams.set("type", "manga");
  const langParam = `?${canonicalParams}`;
  const q = params?.q?.trim();

  if (q) {
    const description = mangaMode || novelMode ? `${q} ${siteCopy[language].intro}` : getPublicCopy(language).searchDescription.replace("{query}", q);
    const resultParams = new URLSearchParams({ q });
    if (novelMode) resultParams.set("type", "novel");
    if (mangaMode) {
      resultParams.set("type", "manga");
      if (params?.contentLanguage) resultParams.set("contentLanguage", params.contentLanguage);
    }
    const resultUrl = `/?${resultParams}`;
    return {
      title: `${q} Limitless Search`,
      description,
      robots: {
        index: !mangaMode && !novelMode,
        follow: true,
      },
      alternates: {
        canonical: resultUrl,
      },
      openGraph: {
        title: `${q} Limitless Search`,
        description,
        url: `${siteUrl}${resultUrl}`,
        siteName: "Limitless Search",
        locale: config.ogLocale,
        type: "website",
      },
      twitter: {
        card: "summary",
        title: `${q} Limitless Search`,
        description,
      },
    };
  }

  return {
    title: defaultTitle,
    description: defaultDescription,
    keywords: config.keywords,
    alternates: {
      canonical: `/${langParam}`,
      languages: {
        "zh-CN": `/?lang=zh-CN${modeSuffix}`,
        "zh-TW": `/?lang=zh-TW${modeSuffix}`,
        en: `/?lang=en${modeSuffix}`,
        ja: `/?lang=ja${modeSuffix}`,
        ru: `/?lang=ru${modeSuffix}`,
        fr: `/?lang=fr${modeSuffix}`,
      },
    },
    openGraph: {
      title: defaultTitle,
      description: defaultDescription,
      url: `${siteUrl}/${langParam}`,
      siteName: "Limitless Search",
      locale: config.ogLocale,
      alternateLocale: ["zh_CN", "zh_TW", "en_US", "ja_JP", "ru_RU", "fr_FR"].filter(
        (locale) => locale !== config.ogLocale,
      ),
      type: "website",
    },
    twitter: {
      card: "summary",
      title: defaultTitle,
      description: defaultDescription,
    },
  };
}

export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<HomeSearchParams>;
}) {
  if (!(await isInstalled())) {
    redirect("/install");
  }

  const params = await searchParams;
  const adminPath = await getAdminPath();
  const novelPath = novelBasePath(adminPath);
  if (params?.type === "novel" && typeof params.book === "string" && params.book) {
    redirect(novelHref(novelPath, params, params.book, params.chapter));
  }
  const cloudQuery = params?.q && params.type !== "manga" && params.type !== "novel";
  const rankingDataset = cloudQuery && await rankingsEnabled() ? await readRankingDataset() : null;
  const captchaProvider = String(await getSettingValue(settingDefinitions.captchaProvider) || "none");
  const runtimeConfig = {
    captchaProvider:
      captchaProvider === "turnstile" || captchaProvider === "hcaptcha" ? captchaProvider : "none",
    turnstileSiteKey: String(await getSettingValue(settingDefinitions.turnstileSiteKey) || ""),
    hcaptchaSiteKey: String(await getSettingValue(settingDefinitions.hcaptchaSiteKey) || ""),
    aiEnabled: Boolean(await getSettingValue(settingDefinitions.aiSuggestEnabled)),
    aiThreshold: Number(await getSettingValue(settingDefinitions.aiSuggestThreshold) || 50),
    aiRequireCaptcha: Boolean(await getSettingValue(settingDefinitions.aiSuggestRequireCaptcha)),
  } as const;

  return (
    <>
      <HomeClient runtimeConfig={runtimeConfig} mangaPath={mangaBasePath(adminPath)} novelPath={novelPath} />
      {rankingDataset && params?.q && params.type !== "manga" && params.type !== "novel" ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SearchResultsPage",
              name: `${params.q} Limitless Search`,
              url: `${siteUrl}/?q=${encodeURIComponent(params.q)}`,
              mainEntity: {
                "@type": "Thing",
                name: params.q,
              },
            }),
          }}
        />
      ) : null}
    </>
  );
}
