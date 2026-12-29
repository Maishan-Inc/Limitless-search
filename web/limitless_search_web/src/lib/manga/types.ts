import type { Language } from "../locale";

/** Content language is independent of the interface language, using the same identifiers. */
export type ContentLanguage = Language;
/** Manga is an independent protocol; it never extends cloud_types/merged_by_type. */
export const LEGACY_PROVIDER_IDS = [
  "tuku",
  "dm5",
  "dumanwu",
  "rumanhua",
  "manben",
  "manhuagui",
] as const;
export type LegacyProviderId = (typeof LEGACY_PROVIDER_IDS)[number];
export const SEARCH_ONLY_PROVIDER_IDS = ["dongman", "tonarinoyj", "ganganonline", "ganma", "mangaplus"] as const;
export type SearchOnlyProviderId = (typeof SEARCH_ONLY_PROVIDER_IDS)[number];
export const PROVIDER_IDS = [...LEGACY_PROVIDER_IDS, ...SEARCH_ONLY_PROVIDER_IDS] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export type Operation =
  | "search"
  | "detail"
  | "catalog"
  | "chapterImages"
  | "imageDisplay"
  | "imageBytes"
  | "zip";
export type RequestState =
  | "unverified"
  | "loading"
  | "success"
  | "empty"
  | "timeout"
  | "rate_limited"
  | "access_failed"
  | "parse_failed"
  | "partial"
  | "cancelled"
  | "unavailable"
  | "region_unavailable"
  | "maintenance"
  | "unconfigured";
export type ErrorCode =
  | "TIMEOUT"
  | "CANCELLED"
  | "RATE_LIMITED"
  | "ACCESS_FAILED"
  | "CLOUDFLARE_CHALLENGE"
  | "SITE_ORIGIN_REJECTED"
  | "SEARCH_CAPTCHA_FAILED"
  | "SEARCH_CAPTCHA_UNAVAILABLE"
  | "HTTP_ERROR"
  | "PARSE_FAILED"
  | "UNAVAILABLE"
  | "UNCONFIGURED"
  | "SOURCE_DISABLED"
  | "SOURCE_CONFIG_UNAVAILABLE"
  | "INVALID_REQUEST"
  | "INVALID_KEYWORD_LENGTH"
  | "SEARCH_MATCH_UNVERIFIED"
  | "INVALID_IMAGE"
  | "IMAGE_TOO_LARGE"
  | "EXPIRED_IMAGE"
  | "NODE_UNCONFIGURED"
  | "NODE_UNAUTHORIZED"
  | "PROTOCOL_MISMATCH"
  | "GEOIP_BLOCKING"
  | "MAINTENANCE"
  | "UPSTREAM_ERROR"
  | "UPSTREAM_UNAUTHORIZED"
  | "CONTENT_LANGUAGE_UNSUPPORTED";
export type DataAccessPath = "source_direct" | "freeanime_manga_v2" | "restricted_server";
export interface MangaError {
  code: ErrorCode;
  providerId: ProviderId;
  operation: Operation;
  message: string;
  retryable: boolean;
  httpStatus?: number;
  retryAfterMs?: number;
}
export interface ItemIdentity {
  providerId: ProviderId;
  itemId: string;
  /** Missing legacy identities retain their original simplified Chinese semantics. */
  contentLanguage?: ContentLanguage;
}
export interface ChapterIdentity extends ItemIdentity {
  chapterId: string;
}
export interface MangaItem extends ItemIdentity {
  title: string;
  sourceUrl: string;
  coverUrl?: string;
  authors?: readonly string[];
  summary?: string;
  publication?: "ongoing" | "completed" | "hiatus" | "unknown";
  latestChapterTitle?: string;
  latestChapterUrl?: string;
  /** Source-declared ISO timestamp with a time zone; never the fetch/cache time. */
  updatedAt?: string;
  /** Original numeric/source identifier when the canonical item identity is a route. */
  sourceId?: string;
}
/** Display grouping is explicit and must not replace the source identity. */
export interface DisplayGroup {
  groupId: string;
  title: string;
  members: readonly (ItemIdentity & { sourceId?: string })[];
  basis: "user_confirmed" | "verified_metadata";
}
export interface MangaChapter extends ChapterIdentity {
  title: string;
  sourceUrl: string;
  sourceOrder: number;
  sectionId: string;
  kind: "main" | "volume" | "extra" | "unknown";
  number?: string;
  expectedPages?: number;
  access: "public" | "login_required" | "paid" | "unknown";
}
export type PageRequest =
  | { kind: "page"; page: number; pageSize?: number }
  | { kind: "cursor"; cursor: string | null; pageSize?: number };
