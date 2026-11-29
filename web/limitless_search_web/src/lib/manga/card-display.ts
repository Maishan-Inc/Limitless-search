import type { Language } from "../locale";
import { mangaCopy } from "../manga-i18n";
import { siteCopy } from "../site-i18n";
import type { MangaItem } from "./types";
import { sourceUpdatedTime } from "./format";

type ChapterMetadata = Pick<MangaItem, "latestChapterTitle" | "publication" | "updatedAt">;

/** Compare explicit chapter numbers only; never infer a chapter from an update date. */
function chapterNumber(title: string): number | null {
  const match = /^(?:(?:更新|已更新)(?:至|到)?\s*)?(?:第\s*)?(\d+(?:\.\d+)?)\s*(?:话|話|回|章)?(?:$|[\s:：·、])/.exec(title)
    ?? /^(?:chapter|ch\.?)\s*(\d+(?:\.\d+)?)(?:$|[\s:：·、])/i.exec(title);
  return match ? Number(match[1]) : null;
}

/** Unified cards use real chapter metadata from all available routes, without exposing a route count. */
export function mangaLatestChapterBadge(items: readonly ChapterMetadata[], language: Language): string | null {
  let latest: ChapterMetadata | undefined;
  for (const item of items) {
    const title = item.latestChapterTitle?.trim();
    if (!title || READING_ACTION.test(title)) continue;
    if (!latest) { latest = item; continue; }
    const number = chapterNumber(title), previous = chapterNumber(latest.latestChapterTitle!.trim());
    if (number !== null && previous !== null && number !== previous) {
      if (number > previous) latest = item;
    } else if ((sourceUpdatedTime(item.updatedAt) ?? -Infinity) > (sourceUpdatedTime(latest.updatedAt) ?? -Infinity)) latest = item;
  }
  return latest ? mangaUpdateBadge(latest, language) : null;
}

const READING_ACTION = /^(?:(?:开始|立即|点击|继续|在线)阅读|(?:開始|立即|點擊|繼續|線上)閱讀|阅读(?:漫画)?|閱讀(?:漫畫)?|查看详情|查看詳情|详情|詳情|read(?: now| manga| comic)?|start reading|continue reading|view details|読む|今すぐ読む|続きを読む|詳細を見る|читать|начать чтение|lire(?: maintenant)?)\s*[>›»→]*$/i;

/** A chapter badge uses source metadata; dates and chapter counts are never guessed. */
export function mangaUpdateBadge(item: Pick<MangaItem, "latestChapterTitle" | "publication">, language: Language): string | null {
  const title = item.latestChapterTitle?.trim();
  if (title && !READING_ACTION.test(title)) {
    const chapter = /^(?:第\s*)?(\d+(?:\.\d+)?)\s*(?:话|話|回|章)?$/.exec(title);
    if (chapter) return siteCopy[language].chapter.replace("{n}", chapter[1]);
    if (/^(?:更新|已更新|Updated\b|Mis à jour\b)/i.test(title)) return title;
    return siteCopy[language].updatedTo.replace("{chapter}", title);
  }
  return item.publication && item.publication !== "unknown" ? mangaCopy[language][item.publication] : null;
}
