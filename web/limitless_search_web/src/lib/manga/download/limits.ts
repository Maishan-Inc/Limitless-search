import { MANGA_IMAGE_LIMIT } from "../node-source-protocol";

export const MiB = 1024 * 1024;
/** ZIP32 only. These budgets include a reserved manifest, headers and central directory. */
export const DOWNLOAD_BOUNDS = {
  runningTasks: 2, queuedTasks: 8, imageConcurrency: 3, retries: 2,
  imageBytes: MANGA_IMAGE_LIMIT, volumeBytes: 128 * MiB, taskBytes: 1024 * MiB,
  volumeEntries: 1000, chapters: 2000, pages: 10000, chapterPages: 5000,
  manifestBytes: 2 * MiB, metadataBytes: 8 * MiB, reparses: 1,
} as const;
export interface DownloadOptions {
  runningTasks: number;
  imageConcurrency: number;
  retries: number;
  volumeBytes: number;
  taskBytes: number;
}
export const DEFAULT_DOWNLOAD_OPTIONS: DownloadOptions = {
  runningTasks: 1, imageConcurrency: 2, retries: 2, volumeBytes: 64 * MiB, taskBytes: 512 * MiB,
};
export function downloadOptions(value: DownloadOptions): DownloadOptions {
  const integer = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;
  if (!integer(value.runningTasks, 1, DOWNLOAD_BOUNDS.runningTasks) ||
      !integer(value.imageConcurrency, 1, DOWNLOAD_BOUNDS.imageConcurrency) ||
      !integer(value.retries, 0, DOWNLOAD_BOUNDS.retries) ||
      !integer(value.volumeBytes, 16 * MiB, DOWNLOAD_BOUNDS.volumeBytes) ||
      !integer(value.taskBytes, value.volumeBytes, DOWNLOAD_BOUNDS.taskBytes)) throw new Error("INVALID_OPTIONS");
  return { ...value };
}
export const zipEntryBudget = (path: string, bytes: number) => bytes + 512 + new TextEncoder().encode(path).length * 4;
export const volumeImageBudget = (bytes: number) => bytes - DOWNLOAD_BOUNDS.manifestBytes - 4096;
