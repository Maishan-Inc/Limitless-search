import type { Language } from "./locale";

export type HomeSearchType = "cloud" | "manga" | "novel";

export type SearchStatusListener = (busy: boolean, found: boolean) => void;

export function homeSearchType(value: string | null): HomeSearchType {
  return value === "manga" || value === "novel" ? value : "cloud";
}

/** A type switch fills the shared input; submitting remains an explicit action. */
export function homeSearchTypeHref(type: HomeSearchType, keyword: string, language: Language): string {
  const params = new URLSearchParams({ type, lang: language });
  if (type === "manga") params.set("contentLanguage", language);
  if (keyword) {
    params.set("q", keyword);
    if (type !== "cloud") params.set("draft", "1");
  }
  return `/?${params}`;
}

/** Search, pagination and old manga links share the public home entry point. */
export function mangaHomeHref(context: string | URLSearchParams = ""): string {
  const params = new URLSearchParams(context);
  params.set("type", "manga");
  return `/?${params}`;
}
