import type { MangaItem } from "./types";

/** Parsed, public catalogs only. Business errors and failed refreshes are never stored. */
export class MangaIndexCache {
  private readonly entries = new Map<string, { items: readonly MangaItem[]; expiresAt: number }>();
  constructor(private readonly maxEntries = 8, private readonly now: () => number = Date.now) {}
  get(key: string): readonly MangaItem[] | undefined {
    const value = this.entries.get(key);
    if (!value) return;
    this.entries.delete(key);
    if (value.expiresAt <= this.now()) return;
    this.entries.set(key, value);
    return structuredClone(value.items);
  }
  set(key: string, items: readonly MangaItem[], ttlMs: number): void {
    this.entries.delete(key);
    this.entries.set(key, { items: structuredClone(items), expiresAt: this.now() + ttlMs });
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
  }
}
