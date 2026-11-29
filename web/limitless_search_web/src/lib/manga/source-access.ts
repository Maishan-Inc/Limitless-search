import type { SourceAdapter } from "./providers/adapter";
import type { MangaSourceAccess } from "./source-settings-store";

/** Preserve the six-source factory, every input identity and every return value. */
export function guardMangaSourceAdapter(adapter: SourceAdapter, access: MangaSourceAccess): SourceAdapter {
  const id = adapter.providerId;
  return {
    ...adapter,
    search: (request, { signal }) => access.run(id, "search", signal, inner => adapter.search(request, { signal: inner })),
    suggest: (request, { signal }) => access.run(id, "search", signal, inner => adapter.suggest(request, { signal: inner })),
    detail: (item, { signal }) => access.run(id, "detail", signal, inner => adapter.detail(item, { signal: inner })),
    catalog: (item, page, { signal }) => access.run(id, "catalog", signal, inner => adapter.catalog(item, page, { signal: inner })),
    chapterImages: (chapter, { signal }) => access.run(id, "chapterImages", signal, inner => adapter.chapterImages(chapter, { signal: inner })),
    imageBytes: (image, { signal }) => access.run(id, "imageBytes", signal, inner => adapter.imageBytes(image, { signal: inner })),
  };
}
