import { displayMemberKey, displayTitleKey, type MangaSearchEntry } from "./search-view";
import { MANGA_SOURCES, sourceSupportsOperation } from "./sources";
import { sourceUpdatedTime } from "./format";
import { PROVIDER_IDS, type ContentLanguage, type ItemIdentity, type MangaItem, type ProviderId } from "./types";
import { decodeItemId, encodeItemId, isProviderId } from "./routes";
import { isLanguage } from "../locale";

export interface MangaWork {
  key: string;
  title: string;
  items: readonly MangaItem[];
  primary: MangaItem;
  coverUrl?: string;
}
export type MangaWorkSort = "relevance" | "title" | "updated";

const slimeTitle = "关于我转生变成史莱姆这档事";
const slimeAliases = [slimeTitle, "关于我变成史莱姆这档事", "关于我转生成史莱姆这档事", "关于我转生成为史莱姆这档事", "关于我转生变成史莱姆的那件事", "关于我转生后成为史莱姆的那件事", "关于我转生成为史莱姆的那件事", "转生变成史莱姆这档事", "转生成史莱姆这档事", "转生成史莱姆的那件事", "关于我转生成为史莱姆一事", "転生したらスライムだった件", "thattimeigotreincarnatedasaslime", "tensura"];
function compact(title: string, language: ContentLanguage): string {
  const normalized = displayTitleKey(title, language);
  return normalized.replace(/[\p{P}\p{Z}\s]/gu, "") || normalized;
}
// Some sources list these side stories without the name of the parent series.
const slimeSideStories = new Set(["转生史莱姆日记", "魔物之国的漫步指南史莱姆外传故事", "异闻~魔物之国的三位一体~"]);
/** Presentation aliases only. Source IDs, chapters and side stories remain independent. */
export function mangaWorkTitleKey(title: string, language: ContentLanguage = "zh"): string {
  const key = compact(title, language);
  return slimeAliases.includes(key) || slimeAliases.includes(compact(title, "zh")) ? slimeTitle : key;
}
export function mangaCanonicalSearchTitle(keyword: string, language: ContentLanguage): string {
  if (mangaWorkTitleKey(keyword, language) !== slimeTitle) return keyword.trim();
  if (language === "ja") return "転生したらスライムだった件";
  if (language === "en") return "That Time I Got Reincarnated as a Slime";
  return language === "zh" ? slimeTitle : keyword.trim();
}
export function mangaSearchFallback(keyword: string, language: ContentLanguage): string | undefined {
  return ["zh", "zh-TW"].includes(language) && mangaWorkTitleKey(keyword, language) === slimeTitle ? "史莱姆" : undefined;
}

/** Score the reader's original query, even when a source searched a shorter alias. */
export function mangaSearchMatcher(keyword: string, language: ContentLanguage) {
  const query = compact(keyword, language);
  const series = mangaWorkTitleKey(keyword, language) === slimeTitle;
  const titles = series ? slimeAliases : [query];
  return (item: MangaItem): number => {
    if (!query) return 0;
    const title = compact(item.title, language);
    if (titles.includes(title) || (series && mangaWorkTitleKey(item.title, language) === slimeTitle)) return 5;
    if (titles.some(name => name !== "tensura" && title.startsWith(name))) return 4;
    if (titles.some(name => name !== "tensura" && title.includes(name))) return 3;
    if (series && slimeSideStories.has(title)) return 2;
    return item.authors?.some(author => compact(author, language).includes(query)) ? 1 : 0;
  };
}
const authors = (item: MangaItem) => (item.authors ?? []).flatMap(author => author.split(/[、，,／/|&]+/u)).map(author => compact(author, item.contentLanguage ?? "zh")).filter(Boolean);
function compatibleAuthors(a: MangaItem, b: MangaItem): boolean {
  const left = authors(a), right = authors(b);
  return !left.length || !right.length || left.some(author => right.includes(author));
}

