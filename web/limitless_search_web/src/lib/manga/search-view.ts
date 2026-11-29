import { Converter } from "opencc-js/t2cn";
import { PROVIDER_IDS, type ContentLanguage, type DisplayGroup, type ItemIdentity, type MangaItem, type ProviderId, type SourceSearchResult } from "./types";
import type { MangaResultSort, MangaSearchDisplay } from "./search-display";
import { sourceUpdatedTime } from "./format";
export interface MangaSearchEntry {
  item: MangaItem;
  key: string;
  titleKey: string;
  sourceIndex: number;
  updatedTime: number | null;
}
export interface MangaResultBlock { entries: readonly MangaSearchEntry[]; group?: DisplayGroup; }

let toSimplified: ReturnType<typeof Converter> | undefined;
/** Candidate comparison only. Keep every word, qualifier, number and symbol. */
export function displayTitleKey(title: string, language: ContentLanguage = "zh"): string {
  toSimplified ??= Converter({ from: "t", to: "cn" });
  const normalized = title.normalize("NFKC");
  return (language === "zh" || language === "zh-TW" ? toSimplified(normalized) : normalized).trim().replace(/\s+/gu, " ").toLowerCase();
}
/** A display lookup, not a replacement for itemKey/localItemKey or any protocol ID. */
export function displayMemberKey(item: ItemIdentity & { sourceId?: string }): string {
  return JSON.stringify([item.providerId, item.itemId, item.sourceId ?? null, ...(item.contentLanguage && item.contentLanguage !== "zh" ? [item.contentLanguage] : [])]);
}
/** Current page per source, in a fixed order, independent of response arrival. */
export function prepareMangaSearchResults(results: Partial<Record<ProviderId, SourceSearchResult>>): MangaSearchEntry[] {
  const entries: MangaSearchEntry[] = [], seen = new Set<string>();
  for (const id of PROVIDER_IDS) {
    results[id]?.data?.items.forEach((item, sourceIndex) => {
      // A malformed cross-source item must never acquire the containing source's identity.
      if (item.providerId !== id) return;
      const key = displayMemberKey(item);
      if (seen.has(key)) return;
      seen.add(key);
      entries.push({ item, key, sourceIndex, titleKey: displayTitleKey(item.title, item.contentLanguage), updatedTime: sourceUpdatedTime(item.updatedAt) });
    });
  }
  return entries;
}
const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export function compareMangaSearchEntries(sort: MangaResultSort, order: readonly ProviderId[] = PROVIDER_IDS) {
  const rank = new Map(order.map((id, index) => [id, index]));
  return (a: MangaSearchEntry, b: MangaSearchEntry): number => {
    if (sort === "updated") {
      if (a.updatedTime === null && b.updatedTime !== null) return 1;
      if (a.updatedTime !== null && b.updatedTime === null) return -1;
      if (a.updatedTime !== null && b.updatedTime !== null && a.updatedTime !== b.updatedTime) return b.updatedTime - a.updatedTime;
    }
    if (sort !== "source") {
      const title = compareText(a.titleKey, b.titleKey) || compareText(a.item.title, b.item.title);
      if (title) return title;
    }
    return (rank.get(a.item.providerId) ?? PROVIDER_IDS.length) - (rank.get(b.item.providerId) ?? PROVIDER_IDS.length)
      || (sort === "source" ? a.sourceIndex - b.sourceIndex : 0) || compareText(a.key, b.key);
  };
}

