import "server-only";

import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { getAdminCopy } from "@/lib/admin-i18n";
import { LANGUAGE_STORAGE_KEY, resolveLanguagePreference } from "@/lib/i18n";
import { mangaUnifiedCopy } from "./manga-unified-i18n";
import { novelRequestLogCopy } from "./novel-request-log-i18n";

export async function getAdminMetadata(
  section: "login" | "dashboard" | "rankings" | "settings" | "users" | "oauth" | "manga-logs" | "novel-logs",
): Promise<Metadata> {
  const [cookieStore, requestHeaders] = await Promise.all([
    cookies(),
    headers(),
  ]);
  const language = resolveLanguagePreference(
    requestHeaders.get("x-limitless-language"),
    cookieStore.get(LANGUAGE_STORAGE_KEY)?.value,
    requestHeaders.get("accept-language"),
  );
  const copy = getAdminCopy(language);
  const title =
    section === "dashboard"
      ? copy.overview
      : section === "rankings"
        ? copy.rankings
        : section === "settings"
          ? copy.settings
          : section === "users" ? copy.users : section === "oauth" ? copy.oauth : section === "manga-logs" ? mangaUnifiedCopy[language].logs : section === "novel-logs" ? novelRequestLogCopy[language].title : copy.console;
  const description =
    section === "rankings"
      ? copy.rankingsDescription
      : section === "settings"
        ? copy.settingsDescription
        : section === "users" ? copy.usersDescription : section === "oauth" ? copy.oauthDescription : section === "manga-logs" ? mangaUnifiedCopy[language].logHint : section === "novel-logs" ? novelRequestLogCopy[language].hint : copy.overviewDescription;
  return {
    title: { absolute: `${title} | FREEANIME.ORG` },
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description },
    twitter: { title, description },
  };
}