export interface Pagination {
  current: PageRequest;
  next: PageRequest | null;
  /** Unknown is distinct from the last page. */
  hasMore: boolean | "unknown";
  totalItems?: number;
}
export interface ChapterCatalog extends ItemIdentity {
  sections: readonly {
    sectionId: string;
    title: string;
    kind: MangaChapter["kind"];
    chapters: readonly MangaChapter[];
  }[];
  pagination: Pagination;
  completeness: "complete" | "partial" | "unknown";
}
export interface MangaImage extends ChapterIdentity {
  imageId: string;
  pageIndex: number; // zero based, source order; never inferred from URL sorting
  url: string;
  format?: "jpeg" | "png" | "gif" | "webp" | "avif";
  width?: number;
  height?: number;
  address: { kind: "stable" | "temporary" | "unknown"; expiresAt?: string };
}
export interface ChapterImages extends ChapterIdentity {
  images: readonly MangaImage[];
  expectedPages?: number;
  missingPageIndices: readonly number[];
  completeness: "complete" | "partial" | "unknown";
  resolvedAt: string;
}
export type SearchParameters = Readonly<
  Record<string, string | number | boolean | null | readonly string[]>
>;
export interface SearchRequest {
  keyword: string;
  /** Browser search correlation only; never sent to upstream source protocols. */
  searchId?: string;
  /** Sent only to our same-origin search gateway in a request header. */
  searchTicket?: string;
  /** Omitted only by legacy callers; normalized to zh before routing or caching. */
  contentLanguage?: ContentLanguage;
  pagination: PageRequest;
  parameters?: SearchParameters;
}
export interface SearchPage {
  providerId: ProviderId;
  contentLanguage?: ContentLanguage;
  items: readonly MangaItem[];
  pagination: Pagination;
  /** Recommendations/suggestions must not masquerade as exact matches. */
  match: "source_search" | "suggestion";
  warnings?: readonly MangaError[];
  strategy?: "source_keyword" | "catalog_index";
  relatedMatches?: boolean;
}
export interface SourceSearchResult {
  providerId: ProviderId;
  state: RequestState;
  data?: SearchPage;
  error?: MangaError;
  completedAt?: string;
  fromCache: boolean;
  /** UI controller's observed ordinal; retained when a requested next page fails. */
  displayedPage?: number;
}
export interface SearchSnapshot {
  sequence: number;
  state: RequestState;
  sources: Partial<Record<ProviderId, SourceSearchResult>>;
}
export interface AdapterContext {
  signal: AbortSignal;
}
export interface MangaAdapter {
  providerId: ProviderId;
  accessPath?: DataAccessPath;
  operationAccessPaths?: Partial<Record<Operation, DataAccessPath>>;
  search(request: SearchRequest, context: AdapterContext): Promise<SearchPage>;
  detail?(item: ItemIdentity, context: AdapterContext): Promise<MangaItem>;
  catalog?(
    item: ItemIdentity,
    page: PageRequest,
    context: AdapterContext,
  ): Promise<ChapterCatalog>;
  chapterImages?(
    chapter: ChapterIdentity,
    context: AdapterContext,
  ): Promise<ChapterImages>;
  imageBytes?(
    image: MangaImage,
    context: AdapterContext,
  ): Promise<{
    bytes: Uint8Array;
    contentType: string;
    format: NonNullable<MangaImage["format"]>;
  }>;
}
export type EvidenceContext =
  | "terminal"
  | "source_browser"
  | "cross_origin_browser"
  | "same_origin_browser"
  | "controlled_test";
export interface CapabilityEvidence {
  status: "unverified" | "available" | "unavailable";
  context: EvidenceContext;
  /** Omitted historical evidence describes source_direct only. */
  accessPath?: DataAccessPath;
  origin?: string;
  observedAt: string;
  validUntil: string;
  note: string;
  reference?: string;
  /** Required to grant ZIP capability, in addition to readable image bytes. */
  completeChapter?: boolean;
}
export interface SourceDiagnostic {
  providerId: ProviderId;
  operation: Operation;
  state: RequestState;
  lastAttemptAt?: string;
  lastResultAt?: string;
  error?: MangaError;
  retry: { allowed: boolean; after?: string };
}
export interface MangaSource {
  id: ProviderId;
  name: string;
  origin: string;
  contentLanguages: readonly ContentLanguage[];
  operations: readonly Operation[];
  searchMode: "keyword" | "catalog";
  searchAccessPath: DataAccessPath;
}

export const itemKey = (item: ItemIdentity): string =>
  JSON.stringify([item.providerId, item.itemId, ...(item.contentLanguage && item.contentLanguage !== "zh" ? [item.contentLanguage] : [])]);
export const chapterKey = (chapter: ChapterIdentity): string =>
  JSON.stringify([chapter.providerId, chapter.itemId, chapter.chapterId, ...(chapter.contentLanguage && chapter.contentLanguage !== "zh" ? [chapter.contentLanguage] : [])]);
