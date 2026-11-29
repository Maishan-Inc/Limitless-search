import { MangaRequestError } from "./errors";
import { isLanguage } from "../locale";
import { LEGACY_PROVIDER_IDS, type ContentLanguage, type MangaSource, type Operation, type ProviderId, type SearchRequest } from "./types";

const legacy = { contentLanguages: ["zh"], operations: ["search", "detail", "catalog", "chapterImages", "imageDisplay", "imageBytes", "zip"], searchMode: "keyword", searchAccessPath: "freeanime_manga_v2" } as const;
const searchOnly = { operations: ["search"], searchMode: "keyword", searchAccessPath: "restricted_server" } as const;
export const MANGA_SOURCES: readonly MangaSource[] = [
  { ...legacy, id: "tuku", name: "图库漫画", origin: "https://www.tuku.cc" },
  { ...legacy, id: "dm5", name: "动漫屋", origin: "https://www.dm5.com" },
  { ...legacy, id: "dumanwu", name: "读漫屋", origin: "https://www.dumanwu.com" },
  { ...legacy, id: "rumanhua", name: "如漫画", origin: "https://www.rumanhua.org" },
  { ...legacy, id: "manben", name: "漫本", origin: "https://www.manben.com" },
  { ...legacy, id: "manhuagui", name: "漫画柜", origin: "https://www.manhuagui.com" },
  { ...searchOnly, id: "dongman", name: "咚漫漫画", origin: "https://www.dongmanmanhua.cn", contentLanguages: ["zh"] },
  { ...searchOnly, id: "tonarinoyj", name: "となりのヤングジャンプ", origin: "https://tonarinoyj.jp", contentLanguages: ["ja"] },
  { ...searchOnly, id: "ganganonline", name: "ガンガンONLINE", origin: "https://www.ganganonline.com", contentLanguages: ["ja"], searchMode: "catalog" },
  { ...searchOnly, id: "ganma", name: "GANMA!", origin: "https://ganma.jp", contentLanguages: ["ja"] },
  { ...searchOnly, id: "mangaplus", name: "MANGA Plus", origin: "https://mangaplus.shueisha.co.jp", contentLanguages: ["en", "fr", "ru"], searchMode: "catalog" },
];

export const sourceSupportsOperation = (id: ProviderId, operation: Operation): boolean => !!MANGA_SOURCES.find(s => s.id === id)?.operations.includes(operation);
export const sourceSupportsLanguage = (id: ProviderId, language: ContentLanguage): boolean => !!MANGA_SOURCES.find(s => s.id === id)?.contentLanguages.includes(language);
export const languageSearchSources = (language: ContentLanguage): ProviderId[] => MANGA_SOURCES.filter(s => s.contentLanguages.includes(language) && s.operations.includes("search")).map(s => s.id);
export function eligibleSearchSources(language: ContentLanguage, selected: readonly ProviderId[], sources: readonly { id: ProviderId; enabled: boolean }[], adapters: readonly ProviderId[] = MANGA_SOURCES.filter(s => s.operations.includes("search")).map(s => s.id)): ProviderId[] {
  return sources.filter(s => s.enabled && selected.includes(s.id) && adapters.includes(s.id) && sourceSupportsLanguage(s.id, language) && sourceSupportsOperation(s.id, "search")).map(s => s.id);
}
export function searchContentLanguage(request: Pick<SearchRequest, "contentLanguage">): ContentLanguage { return request.contentLanguage ?? "zh"; }
export function assertSearchLanguage(id: ProviderId, request: Pick<SearchRequest, "contentLanguage">): ContentLanguage {
  const language = searchContentLanguage(request);
  if (!isLanguage(language)) throw new MangaRequestError(id, "search", "INVALID_REQUEST");
  if (!sourceSupportsLanguage(id, language)) throw new MangaRequestError(id, "search", "CONTENT_LANGUAGE_UNSUPPORTED");
  return language;
}
export const MANGA_PLUS_API_ORIGIN = "https://jumpg-webapi.tokyo-cdn.com";
export const MANGA_PLUS_LANGUAGES = { en: { parameter: "eng", value: 0 }, fr: { parameter: "fra", value: 2 }, ru: { parameter: "rus", value: 5 } } as const;
export function mangaPlusIndexUrl(language: "en" | "fr" | "ru", category: "serializing" | "completed" | "one-shot"): string {
  const url = new URL("/api/title_list/all_v3", MANGA_PLUS_API_ORIGIN);
  url.search = new URLSearchParams({ avif_enable: "no", type: category, lang: MANGA_PLUS_LANGUAGES[language].parameter, clang: MANGA_PLUS_LANGUAGES[language].parameter }).toString();
  return url.href;
}

