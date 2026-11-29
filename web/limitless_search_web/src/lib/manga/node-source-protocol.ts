import { MangaRequestError } from "./errors";
import { MANGA_NODE_PROTOCOL, MANGA_DOCUMENT_LIMIT } from "./node-protocol";
import { buildSuggestionRequest, sourceSupportsOperation, type BrowserRequest } from "./sources";
import {
  PROVIDER_IDS,
  type ChapterIdentity,
  type ItemIdentity,
  type Operation,
  type ProviderId,
} from "./types";
import {
  chapterUrl,
  identityUrl,
  sourceOrigin,
  sourcePath,
} from "./providers/normalize";

export const MANGA_SOURCE_ENDPOINT = "/api/manga/source-document";
export const MANGA_IMAGE_ENDPOINT = "/api/manga/image-bytes";
export const MANGA_IMAGE_LIMIT = 16 << 20;
export type SourceDocumentKind =
  | "detail"
  | "catalog"
  | "chapterImages"
  | "catalogMore"
  | "chapterBatch"
  | "chapterConfig"
  | "suggest";
export interface MangaSourcePayload {
  protocol: typeof MANGA_NODE_PROTOCOL;
  providerId: ProviderId;
  operation: SourceDocumentKind;
  itemId?: string;
  chapterId?: string;
  page?: number;
  keyword?: string;
  configId?: string;
}
export interface MangaSourceDocument {
  protocol: typeof MANGA_NODE_PROTOCOL;
  providerId: ProviderId;
  operation: SourceDocumentKind;
  sourceUrl: string;
  contentType: string;
  document: string;
  fetchedAt: string;
}
export interface MangaImagePayload extends ChapterIdentity {
  protocol: typeof MANGA_NODE_PROTOCOL;
  pageIndex: number;
  expectedPages: number;
}
export const sourceOperation = (kind: SourceDocumentKind): Operation =>
  kind === "catalogMore"
    ? "catalog"
    : kind === "chapterBatch" || kind === "chapterConfig"
      ? "chapterImages"
      : kind === "suggest"
        ? "search"
        : kind;

