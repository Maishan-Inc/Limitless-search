import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import {
  getTranslations,
  LANGUAGE_STORAGE_KEY,
  languageToLocale,
  resolveLanguagePreference,
} from "@/lib/i18n";
import { LanguageProvider } from "@/components/language-provider";
import { MangaDownloadProvider } from "@/components/manga/download/provider";

const siteUrl = "https://search.freeanime.org";

const getRequestLanguage = async () => {
  const [requestHeaders, cookieStore] = await Promise.all([
    headers(),
    cookies(),
  ]);
  return resolveLanguagePreference(
    requestHeaders.get("x-limitless-language"),
    cookieStore.get(LANGUAGE_STORAGE_KEY)?.value,
    requestHeaders.get("accept-language"),
  );
};

export async function generateMetadata(): Promise<Metadata> {
  const language = await getRequestLanguage();
  const copy = getTranslations(language);
  const locale = {
    zh: "zh_CN",
    "zh-TW": "zh_TW",
    en: "en_US",
    ja: "ja_JP",
    ru: "ru_RU",
    fr: "fr_FR",
  }[language];
  const title = copy.about.title;
  const description = copy.hero.title;
  return {
    metadataBase: new URL(siteUrl),
    title: { default: title, template: "%s | Limitless Search" },
    description,
    keywords: ["Limitless Search", copy.hero.title, copy.drives.title],
    alternates: {
      canonical: "/",
      languages: {
        "zh-CN": "/?lang=zh",
        "zh-TW": "/?lang=zh-TW",
        en: "/?lang=en",
        ja: "/?lang=ja",
        ru: "/?lang=ru",
        fr: "/?lang=fr",
      },
    },
    openGraph: {
      title,
      description,
      url: siteUrl,
      siteName: "Limitless Search",
      locale,
      type: "website",
    },
    twitter: { card: "summary", title, description },
    robots: { index: true, follow: true },
    other: { "theme-color": "#ffffff" },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const initialLanguage = await getRequestLanguage();
  const htmlLang = languageToLocale(initialLanguage);
  const copy = getTranslations(initialLanguage);

  return (
    <html lang={htmlLang} suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "Limitless Search",
              alternateName:
                initialLanguage === "zh"
                  ? "无限搜索"
                  : initialLanguage === "zh-TW"
                    ? "無限搜尋"
                    : "Limitless Search",
              url: siteUrl,
              description: copy.hero.title,
              sameAs: ["https://github.com/maishaninc/limitless-search"],
              inLanguage: htmlLang,
            }),
          }}
        />
      </head>
      <body className="antialiased font-sans">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <LanguageProvider initialLanguage={initialLanguage}>
            <MangaDownloadProvider>{children}</MangaDownloadProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