export function unifiedMangaWorks(entries: readonly MangaSearchEntry[], keyword: string, sort: MangaWorkSort = "relevance", order: readonly ProviderId[] = PROVIDER_IDS): MangaWork[] {
  const rank = (id: ProviderId) => order.indexOf(id) < 0 ? PROVIDER_IDS.length : order.indexOf(id);
  const ordered = [...entries].sort((a, b) => rank(a.item.providerId) - rank(b.item.providerId) || a.sourceIndex - b.sourceIndex || a.key.localeCompare(b.key));
  const buckets = new Map<string, MangaItem[]>();
  for (const entry of ordered) {
    const key = JSON.stringify([entry.item.contentLanguage ?? "zh", mangaWorkTitleKey(entry.item.title, entry.item.contentLanguage)]);
    const bucket = buckets.get(key) ?? [];
    bucket.push(entry.item); buckets.set(key, bucket);
  }
  const works: { work: MangaWork; score: number }[] = [];
  const matchers = new Map<ContentLanguage, ReturnType<typeof mangaSearchMatcher>>();
  for (const [titleKey, items] of buckets) {
    const language = items[0].contentLanguage ?? "zh";
    const match = matchers.get(language) ?? mangaSearchMatcher(keyword, language);
    matchers.set(language, match);
    const groups: MangaItem[][] = [];
    for (const item of items) {
      // Even duplicate source records retain separate selectable route identities.
      // Edition qualifiers and conflicting known authors create different title cards.
      const existing = groups.find(group => group.length < 32 && group.every(other => compatibleAuthors(item, other)));
      if (existing) existing.push(item); else groups.push([item]);
    }
    for (const group of groups) {
      const score = Math.max(...group.map(match));
      if (!score) continue;
      const primary = [...group].sort((a, b) => Number(sourceSupportsOperation(b.providerId, "detail")) - Number(sourceSupportsOperation(a.providerId, "detail")) || Number(!!b.coverUrl) - Number(!!a.coverUrl) || rank(a.providerId) - rank(b.providerId))[0];
      const coverUrl = primary.coverUrl ?? group.find(item => item.coverUrl)?.coverUrl;
      const work = { key: JSON.stringify([titleKey, ...group.map(displayMemberKey)]), title: primary.title, items: group, primary, ...(coverUrl ? { coverUrl } : {}) };
      works.push({ work, score });
    }
  }
  const latest = (work: MangaWork) => Math.max(-Infinity, ...work.items.map(item => sourceUpdatedTime(item.updatedAt) ?? -Infinity));
  return works.sort(({ work: a, score: aScore }, { work: b, score: bScore }) => (sort === "relevance" ? bScore - aScore || Number(!!b.coverUrl) - Number(!!a.coverUrl) : sort === "updated" ? latest(b) - latest(a) : 0)
    || (sort === "title" ? mangaWorkTitleKey(a.title, a.primary.contentLanguage).localeCompare(mangaWorkTitleKey(b.title, b.primary.contentLanguage)) : 0)
    || rank(a.primary.providerId) - rank(b.primary.providerId) || a.key.localeCompare(b.key)).map(entry => entry.work);
}

export type MangaWorkMember = ItemIdentity & { sourceId?: string };
export function mangaWorkContext(work: MangaWork, context: string): string {
  const params = new URLSearchParams(context);
  const members = work.items.map(({ providerId, itemId, sourceId, contentLanguage }) => ({ providerId, itemId, ...(sourceId ? { sourceId } : {}), ...(contentLanguage ? { contentLanguage } : {}) }));
  params.set("work", encodeItemId(JSON.stringify(members)));
  params.set("wt", work.title);
  if (members.length > 1) params.set("autoLine", "1");
  return params.toString();
}
export function parseMangaWorkMembers(encoded: string | null): MangaWorkMember[] {
  const raw = encoded && decodeItemId(encoded);
  if (!raw) return [];
  try {
    const members: unknown = JSON.parse(raw);
    if (!Array.isArray(members) || !members.length || members.length > 32) return [];
    if (members.some(member => !member || typeof member !== "object" || !isProviderId(member.providerId) || typeof member.itemId !== "string" || !member.itemId || member.itemId.length > 4096 || /[\u0000-\u001f\u007f]/.test(member.itemId) || (member.sourceId !== undefined && (typeof member.sourceId !== "string" || member.sourceId.length > 4096)) || (member.contentLanguage !== undefined && !isLanguage(member.contentLanguage)))) return [];
    return members.map(({ providerId, itemId, sourceId, contentLanguage }) => ({ providerId, itemId, ...(sourceId ? { sourceId } : {}), ...(contentLanguage ? { contentLanguage } : {}) }));
  } catch { return []; }
}

const snapshots = new Map<string, MangaItem>();
const snapshotKey = "limitless:manga:work-snapshots:v1";
export function rememberMangaWork(work: MangaWork): void {
  for (const item of work.items) { const key = displayMemberKey(item); snapshots.delete(key); snapshots.set(key, structuredClone(item)); }
  while (snapshots.size > 200) snapshots.delete(snapshots.keys().next().value!);
  try {
    const raw = JSON.stringify([...snapshots.values()]);
    if (raw.length <= 512_000) window.sessionStorage.setItem(snapshotKey, raw);
  } catch { /* In-memory snapshots still support navigation when browser storage is unavailable. */ }
}
export function mangaWorkSnapshot(identity: MangaWorkMember): MangaItem | undefined {
  const key = displayMemberKey(identity);
  if (snapshots.has(key)) return structuredClone(snapshots.get(key));
  try {
    const raw = window.sessionStorage.getItem(snapshotKey);
    if (!raw || raw.length > 512_000) return;
    const items: unknown = JSON.parse(raw);
    if (!Array.isArray(items) || items.length > 200) return;
    const item = items.find(item => item && isProviderId(item.providerId) && typeof item.itemId === "string" && typeof item.title === "string" && item.title.length <= 500 && typeof item.sourceUrl === "string" && displayMemberKey(item) === key);
    if (!item) return;
    const url = new URL(item.sourceUrl);
    if (url.origin !== MANGA_SOURCES.find(source => source.id === item.providerId)!.origin || url.username || url.password) return;
    if (item.coverUrl) { const cover = new URL(item.coverUrl); if (cover.protocol !== "https:" || cover.username || cover.password) return; }
    if (item.authors && (!Array.isArray(item.authors) || item.authors.some((author: unknown) => typeof author !== "string"))) return;
    snapshots.set(key, item);
    return structuredClone(item);
  } catch { return; }
}