/** Fixed contracts only; neither a URL nor arbitrary method/body is accepted on the wire. */
export function sourceDocumentRequest(
  payload: MangaSourcePayload,
): BrowserRequest {
  const { providerId: id, operation: kind } = payload,
    operation = sourceOperation(kind);
  if (payload.protocol !== MANGA_NODE_PROTOCOL || !PROVIDER_IDS.includes(id))
    throw new MangaRequestError(id, "detail", "INVALID_REQUEST");
  if (!sourceSupportsOperation(id, operation)) throw new MangaRequestError(id, operation, "UNAVAILABLE");
  const allowed: Record<SourceDocumentKind, string[]> = {
    detail: ["itemId"],
    catalog: ["itemId"],
    chapterImages: ["itemId", "chapterId"],
    catalogMore: ["itemId"],
    chapterBatch: ["itemId", "chapterId", "page"],
    chapterConfig: ["itemId", "chapterId", "configId"],
    suggest: ["keyword"],
  };
  if (
    !Object.hasOwn(allowed, kind) ||
    Object.keys(payload).some(
      (k) =>
        !["protocol", "providerId", "operation", ...allowed[kind]].includes(k),
    )
  )
    throw new MangaRequestError(id, operation, "INVALID_REQUEST");
  if (kind === "suggest") {
    if (typeof payload.keyword !== "string")
      throw new MangaRequestError(id, operation, "INVALID_REQUEST");
    return buildSuggestionRequest(id, {
      keyword: payload.keyword,
      pagination: { kind: "page", page: 1 },
    });
  }
  const item = { providerId: id, itemId: payload.itemId! };
  const itemUrl = identityUrl(item, id, operation);
  if (kind === "detail" || kind === "catalog")
    return { url: itemUrl, method: "GET" };
  if (kind === "catalogMore") {
    if (id !== "dumanwu")
      throw new MangaRequestError(id, operation, "UNAVAILABLE");
    return {
      url: sourceOrigin(id) + "/morechapter",
      method: "POST",
      body: new URLSearchParams({ id: item.itemId.slice(1, -1) }),
    };
  }
  const chapter = { ...item, chapterId: payload.chapterId! };
  const url = chapterUrl(chapter, id);
  if (kind === "chapterImages") return { url, method: "GET" };
  if (kind === "chapterBatch") {
    if (
      id !== "manben" ||
      !Number.isSafeInteger(payload.page) ||
      payload.page! < 1 ||
      payload.page! > 2500
    )
      throw new MangaRequestError(id, operation, "INVALID_REQUEST");
    const u = new URL("/imageshow.ashx", sourceOrigin(id));
    u.search = new URLSearchParams({
      cid: chapter.chapterId.match(/\d+/)![0],
      page: String(payload.page),
      showtype: "1",
      ispre: "0",
    }).toString();
    return { url: u.href, method: "GET" };
  }
  if (
    id !== "manhuagui" ||
    typeof payload.configId !== "string" ||
    !/^[a-f\d]{40}$/i.test(payload.configId)
  )
    throw new MangaRequestError(id, operation, "INVALID_REQUEST");
  return {
    url: `https://cf.mhgui.com/scripts/config_${payload.configId}.js`,
    method: "GET",
  };
}
export function parseSourcePayload(value: unknown): MangaSourcePayload {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new MangaRequestError("tuku", "detail", "INVALID_REQUEST");
  const payload = value as MangaSourcePayload;
  sourceDocumentRequest(payload);
  return payload;
}
export function sourcePayloadForRequest(
  id: ProviderId,
  operation: Operation,
  request: BrowserRequest,
  scope: ItemIdentity | ChapterIdentity,
): MangaSourcePayload {
  const u = new URL(request.url),
    base = {
      protocol: MANGA_NODE_PROTOCOL,
      providerId: id,
      itemId: scope.itemId,
    } as const;
  let payload: MangaSourcePayload;
  if (u.origin === sourceOrigin(id) && sourcePath(u.pathname, id, "item"))
    payload = {
      ...base,
      operation: operation === "catalog" ? "catalog" : "detail",
    };
  else if (
    u.origin === sourceOrigin(id) &&
    sourcePath(u.pathname, id, "chapter")
  )
    payload = {
      ...base,
      operation: "chapterImages",
      chapterId: (scope as ChapterIdentity).chapterId,
    };
  else if (
    id === "dumanwu" &&
    u.origin === sourceOrigin(id) &&
    u.pathname === "/morechapter"
  )
    payload = { ...base, operation: "catalogMore" };
  else if (
    id === "manben" &&
    u.origin === sourceOrigin(id) &&
    u.pathname === "/imageshow.ashx"
  )
    payload = {
      ...base,
      operation: "chapterBatch",
      chapterId: (scope as ChapterIdentity).chapterId,
      page: Number(u.searchParams.get("page")),
    };
  else if (id === "manhuagui" && u.origin === "https://cf.mhgui.com")
    payload = {
      ...base,
      operation: "chapterConfig",
      chapterId: (scope as ChapterIdentity).chapterId,
      configId: u.pathname.match(/^\/scripts\/config_([a-f\d]{40})\.js$/i)?.[1],
    };
  else throw new MangaRequestError(id, operation, "INVALID_REQUEST");
  const expected = sourceDocumentRequest(payload);
  if (
    expected.url !== u.href ||
    expected.method !== request.method ||
    expected.body?.toString() !== request.body?.toString()
  )
    throw new MangaRequestError(id, operation, "INVALID_REQUEST");
  return payload;
}
export function validateSourceDocument(
  value: unknown,
  payload: MangaSourcePayload,
): MangaSourceDocument {
  const op = sourceOperation(payload.operation);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new MangaRequestError(payload.providerId, op, "PARSE_FAILED");
  const data = value as MangaSourceDocument;
  if (data.protocol !== MANGA_NODE_PROTOCOL)
    throw new MangaRequestError(payload.providerId, op, "PROTOCOL_MISMATCH");
  if (
    data.providerId !== payload.providerId ||
    data.operation !== payload.operation ||
    data.sourceUrl !== sourceDocumentRequest(payload).url ||
    typeof data.document !== "string" ||
    !data.document.trim() ||
    new TextEncoder().encode(data.document).length > MANGA_DOCUMENT_LIMIT * 3 ||
    typeof data.contentType !== "string" ||
    typeof data.fetchedAt !== "string" ||
    !Number.isFinite(Date.parse(data.fetchedAt))
  )
    throw new MangaRequestError(payload.providerId, op, "PARSE_FAILED");
  return {
    protocol: MANGA_NODE_PROTOCOL,
    providerId: payload.providerId,
    operation: payload.operation,
    sourceUrl: data.sourceUrl,
    contentType: data.contentType,
    document: data.document,
    fetchedAt: data.fetchedAt,
  };
}
export function parseImagePayload(value: unknown): MangaImagePayload {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new MangaRequestError("tuku", "imageBytes", "INVALID_REQUEST");
  const p = value as MangaImagePayload;
  if (PROVIDER_IDS.includes(p.providerId) && !sourceSupportsOperation(p.providerId, "imageBytes")) throw new MangaRequestError(p.providerId, "imageBytes", "UNAVAILABLE");
  if (
    p.protocol !== MANGA_NODE_PROTOCOL ||
    !PROVIDER_IDS.includes(p.providerId) ||
    Object.keys(p).some(
      (k) =>
        ![
          "protocol",
          "providerId",
          "itemId",
          "chapterId",
          "pageIndex",
          "expectedPages",
        ].includes(k),
    ) ||
    !Number.isSafeInteger(p.expectedPages) ||
    p.expectedPages < 1 ||
    p.expectedPages > 5000 ||
    !Number.isSafeInteger(p.pageIndex) ||
    p.pageIndex < 0 ||
    p.pageIndex >= p.expectedPages
  )
    throw new MangaRequestError(p.providerId, "imageBytes", "INVALID_REQUEST");
  chapterUrl(p, p.providerId);
  return p;
}
