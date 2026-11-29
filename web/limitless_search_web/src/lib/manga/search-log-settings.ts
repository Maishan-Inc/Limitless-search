export const MANGA_LOG_RETENTION_KEY = "manga.logs.retentionDays";
export const DEFAULT_MANGA_LOG_RETENTION_DAYS = 7;
export function validMangaLogRetention(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 365;
}
