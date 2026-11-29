import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { InstallWizard } from "@/components/install/install-wizard";
import {
  LANGUAGE_STORAGE_KEY,
  resolveLanguagePreference,
  type Language,
} from "@/lib/i18n";
import { isInstalled } from "@/lib/install-state";

export const dynamic = "force-dynamic";

const installTitle: Record<Language, string> = {
  zh: "安装 Limitless Search",
  "zh-TW": "安裝 Limitless Search",
  en: "Install Limitless Search",
  ja: "Limitless Search のセットアップ",
  ru: "Установка Limitless Search",
  fr: "Installer Limitless Search",
};
const getLanguage = async () => {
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
  return {
    title: installTitle[await getLanguage()],
    robots: { index: false, follow: false },
  };
}

export default async function InstallPage() {
  if (await isInstalled()) {
    notFound();
  }

  const initialLanguage = await getLanguage();

  return <InstallWizard initialLanguage={initialLanguage} />;
}
