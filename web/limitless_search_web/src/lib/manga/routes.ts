import { isLanguage } from "../locale";
import { eligibleSearchSources, languageSearchSources, sourceSupportsLanguage, sourceSupportsOperation } from "./sources";
import { LEGACY_PROVIDER_IDS, PROVIDER_IDS, type ContentLanguage, type ChapterIdentity, type ItemIdentity, type ProviderId } from "./types";

export function pathsOverlap(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

/** Public paths share the existing catch-all. The configured admin always wins. */
export function mangaBasePath(adminPath: string): string {
  for (const path of ["/manga", "/comics", "/manga-library"]) {
    if (!pathsOverlap(path, adminPath)) return path;
  }
  throw new Error("Cannot resolve manga route");
}

export function isProviderId(value: string): value is ProviderId {
  return (PROVIDER_IDS as readonly string[]).includes(value);
}

/** UTF-8 base64url keeps opaque slash-containing source IDs in a single segment. */
export function encodeItemId(itemId: string): string {
  const bytes = new TextEncoder().encode(itemId);
  return btoa(Array.from(bytes, n => String.fromCharCode(n)).join(""))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeItemId(encoded: string): string | null {
  try {
    if (!encoded || encoded.length > 8192 || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
    const binary = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
    const value = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, c => c.charCodeAt(0)));
    return value && encodeItemId(value) === encoded ? value : null;
  } catch { return null; }
}

export function mangaDetailHref(base: string, item: ItemIdentity & { sourceId?: string }, context = ""): string {
  const params = new URLSearchParams(context);
  if ("sourceId" in item && typeof item.sourceId === "string") params.set("sid", item.sourceId);
  if (item.contentLanguage) params.set("contentLanguage", item.contentLanguage);
  return `${base}/${item.providerId}/${encodeItemId(item.itemId)}${params.size ? `?${params}` : ""}`;
}

export function mangaReaderHref(base: string, chapter: ChapterIdentity & { sourceId?: string }, context = ""): string {
  const detail = mangaDetailHref(base, chapter, context);
  const [path, query] = detail.split("?");
  return `${path}/read/${encodeItemId(chapter.chapterId)}${query ? `?${query}` : ""}`;
}

export function parseMangaRoute(segments: readonly string[]) {
  if (segments.length === 1 && segments[0] === "bookshelf") return { kind: "bookshelf" as const };
  const itemId = decodeItemId(segments[1] ?? "");
  if (!isProviderId(segments[0] ?? "") || !itemId) return null;
  const identity = { providerId: segments[0] as ProviderId, itemId };
  if (segments.length === 2) return { kind: "detail" as const, identity };
  const chapterId = decodeItemId(segments[3] ?? "");
  if (segments.length === 4 && segments[2] === "read" && chapterId && sourceSupportsOperation(identity.providerId, "chapterImages")) return { kind: "reader" as const, identity: { ...identity, chapterId } };
  return null;
}

export function mangaBookshelfHref(base: string, language?: string): string {
  return `${base}/bookshelf${language ? `?${new URLSearchParams({ lang: language })}` : ""}`;
}

export const SEARCH_RESTORE_PAGE_LIMIT = 100;
export interface MangaSearchContext {
  keyword: string;
  contentLanguage?: ContentLanguage;
  providers: ProviderId[];
  /** Ordinal in the observed next-page chain; never a guessed source cursor. */
  pages: Partial<Record<ProviderId, number>>;
}

export function parseSearchContext(params: URLSearchParams, interfaceLanguage: ContentLanguage = "zh"): MangaSearchContext & { contentLanguage: ContentLanguage } {
  // Old URLs described Chinese content even when lang changed the interface.
  const oldSearch = !params.has("contentLanguage") && (params.has("q") || params.has("sources") || params.has("pages"));
  const contentLanguage = isLanguage(params.get("contentLanguage")) ? params.get("contentLanguage") as ContentLanguage : oldSearch ? "zh" : interfaceLanguage;
  const providers = params.has("sources")
    ? [...new Set((params.get("sources") ?? "").split(",").filter(isProviderId))]
    : oldSearch ? [...LEGACY_PROVIDER_IDS] : languageSearchSources(contentLanguage);
  const routed = providers.filter(id => sourceSupportsLanguage(id, contentLanguage));
  const pages: MangaSearchContext["pages"] = {};
  for (const entry of (params.get("pages") ?? "").split(",")) {
    const [id, value] = entry.split(":");
    const page = Number(value);
    if (isProviderId(id) && routed.includes(id) && Number.isSafeInteger(page) && page >= 1 && page <= SEARCH_RESTORE_PAGE_LIMIT) pages[id] = page;
  }
  return { keyword: (params.get("q") ?? "").trim(), contentLanguage, providers: routed, pages };
}

/** Homepage searches follow the site language and the administrator's source policy. */
export function siteMangaSearchContext(params: URLSearchParams, language: ContentLanguage, sources: readonly { id: ProviderId; enabled: boolean }[]): MangaSearchContext & { contentLanguage: ContentLanguage } {
  const restored = parseSearchContext(params, language);
  const providers = eligibleSearchSources(language, languageSearchSources(language), sources);
  const pages: MangaSearchContext["pages"] = {};
  if (restored.contentLanguage === language) {
    for (const id of providers) if (restored.pages[id] !== undefined) pages[id] = restored.pages[id];
  }
  return { keyword: restored.keyword, contentLanguage: language, providers, pages };
}

export function searchContextParams(context: MangaSearchContext, language?: string): string {
  const params = new URLSearchParams({ q: context.keyword, sources: context.providers.join(","), contentLanguage: context.contentLanguage ?? "zh" });
  const pages = context.providers.filter(id => (context.pages[id] ?? 1) > 1).map(id => `${id}:${context.pages[id]}`);
  if (pages.length) params.set("pages", pages.join(","));
  if (language) params.set("lang", language);
  return params.toString();
}

/** Explicit language switches start a fresh page chain; history/URL restores keep theirs. */
export function switchSearchContentLanguage(context: MangaSearchContext, contentLanguage: ContentLanguage): MangaSearchContext & { contentLanguage: ContentLanguage } {
  return { keyword: context.keyword, contentLanguage, providers: languageSearchSources(contentLanguage), pages: {} };
}
