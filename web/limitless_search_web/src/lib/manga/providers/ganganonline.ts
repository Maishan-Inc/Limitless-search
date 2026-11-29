import { MangaRequestError } from "../errors";
import type { MangaItem, SearchPage, SearchRequest } from "../types";
import { attr, document, first, rawText, tag } from "./html";
import { safeUrl } from "./normalize";
import { optionalAuthors, searchMangaIndex, uniqueSearchItems } from "./search-utils";

const ORIGIN = "https://www.ganganonline.com";
export function parseGanganIndex(body: string): MangaItem[] {
  const root = document(body, "ganganonline", "search");
  const script = first(root, n => tag(n) === "script" && attr(n, "id") === "__NEXT_DATA__");
  try {
    const data = JSON.parse(script ? rawText(script) : "") as { page?: string; props?: { pageProps?: { error?: unknown; data?: { sections?: { titleLinks?: Record<string, unknown>[] }[] } } } };
    const sections = data.props?.pageProps?.data?.sections;
    if (data.page !== "/search" || data.props?.pageProps?.error || !Array.isArray(sections) || !sections.length) throw new Error("Invalid index");
    const items: MangaItem[] = [];
    for (const section of sections) {
      if (!Array.isArray(section.titleLinks)) throw new Error("Invalid section");
      for (const title of section.titleLinks) {
        if (!Number.isSafeInteger(title.titleId) || (title.titleId as number) < 1 || typeof title.name !== "string" || !title.name.trim()) throw new Error("Invalid title");
        const itemId = String(title.titleId);
        const cover = typeof title.imageUrl === "string" ? safeUrl(title.imageUrl, ORIGIN) : undefined;
        items.push({ providerId: "ganganonline", contentLanguage: "ja", itemId, sourceId: itemId, title: title.name.trim(), sourceUrl: `${ORIGIN}/title/${itemId}`, ...(cover ? { coverUrl: cover } : {}), ...(typeof title.author === "string" ? optionalAuthors(title.author) : {}), ...(typeof title.description === "string" && title.description.trim() ? { summary: title.description.trim() } : {}) });
      }
    }
    if (!items.length) throw new Error("Missing titles");
    return uniqueSearchItems(items);
  } catch { throw new MangaRequestError("ganganonline", "search", "PARSE_FAILED"); }
}
export const parseGanganSearch = (body: string, request: SearchRequest): SearchPage => searchMangaIndex("ganganonline", "ja", parseGanganIndex(body), request);
