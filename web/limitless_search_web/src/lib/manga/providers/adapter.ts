import { MangaRequestError } from "../errors";
import { assertSearchLanguage, buildSearchRequest, buildSuggestionRequest, sourceSupportsOperation, searchContentLanguage } from "../sources";
import { createBrowserTransport, type BrowserTransport } from "../transport";
import type {
  MangaNodeTransport,
  MangaSourceNodeTransport,
} from "../node-transport";
import { MANGA_NODE_PROTOCOL } from "../node-protocol";
import { sourcePayloadForRequest } from "../node-source-protocol";
import { readImageBytes } from "../media";
import { explicitEmptyChapter } from "./empty-chapter";
import { chapterKey } from "../types";
import type {
  AdapterContext,
  ChapterCatalog,
  ChapterIdentity,
  ChapterImages,
  ItemIdentity,
  MangaAdapter,
  MangaItem,
  MangaImage,
  Operation,
  PageRequest,
  ProviderId,
  SearchPage,
  SearchRequest,
} from "../types";
import { attr, document, first, tag } from "./html";
import {
  chapterUrl,
  identityUrl,
  normalizeImages,
  safeUrl,
  sourceOrigin,
} from "./normalize";
import {
  parseCatalog,
  parseDetail,
  parseDomImages,
  parseHtmlSuggestions,
  parseSearch,
} from "./parsers";
import {
  parseDumanwuImages,
  parseDumanwuMoreChapters,
  parseManbenImageBatch,
  parseManbenInlineImages,
  parseManbenSuggestions,
  parseManhuaguiImages,
  parseRumanhuaImages,
  parseSuggestionArray,
} from "./data";

