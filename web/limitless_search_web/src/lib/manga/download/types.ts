import type { ChapterCatalog, MangaChapter, MangaError, MangaImage, MangaItem, Operation } from "../types";
import type { DownloadOptions } from "./limits";

export type DownloadState = "waiting" | "resolving" | "downloading" | "packaging" | "complete" | "incomplete" | "failed" | "cancelled";
export type DownloadIssueCode = "NO_SELECTION" | "CATALOG_INCOMPLETE" | "IDENTITY_MISMATCH" | "EMPTY_CHAPTER" |
  "PAGE_ORDER" | "DUPLICATE_IMAGE" | "MISSING_PAGE" | "UNKNOWN_PAGE_COUNT" | "ACCESS_RESTRICTED" |
  "IMAGE_LIMIT" | "TASK_LIMIT" | "PAGE_LIMIT" | "METADATA_LIMIT" | "WORKER_FAILED" | "ZIP_LIMIT" |
  "QUEUE_FULL" | "INVALID_OPTIONS" | "SAVE_FAILED" | "SAVE_QUOTA" | "SAVE_CANCELLED" | "SAVE_UNSUPPORTED";
export class DownloadError extends Error {
  constructor(readonly code: DownloadIssueCode) { super(code); this.name = "DownloadError"; }
}
export interface DownloadFailure {
  code?: DownloadIssueCode;
  error?: MangaError;
  chapterId?: string;
  imageId?: string;
  pageIndex?: number;
  attempts: number;
  retryable: boolean;
  retryAt?: number;
}
export interface DownloadPageResult {
  providerId: MangaImage["providerId"];
  itemId: string;
  chapterId: string;
  imageId: string;
  pageIndex: number;
  path: string;
  bytes: number;
  format: NonNullable<MangaImage["format"]>;
  sha256: string;
  attempts: number;
}
export interface DownloadChapterResult {
  chapter: MangaChapter;
  state: "pending" | "complete" | "incomplete" | "failed";
  expectedPages?: number;
  successfulPages: number;
}
export type SaveState = "generated" | "saving" | "initiated" | "saved" | "save_cancelled" | "save_failed" | "discarded";
export interface DownloadVolume {
  id: string;
  index: number;
  name: string;
  bytes: number;
  result: "part" | "complete" | "incomplete" | "failed";
  saveState: SaveState;
  saveError?: DownloadIssueCode;
}
export interface DownloadTaskSnapshot {
  id: string;
  item: MangaItem;
  options: DownloadOptions;
  state: DownloadState;
  activity?: "retry_review" | "retry_wait" | "waiting_save";
  chapters: readonly DownloadChapterResult[];
  resolvedChapters: number;
  successfulPages: number;
  discoveredPages: number;
  receivedBytes: number;
  failures: readonly DownloadFailure[];
  volumes: readonly DownloadVolume[];
  canRetry: boolean;
  createdAt: string;
  finishedAt?: string;
  streaming: boolean;
  discardedVolumes: boolean;
  error?: DownloadFailure;
}
export interface DownloadPlan {
  item: MangaItem;
  catalog: ChapterCatalog;
  chapters: readonly MangaChapter[];
  options: DownloadOptions;
}
/** A sink is owned by exactly one volume. No file handle or node credential enters a Worker. */
export interface ZipSink {
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<{ bytes: number; blob?: Blob; saved: boolean }>;
  abort(): Promise<void>;
}
export interface ZipPacker {
  add(path: string, bytes: Uint8Array, signal: AbortSignal): Promise<{ sha256: string }>;
  finish(manifest: string, signal: AbortSignal): Promise<void>;
  dispose(): void;
}
export interface DownloadDependencies {
  sourcePermission?(providerId: MangaItem["providerId"]): import("../errors").MangaRequestError | undefined;
  operation<T>(providerId: MangaItem["providerId"], operation: Operation, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T>;
  adapter(providerId: MangaItem["providerId"]): import("../types").MangaAdapter | undefined;
  packer(sink: ZipSink, signal: AbortSignal, limits: { volumeBytes: number; entries: number }): ZipPacker;
  sink(name: string, volumeBytes: number, directory?: import("./save").DownloadDirectory): Promise<ZipSink>;
  saveBlob(blob: Blob, name: string, signal: AbortSignal): Promise<void>;
  diagnostics?: import("../capabilities").MangaDiagnostics;
  origin: string;
  now?: () => number;
}
