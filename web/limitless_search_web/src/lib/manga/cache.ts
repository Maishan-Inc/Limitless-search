import type { ProviderId, SearchPage, SearchRequest } from "./types";
import { searchContentLanguage } from "./sources";

export function searchCacheKey(providerId: ProviderId, request: SearchRequest): string {
  const parameters = Object.entries(request.parameters ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const p = request.pagination;
  return JSON.stringify(["manga-v2", providerId, searchContentLanguage(request), request.keyword.trim(), p.kind, p.kind === "page" ? p.page : p.cursor, p.pageSize ?? null, parameters]);
}

/** Bounded in-memory LRU. Consumers receive copies; only successful pages are cached. */
export class SearchCache {
  private readonly entries = new Map<string, { expiresAt: number; data: SearchPage; fetchedAt: string }>();
  constructor(private readonly ttlMs = 60_000, private readonly maxEntries = 100, private readonly now: () => number = Date.now) {
    if (!Number.isFinite(ttlMs) || ttlMs < 0 || !Number.isSafeInteger(maxEntries) || maxEntries < 0) throw new RangeError("Invalid cache limits");
  }
  get(key: string): SearchPage | undefined {
    return this.getRecord(key)?.data;
  }
  getRecord(key: string): { data: SearchPage; fetchedAt: string } | undefined {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    if (entry.expiresAt <= this.now()) return;
    this.entries.set(key, entry);
    return structuredClone({ data: entry.data, fetchedAt: entry.fetchedAt });
  }
  set(key: string, data: SearchPage, fetchedAt = new Date(this.now()).toISOString()): void {
    if (this.ttlMs === 0 || this.maxEntries === 0 || data.warnings?.length) return;
    this.entries.delete(key);
    this.entries.set(key, { data: structuredClone(data), fetchedAt, expiresAt: this.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
  }
  clear(): void { this.entries.clear(); }
}
