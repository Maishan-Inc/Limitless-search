import { getAdminMetadata } from "@/lib/admin-metadata";
import { renderAdminPath } from "@/lib/admin-pages";
import { getInstallState } from "@/lib/app-settings";
import { notFound, redirect } from "next/navigation";
import { mangaBasePath } from "@/lib/manga/routes";
import { NovelPages } from "@/components/novels/pages";
import { novelBasePath, parseNovelRoute } from "@/lib/novels/routes";
import { novelCopy } from "@/lib/novels/copy";
import { MangaPages } from "@/components/manga/pages";
import { rankingsNavEnabled } from "@/lib/rankings-config";
import { cookies, headers } from "next/headers";
import { LANGUAGE_STORAGE_KEY, resolveLanguagePreference } from "@/lib/i18n";
import { mangaCopy } from "@/lib/manga-i18n";
import { mangaLibraryCopy } from "@/lib/manga-library-i18n";
import { mangaHomeHref } from "@/lib/home-search";

type DynamicAdminPageProps = {
  params: Promise<{
    adminPath?: string[];
  }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: DynamicAdminPageProps) {
  const { adminPath = [] } = await params;
  const state = await getInstallState();
  const novel = `/${adminPath[0]}` === novelBasePath(state.adminPath);
  if (novel || `/${adminPath[0]}` === mangaBasePath(state.adminPath)) {
    const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
    const language = resolveLanguagePreference(requestHeaders.get("x-limitless-language"), cookieStore.get(LANGUAGE_STORAGE_KEY)?.value, requestHeaders.get("accept-language"));
    if (novel) return { title: novelCopy[language].name, robots: { index: false, follow: true } };
    return { title: adminPath.length === 2 && adminPath[1] === "bookshelf" ? mangaLibraryCopy[language].bookshelf : mangaCopy[language].manga, robots: { index: false, follow: true } };
  }
  const section = adminPath[state.adminPath.split("/").filter(Boolean).length];
  return getAdminMetadata(
    section === "dashboard" || section === "rankings" || section === "settings" || section === "users" || section === "oauth" || section === "manga-logs" || section === "novel-logs"
      ? section
      : "login",
  );
}

export default async function DynamicAdminPage({
  params,
  searchParams,
}: DynamicAdminPageProps) {
  const resolved = await params;
  const segments = resolved.adminPath || [];
  const state = await getInstallState();
  if (!state.installed) redirect("/install");
  const path = `/${segments.join("/")}`;
  if (path === state.adminPath || path.startsWith(`${state.adminPath}/`)) {
    return renderAdminPath(state.adminPath, segments.slice(state.adminPath.split("/").filter(Boolean).length));
  }
  const novels = novelBasePath(state.adminPath);
  if (`/${segments[0]}` === novels) {
    const route = parseNovelRoute(segments.slice(1));
    if (!route) notFound();
    return <NovelPages base={novels} bookId={route.book} chapterId={route.chapter} />;
  }
  const base = mangaBasePath(state.adminPath);
  if (path === base || path.startsWith(`${base}/`)) {
    if (path === base) {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(await searchParams ?? {})) {
        if (Array.isArray(value)) value.forEach(entry => query.append(key, entry));
        else if (value !== undefined) query.set(key, value);
      }
      redirect(mangaHomeHref(query));
    }
    return <MangaPages base={base} segments={segments.slice(1)} showRankings={await rankingsNavEnabled()} />;
  }
  notFound();
}