export interface BrowserRequest { url: string; method: "GET" | "POST"; body?: URLSearchParams }

/** Only observed full-search contracts, not autocomplete or guessed pagination. */
export function buildSearchRequest(providerId: ProviderId, request: SearchRequest): BrowserRequest {
  const source = MANGA_SOURCES.find(s => s.id === providerId);
  const keyword = request.keyword.trim();
  if (!source || !keyword || request.pagination.kind !== "page" || !Number.isSafeInteger(request.pagination.page) || request.pagination.page < 1 || request.pagination.pageSize !== undefined || Object.keys(request.parameters ?? {}).length) {
    throw new MangaRequestError(providerId, "search", "INVALID_REQUEST");
  }
  const language = assertSearchLanguage(providerId, request);
  const page = request.pagination.page;
  if (["dongman", "tonarinoyj", "ganma"].includes(providerId) && page !== 1) throw new MangaRequestError(providerId, "search", "UNAVAILABLE");
  if (providerId === "dongman" || providerId === "tonarinoyj" || providerId === "ganma") {
    const url = new URL(providerId === "ganma" ? "/web/search" : "/search", source.origin);
    url.searchParams.set(providerId === "tonarinoyj" ? "q" : "keyword", keyword);
    return { url: url.href, method: "GET" };
  }
  if (providerId === "ganganonline") return { url: `${source.origin}/search`, method: "GET" };
  if (providerId === "mangaplus") return { url: mangaPlusIndexUrl(language as "en" | "fr" | "ru", "serializing"), method: "GET" };
  if (providerId === "dumanwu" && page !== 1) throw new MangaRequestError(providerId, "search", "UNAVAILABLE");
  if (providerId === "dumanwu") {
    if (keyword.length < 2 || keyword.length > 12) throw new MangaRequestError(providerId, "search", "INVALID_KEYWORD_LENGTH");
    return { url: `${source.origin}/s`, method: "POST", body: new URLSearchParams({ k: keyword }) };
  }
  if (providerId === "manhuagui") return { url: `${source.origin}/s/${encodeURIComponent(keyword)}${page > 1 ? `_p${page}` : ""}.html`, method: "GET" };
  if (providerId === "rumanhua" && page > 1) return { url: `${source.origin}/search/${encodeURIComponent(keyword)}/${page}`, method: "GET" };
  const url = new URL(providerId === "rumanhua" ? "/index.php/search" : "/search", source.origin);
  url.searchParams.set(providerId === "rumanhua" ? "key" : "title", keyword);
  if (providerId === "dm5" || providerId === "manben") url.searchParams.set("language", "1");
  if (page > 1) url.searchParams.set("page", String(page));
  return { url: url.href, method: "GET" };
}

/** Autocomplete is a separate contract and never a fallback for full search. */
export function buildSuggestionRequest(providerId: ProviderId, request: SearchRequest): BrowserRequest {
  if (!(LEGACY_PROVIDER_IDS as readonly string[]).includes(providerId)) throw new MangaRequestError(providerId, "search", "UNAVAILABLE");
  buildSearchRequest(providerId,{...request,pagination:{kind:'page',page:1}});
  if(request.pagination.kind!=='page'||request.pagination.page!==1)throw new MangaRequestError(providerId,'search','INVALID_REQUEST');
  if(providerId==='dumanwu'||providerId==='rumanhua')throw new MangaRequestError(providerId,'search','UNAVAILABLE');
  const keyword=request.keyword.trim(), origin=MANGA_SOURCES.find(s=>s.id===providerId)!.origin;
  if(providerId==='manhuagui') {
    // Match source escape(), including its %uXXXX UTF-16 encoding. No global legacy API.
    const encoded=keyword.split('').map(c=>/[A-Za-z\d@*_+\-./]/.test(c)?c:c.charCodeAt(0)<256?`%${c.charCodeAt(0).toString(16).padStart(2,'0').toUpperCase()}`:`%u${c.charCodeAt(0).toString(16).padStart(4,'0').toUpperCase()}`).join('');
    return {url:`${origin}/tools/word.ashx?key=${encoded}`,method:'GET'};
  }
  const url=new URL('/search.ashx',origin);url.searchParams.set('t',keyword);url.searchParams.set(providerId==='manben'?'isremovehtml':'language','1');
  return {url:url.href,method:'GET'};
}
