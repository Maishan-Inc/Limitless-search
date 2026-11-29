import { MangaRequestError } from "../errors";
import { MANGA_SOURCES } from "../sources";
import type {
  ChapterIdentity,
  ChapterImages,
  ItemIdentity,
  MangaChapter,
  MangaImage,
  Operation,
  ProviderId,
} from "../types";

export const sourceOrigin = (id: ProviderId): string =>
  MANGA_SOURCES.find((s) => s.id === id)!.origin;
export const ITEM_PATHS: Partial<Record<ProviderId, RegExp>> = {
  tuku: /^\/manga-\d+\/$/,
  dm5: /^\/manhua-(?!new\/|rank\/|list\/|jp\/)[\w-]+\/$/,
  dumanwu: /^\/[A-Za-z0-9]{6,16}\/$/,
  rumanhua: /^\/news\/\d+\/?$/,
  manben: /^\/mh-[\w-]+\/$/,
  manhuagui: /^\/comic\/\d+\/$/,
};
export const CHAPTER_PATHS: Partial<Record<ProviderId, RegExp>> = {
  tuku: /^\/chapter\d+\/$/,
  dm5: /^\/m\d+\/$/,
  dumanwu: /^\/[A-Za-z0-9]{6,16}\/[A-Za-z0-9]{1,32}\.html$/,
  rumanhua: /^\/show\/[\w-]+\.html$/,
  manben: /^\/m\d+\/$/,
  manhuagui: /^\/comic\/\d+\/\d+\.html$/,
};
export function safeUrl(raw: string, base: string): string | undefined {
  try {
    const u = new URL(raw, base);
    return raw.trim() && u.protocol === "https:" && !u.username && !u.password
      ? u.href
      : undefined;
  } catch {
    return;
  }
}
export function sourcePath(
  raw: string,
  id: ProviderId,
  kind: "item" | "chapter",
): string | undefined {
  const url = safeUrl(raw, sourceOrigin(id));
  if (!url) return;
  const u = new URL(url);
  return u.origin === sourceOrigin(id) &&
    !u.search &&
    !u.hash &&
    (kind === "item" ? ITEM_PATHS : CHAPTER_PATHS)[id]?.test(u.pathname)
    ? u.pathname
    : undefined;
}
export function identityUrl(
  item: ItemIdentity,
  id: ProviderId,
  operation: Operation,
): string {
  if (
    item.providerId !== id ||
    sourcePath(item.itemId, id, "item") !== item.itemId
  )
    throw new MangaRequestError(id, operation, "INVALID_REQUEST");
  return sourceOrigin(id) + item.itemId;
}
export function chapterUrl(chapter: ChapterIdentity, id: ProviderId): string {
  identityUrl(chapter, id, "chapterImages");
  if (
    sourcePath(chapter.chapterId, id, "chapter") !== chapter.chapterId ||
    ((id === "manhuagui" || id === "dumanwu") &&
      !chapter.chapterId.startsWith(chapter.itemId))
  )
    throw new MangaRequestError(id, "chapterImages", "INVALID_REQUEST");
  return sourceOrigin(id) + chapter.chapterId;
}
export function chapterKind(title: string, section = ""): MangaChapter["kind"] {
  if (
    /番外|特典|特别|特別|附录|附錄|插画|插畫|短篇|extra/i.test(title + section)
  )
    return "extra";
  if (/卷|单行本|單行本|volume/i.test(title + section)) return "volume";
  if (/话|話|回|连载|連載|正篇|单话|單話/i.test(title + section)) return "main";
  if (/^\d+(?:\.\d+)?\s+\S/.test(title)) return "main";
  return "unknown";
}
export function imageAddress(url: string): MangaImage["address"] {
  const u = new URL(url),
    expiry =
      u.searchParams.get("expires") ??
      u.searchParams.get("exp") ??
      u.searchParams.get("e");
  const timestamp =
    expiry && /^\d{10,13}$/.test(expiry)
      ? Number(expiry) * (expiry.length === 10 ? 1000 : 1)
      : NaN;
  return {
    kind: /(?:[?&](?:key|auth_key|sign|signature|token|e|expires|exp)=)/i.test(
      url,
    )
      ? "temporary"
      : "unknown",
    ...(Number.isFinite(timestamp)
      ? { expiresAt: new Date(timestamp).toISOString() }
      : {}),
  };
}
export function normalizeImages(
  chapter: ChapterIdentity,
  urls: readonly { url: string; index: number }[],
  expectedPages?: number,
  resolvedAt = new Date().toISOString(),
): ChapterImages {
  if (
    !urls.length ||
    urls.length > 5000 ||
    (expectedPages !== undefined &&
      (!Number.isSafeInteger(expectedPages) ||
        expectedPages < 1 ||
        expectedPages > 5000))
  )
    throw new MangaRequestError(
      chapter.providerId,
      "chapterImages",
      "PARSE_FAILED",
    );
  const indices = new Set<number>();
  const images = urls.map(({ url, index }) => {
    const safe = safeUrl(url, chapterUrl(chapter, chapter.providerId));
    if (
      !safe ||
      !Number.isSafeInteger(index) ||
      index < 0 ||
      indices.has(index) ||
      (expectedPages !== undefined && index >= expectedPages)
    )
      throw new MangaRequestError(
        chapter.providerId,
        "chapterImages",
        "PARSE_FAILED",
      );
    indices.add(index);
    return {
      ...chapter,
      imageId: `${chapter.chapterId}#${index + 1}`,
      pageIndex: index,
      url: safe,
      address: imageAddress(safe),
    };
  });
  const missingPageIndices =
    expectedPages === undefined
      ? []
      : Array.from({ length: expectedPages }, (_, i) => i).filter(
          (i) => !indices.has(i),
        );
  return {
    ...chapter,
    images,
    expectedPages,
    missingPageIndices,
    resolvedAt,
    completeness:
      expectedPages === undefined
        ? "unknown"
        : missingPageIndices.length
          ? "partial"
          : "complete",
  };
}