/** Similar titles are candidates, never an automatically verified DisplayGroup. */
export function mangaGroupCandidates(entries: readonly MangaSearchEntry[]) {
  const buckets = new Map<string, MangaSearchEntry[]>();
  for (const entry of entries) {
    if (!entry.titleKey) continue;
    const key = JSON.stringify([entry.item.contentLanguage ?? "zh", entry.titleKey]);
    const bucket = buckets.get(key) ?? [];
    bucket.push(entry); buckets.set(key, bucket);
  }
  return [...buckets.entries()].filter(([, items]) => new Set(items.map(e => e.item.providerId)).size > 1)
    .sort(([a], [b]) => compareText(a, b)).map(([titleKey, items]) => ({ titleKey, entries: items.sort(compareMangaSearchEntries("source")) }));
}
/** Only the explicit confirmation UI calls this; same-provider works stay separate. */
export function confirmMangaDisplayGroup(items: readonly MangaItem[]): DisplayGroup | null {
  if (items.length < 2 || items.length > PROVIDER_IDS.length || new Set(items.map(i => i.providerId)).size !== items.length) return null;
  const language = items[0].contentLanguage ?? "zh";
  const titleKey = displayTitleKey(items[0].title, language);
  if (!titleKey || items.some(i => (i.contentLanguage ?? "zh") !== language || displayTitleKey(i.title, language) !== titleKey)) return null;
  const sorted = [...items].sort((a, b) => compareText(displayMemberKey(a), displayMemberKey(b)));
  const members = sorted.map(({ providerId, itemId, sourceId, contentLanguage }) => ({ providerId, itemId, ...(sourceId === undefined ? {} : { sourceId }), ...(contentLanguage === undefined ? {} : { contentLanguage }) }));
  return { groupId: JSON.stringify(["display", ...members.map(displayMemberKey)]), title: sorted[0].title, members, basis: "user_confirmed" };
}

export function mangaSearchResultView(entries: readonly MangaSearchEntry[], groups: readonly DisplayGroup[], display: MangaSearchDisplay, order: readonly ProviderId[] = PROVIDER_IDS) {
  const visible = entries.filter(e => display.providers === null || display.providers.includes(e.item.providerId));
  const byKey = new Map(entries.map(e => [e.key, e]));
  const visibleKeys = new Set(visible.map(e => e.key)), used = new Set<string>();
  const blocks: MangaResultBlock[] = [];
  const sourceCompare = compareMangaSearchEntries("source", order), compare = compareMangaSearchEntries(display.sort, order);
  if (display.mode === "groups") for (const group of groups) {
    const full = group.members.map(member => byKey.get(displayMemberKey(member)));
    // Groups are page scoped, disjoint, and still require the exact original identities.
    if (full.some(e => !e) || full.length < 2 || new Set(full.map(e => e!.item.providerId)).size !== full.length || full.some(e => used.has(e!.key))) continue;
    if (full.some(e => e!.titleKey !== full[0]!.titleKey || (e!.item.contentLanguage ?? "zh") !== (full[0]!.item.contentLanguage ?? "zh"))) continue;
    const members = full.filter((e): e is MangaSearchEntry => !!e && visibleKeys.has(e.key));
    if (members.length < 2) continue;
    members.forEach(e => used.add(e.key));
    blocks.push({ group, entries: members.sort(sourceCompare) });
  }
  for (const entry of visible) if (!used.has(entry.key)) blocks.push({ entries: [entry] });
  const anchors = new Map<MangaResultBlock, MangaSearchEntry>();
  for (const block of blocks) {
    if (block.entries.length === 1) continue;
    let anchor = block.entries[0];
    for (let index = 1; index < block.entries.length; index++) {
      if (compare(block.entries[index], anchor) < 0) anchor = block.entries[index];
    }
    anchors.set(block, anchor);
  }
  const anchor = (block: MangaResultBlock) => block.entries.length === 1 ? block.entries[0] : anchors.get(block)!;
  blocks.sort((a, b) => compare(anchor(a), anchor(b)));
  return { blocks, entries: [...visible].sort(compare), itemCount: visible.length, groupCount: blocks.filter(b => b.group).length };
}

// Explicit confirmations live only in this browser session, bounded like browse positions.
// They never enter reader storage, source preferences, a URL or a network payload.
const sessions = new Map<string, readonly DisplayGroup[]>();
export function mangaDisplayGroups(signature: string): readonly DisplayGroup[] { return sessions.get(signature) ?? []; }
export function rememberMangaDisplayGroups(signature: string, groups: readonly DisplayGroup[]): void {
  sessions.delete(signature); sessions.set(signature, groups.slice(0, 100));
  if (sessions.size > 20) sessions.delete(sessions.keys().next().value!);
}
