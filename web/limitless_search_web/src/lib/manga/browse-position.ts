import { encodeItemId, isProviderId, parseSearchContext, searchContextParams } from "./routes";
import type { ItemIdentity } from "./types";
import { isLanguage } from "../locale";
const KEY = "limitless:manga:browse:v1";
interface BrowsePosition extends ItemIdentity { key: string; chapterId?: string; sourceId?: string; at: number; }
export function searchBrowseKey(base: string, context: string): string { return `${base}?${searchContextParams(parseSearchContext(new URLSearchParams(context)))}`; }
export function detailBrowseKey(item: ItemIdentity): string { return JSON.stringify([item.providerId, item.itemId, ...(item.contentLanguage && item.contentLanguage !== "zh" ? [item.contentLanguage] : [])]); }
export function bookshelfBrowseKey(base: string): string { return `${base}/bookshelf`; }
export function cardElementId(item: ItemIdentity & { sourceId?: string }): string { return `manga-card-${item.providerId}-${encodeItemId(item.itemId)}${item.sourceId === undefined ? "" : `.${encodeItemId(item.sourceId)}`}${item.contentLanguage && item.contentLanguage !== "zh" ? `.${item.contentLanguage}` : ""}`; }
function records(): BrowsePosition[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    return value?.version === 1 && Array.isArray(value.records) ? value.records.filter((r: BrowsePosition) => r && typeof r.key === "string" && r.key.length <= 12000 && isProviderId(r.providerId) && typeof r.itemId === "string" && r.itemId.length <= 8192 && (r.contentLanguage === undefined || isLanguage(r.contentLanguage)) && (r.chapterId === undefined || (typeof r.chapterId === "string" && r.chapterId.length <= 8192)) && (r.sourceId === undefined || typeof r.sourceId === "string") && Number.isFinite(r.at)).slice(0, 20) : [];
  } catch { return []; }
}
export function rememberBrowse(key: string, item: ItemIdentity & { sourceId?: string }, chapterId?: string): void {
  try { sessionStorage.setItem(KEY, JSON.stringify({ version: 1, records: [{ key, providerId: item.providerId, itemId: item.itemId, contentLanguage: item.contentLanguage, sourceId: item.sourceId, chapterId, at: Date.now() }, ...records().filter(r => r.key !== key)].slice(0, 20) })); } catch {}
}
export function browsePosition(key: string): BrowsePosition | undefined { return records().find(r => r.key === key); }