export interface SourceAdapter extends MangaAdapter {
  detail(item: ItemIdentity, context: AdapterContext): Promise<MangaItem>;
  catalog(
    item: ItemIdentity,
    page: PageRequest,
    context: AdapterContext,
  ): Promise<ChapterCatalog>;
  chapterImages(
    chapter: ChapterIdentity,
    context: AdapterContext,
  ): Promise<ChapterImages>;
  suggest(request: SearchRequest, context: AdapterContext): Promise<SearchPage>;
  imageBytes(
    image: MangaImage,
    context: AdapterContext,
  ): Promise<{
    bytes: Uint8Array;
    contentType: string;
    format: NonNullable<MangaImage["format"]>;
  }>;
}
export interface SourceAdapterOptions {
  transport?: BrowserTransport;
  /** Reuse the existing approved search-only node when explicitly selected by the caller. */
  searchTransport?: MangaNodeTransport;
  /** Explicitly selected extended node for all source data and image bytes. */
  nodeTransport?: MangaSourceNodeTransport;
  /** Independently selected source media path; never an automatic node failure fallback. */
  mediaTransport?: BrowserTransport;
}
export function createSourceAdapter(
  providerId: ProviderId,
  options: SourceAdapterOptions = {},
): SourceAdapter {
  if (!sourceSupportsOperation(providerId, "detail")) throw new MangaRequestError(providerId, "detail", "UNAVAILABLE");
  const transport = options.transport ?? createBrowserTransport();
  const observedSearchPages = new Map<string, string>();
  const searchTransport = options.nodeTransport ?? options.searchTransport;
  const chapters = new Map<string, ChapterImages>();
  const sourceText = async (
    operation: Operation,
    request: Parameters<BrowserTransport["text"]>[2],
    signal: AbortSignal,
    scope: ItemIdentity | ChapterIdentity,
  ) =>
    options.nodeTransport
      ? (
          await options.nodeTransport.sourceDocument(
            sourcePayloadForRequest(providerId, operation, request, scope),
            signal,
          )
        ).document
      : transport.text(providerId, operation, request, signal);
  const read = (
    operation: Operation,
    url: string,
    signal: AbortSignal,
    scope: ItemIdentity | ChapterIdentity,
  ) => sourceText(operation, { url, method: "GET" }, signal, scope);
  const parse = async <T>(
    operation: Operation,
    signal: AbortSignal,
    work: () => T | Promise<T>,
  ): Promise<T> => {
    try {
      signal.throwIfAborted();
      const result = await work();
      signal.throwIfAborted();
      return result;
    } catch (error) {
      if (signal.aborted)
        throw new MangaRequestError(providerId, operation, "CANCELLED");
      if (error instanceof MangaRequestError) throw error;
      throw new MangaRequestError(providerId, operation, "PARSE_FAILED");
    }
  };
  const adapter: SourceAdapter = {
    providerId,
    accessPath: searchTransport ? "freeanime_manga_v2" : "source_direct",
    operationAccessPaths: {
      search: searchTransport ? "freeanime_manga_v2" : "source_direct",
      detail: options.nodeTransport ? "freeanime_manga_v2" : "source_direct",
      catalog: options.nodeTransport ? "freeanime_manga_v2" : "source_direct",
      chapterImages: options.nodeTransport
        ? "freeanime_manga_v2"
        : "source_direct",
      imageDisplay:
        options.nodeTransport && !options.mediaTransport
          ? "freeanime_manga_v2"
          : "source_direct",
      imageBytes:
        options.nodeTransport && !options.mediaTransport
          ? "freeanime_manga_v2"
          : "source_direct",
    },
    async search(request, { signal }) {
      assertSearchLanguage(providerId, request);
      if (
        typeof request.keyword !== "string" ||
        !request.keyword.trim() ||
        Object.keys(request.parameters ?? {}).length ||
        request.pagination.pageSize !== undefined
      )
        throw new MangaRequestError(providerId, "search", "INVALID_REQUEST");
      let effective = request;
      if (request.pagination.kind === "cursor") {
        const cursor = request.pagination.cursor,
          keyword = request.keyword.trim();
        if (!cursor || observedSearchPages.get(cursor) !== JSON.stringify([keyword, searchContentLanguage(request)]))
          throw new MangaRequestError(providerId, "search", "INVALID_REQUEST");
        const u = new URL(cursor),
          page =
            providerId === "manhuagui"
              ? Number(u.pathname.match(/_p(\d+)\.html$/)?.[1])
              : providerId === "rumanhua"
                ? Number(u.pathname.match(/^\/search\/(.+)\/(\d+)\/?$/)?.[2])
              : Number(u.searchParams.get("page"));
        effective = { ...request, pagination: { kind: "page", page } };
        // The existing node only supports its established page contracts.
        if (
          searchTransport &&
          providerId === "dumanwu"
        )
          throw new MangaRequestError(providerId, "search", "UNAVAILABLE");
      }
      const body = searchTransport
        ? (await searchTransport.searchDocument(providerId, effective, signal))
            .document
        : await transport.text(
            providerId,
            "search",
            request.pagination.kind === "cursor"
              ? { url: request.pagination.cursor!, method: "GET" }
              : buildSearchRequest(providerId, request),
            signal,
          );
      const result = await parse("search", signal, () =>
        parseSearch(providerId, body, effective),
      );
      if (
        result.pagination.next?.kind === "cursor" &&
        result.pagination.next.cursor
      ) {
        observedSearchPages.set(
          result.pagination.next.cursor,
          JSON.stringify([request.keyword.trim(), searchContentLanguage(request)]),
        );
        if (observedSearchPages.size > 128)
          observedSearchPages.delete(observedSearchPages.keys().next().value!);
      }
      return {
        ...result,
        contentLanguage: "zh",
        items: result.items.map(item => ({ ...item, contentLanguage: "zh" })),
        pagination: { ...result.pagination, current: request.pagination },
      };
    },
    async suggest(request, { signal }) {
      const req = buildSuggestionRequest(providerId, request),
        body = options.nodeTransport
          ? (
              await options.nodeTransport.sourceDocument(
                {
                  protocol: MANGA_NODE_PROTOCOL,
                  providerId,
                  operation: "suggest",
                  keyword: request.keyword.trim(),
                },
                signal,
              )
            ).document
          : await transport.text(providerId, "search", req, signal);
      return parse("search", signal, () =>
        providerId === "manben"
          ? parseManbenSuggestions(body, request)
          : providerId === "tuku" || providerId === "dm5"
            ? parseHtmlSuggestions(providerId, body, request)
            : parseSuggestionArray(providerId, body, request),
      );
    },
    async detail(item, { signal }) {
      const body = await read(
        "detail",
        identityUrl(item, providerId, "detail"),
        signal,
        item,
      );
      return parse("detail", signal, () => parseDetail(providerId, body, item));
    },
    async catalog(item, page, { signal }) {
      identityUrl(item, providerId, "catalog");
      if (
        page.kind !== "page" ||
        page.page !== 1 ||
        page.pageSize !== undefined
      )
        throw new MangaRequestError(providerId, "catalog", "UNAVAILABLE");
      const body = await read(
        "catalog",
        identityUrl(item, providerId, "catalog"),
        signal,
        item,
      );
      return parse("catalog", signal, async () => {
        const catalog = parseCatalog(providerId, body, item, page);
        if (providerId !== "dumanwu" || catalog.completeness !== "partial")
          return catalog;
        const more = await sourceText(
          "catalog",
          {
            url: sourceOrigin(providerId) + "/morechapter",
            method: "POST",
            body: new URLSearchParams({
              id: item.itemId.replace(/^\/|\/$/g, ""),
            }),
          },
          signal,
          item,
        );
        return parseDumanwuMoreChapters(more, catalog);
      });
    },
    async chapterImages(chapter, { signal }) {
      const url = chapterUrl(chapter, providerId);
      // Verify chapter ownership using this item's catalog, including across standalone calls.
      const catalog = await adapter.catalog(
        chapter,
        { kind: "page", page: 1 },
        { signal },
      );
      const owned = catalog.sections
        .flatMap((s) => s.chapters)
        .find((c) => c.chapterId === chapter.chapterId);
      if (!owned)
        throw new MangaRequestError(
          providerId,
          "chapterImages",
          "INVALID_REQUEST",
        );
      const body = await read("chapterImages", url, signal, chapter);
      const result = await parse("chapterImages", signal, async () => {
        const empty = explicitEmptyChapter(body, chapter);
        if (empty) return empty;
        if (providerId === "dumanwu") return parseDumanwuImages(body, chapter);
        if (providerId === "tuku" || providerId === "dm5")
          return parseDomImages(providerId, body, chapter, owned.expectedPages);
        if (providerId === "rumanhua")
          return parseRumanhuaImages(body, chapter);
        if (providerId === "manhuagui") {
          const root = document(body, providerId, "chapterImages"),
            src = attr(
              first(
                root,
                (n) =>
                  tag(n) === "script" &&
                  /\/scripts\/config_[a-f\d]+\.js$/i.test(attr(n, "src")),
              ) ?? root,
              "src",
            );
          const configUrl = safeUrl(src, sourceOrigin(providerId));
          if (
            !configUrl ||
            new URL(configUrl).origin !== "https://cf.mhgui.com"
          )
            throw new MangaRequestError(
              providerId,
              "chapterImages",
              "PARSE_FAILED",
            );
          return parseManhuaguiImages(
            body,
            chapter,
            await read("chapterImages", configUrl, signal, chapter),
          );
        }
        const inlinePages = parseManbenInlineImages(body, chapter);
        if (inlinePages) return inlinePages;
        const pages: { url: string; index: number }[] = [];
        let expected = 0;
        for (let batch = 1; batch <= 2500; batch++) {
          const requestUrl = new URL(
            "/imageshow.ashx",
            sourceOrigin(providerId),
          );
          requestUrl.search = new URLSearchParams({
            cid: chapter.chapterId.match(/\d+/)![0],
            page: String(batch),
            showtype: "1",
            ispre: "0",
          }).toString();
          const data = parseManbenImageBatch(
            await read("chapterImages", requestUrl.href, signal, chapter),
            chapter,
          );
          if (data.pages[0].index !== pages.length)
            throw new MangaRequestError(
              providerId,
              "chapterImages",
              "PARSE_FAILED",
            );
          pages.push(...data.pages);
          if (data.isEnd) {
            expected = data.lastPage;
            break;
          }
        }
        if (!expected)
          throw new MangaRequestError(
            providerId,
            "chapterImages",
            "PARSE_FAILED",
          );
        return normalizeImages(chapter, pages, expected);
      });
      chapters.set(chapterKey(chapter), structuredClone(result));
      if (chapters.size > 8) chapters.delete(chapters.keys().next().value!);
      return result;
    },
    async imageBytes(image, { signal }) {
      chapterUrl(image, providerId);
      const pages = chapters.get(chapterKey(image)),
        known = pages?.images.find(
          (i) =>
            i.pageIndex === image.pageIndex &&
            i.imageId === image.imageId &&
            i.url === image.url,
        );
      if (!known || pages?.expectedPages === undefined)
        throw new MangaRequestError(
          providerId,
          "imageBytes",
          "INVALID_REQUEST",
        );
      if (
        known.address.expiresAt &&
        Date.parse(known.address.expiresAt) <= Date.now()
      )
        throw new MangaRequestError(providerId, "imageBytes", "EXPIRED_IMAGE");
      if (options.nodeTransport && !options.mediaTransport)
        return options.nodeTransport.imageBytes(
          {
            protocol: MANGA_NODE_PROTOCOL,
            providerId,
            itemId: image.itemId,
            chapterId: image.chapterId,
            pageIndex: image.pageIndex,
            expectedPages: pages.expectedPages,
          },
          signal,
        );
      return readImageBytes(known, options.mediaTransport ?? transport, signal);
    },
  };
  return adapter;
}
