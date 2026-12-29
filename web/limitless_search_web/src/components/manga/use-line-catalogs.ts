"use client";

import { useEffect, useState } from "react";
import { mangaBrowserRuntime, mangaOperation } from "@/lib/manga/browser-runtime";
import { catalogCoverage, type CatalogCoverage } from "@/lib/manga/catalog-coverage";
import { appendCatalog } from "@/lib/manga/catalog-view";
import { MangaRequestError, normalizeError } from "@/lib/manga/errors";
import { displayMemberKey } from "@/lib/manga/search-view";
import { type MangaWorkMember } from "@/lib/manga/unified-work";
import { type ChapterCatalog, type MangaError, type PageRequest } from "@/lib/manga/types";

interface LineCatalog { catalog?: ChapterCatalog; coverage?: CatalogCoverage; error?: MangaError; done: boolean }
const recent = new Map<string, { result: LineCatalog; expires: number }>();

// Fetch the selected catalog first. Other lines can be ranked while the reader browses it.
export function useLineCatalogs(lines: readonly MangaWorkMember[], selected: MangaWorkMember | undefined, revision: string | null) {
  const [results, setResults] = useState<Record<string, LineCatalog>>({});
  const selection = selected && displayMemberKey(selected);
  const signature = JSON.stringify(lines);
  useEffect(() => {
    const controller = new AbortController(), { signal } = controller;
    const members: MangaWorkMember[] = JSON.parse(signature);
    members.sort((a, b) => Number(displayMemberKey(b) === selection) - Number(displayMemberKey(a) === selection));
    const publish = (key: string, result: LineCatalog) => {
      if (!signal.aborted) setResults(previous => ({ ...previous, [key]: result }));
    };
    async function read() {
      for (const member of members) {
        if (signal.aborted) return;
        const key = displayMemberKey(member), cacheKey = JSON.stringify([revision, key]);
        const cached = recent.get(cacheKey);
        if (cached && cached.expires > Date.now()) { publish(key, cached.result); continue; }
        const adapter = mangaBrowserRuntime().adapters.find(source => source.providerId === member.providerId)!;
        let catalog: ChapterCatalog | undefined, coverage: CatalogCoverage | undefined;
        let page: PageRequest | null = { kind: "page", page: 1 };
        const seen = new Set<string>();
        try {
          while (page) {
            const request: PageRequest = page, cursor = JSON.stringify(request);
            if (seen.has(cursor) || seen.size >= 1000) throw new MangaRequestError(member.providerId, "catalog", "UNAVAILABLE");
            seen.add(cursor);
            const data: ChapterCatalog = await mangaOperation(member.providerId, "catalog", signal, inner => adapter.catalog(member, request, { signal: inner }));
            signal.throwIfAborted();
            if (data.providerId !== member.providerId || data.itemId !== member.itemId) throw new MangaRequestError(member.providerId, "catalog", "PARSE_FAILED");
            const combined = appendCatalog(catalog, data);
            coverage = catalogCoverage(combined);
            catalog = combined;
            page = data.pagination.next;
            if (page && key === selection) publish(key, { catalog, coverage, done: false });
          }
          if (!catalog || !coverage) continue;
          const result = { catalog, coverage, done: true };
          if (result.coverage.complete) {
            recent.delete(cacheKey);
            recent.set(cacheKey, { result, expires: Date.now() + 120_000 });
            if (recent.size > 32) recent.delete(recent.keys().next().value!);
          }
          publish(key, result);
        } catch (error) {
          if (signal.aborted) return;
          // Only chapters delivered before a failed subsequent page are confirmed.
          if (catalog) catalog = { ...catalog, completeness: "partial" };
          const failure = normalizeError(error, member.providerId, "catalog");
          publish(key, { catalog, coverage: coverage && { ...coverage, complete: false }, error: failure, done: true });
          if (failure.code === "CLOUDFLARE_CHALLENGE" || failure.code === "SITE_ORIGIN_REJECTED") return;
        }
      }
    }
    void read();
    return () => controller.abort();
  }, [signature, selection, revision]);
  return results;
}
