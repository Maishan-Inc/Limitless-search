import { chapterKey, type MangaChapter, type MangaItem } from "../types";
import { DownloadError } from "./types";

const encoder = new TextEncoder();
export function safeFileComponent(value: string, limit = 60): string {
  let cleaned = value.normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "_").replace(/^[ .]+|[ .]+$/g, "");
  cleaned = Array.from(cleaned).filter(c => !/[\ud800-\udfff]/u.test(c)).reduce((s, c) => encoder.encode(s + c).length <= limit ? s + c : s, "");
  if (!cleaned || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(cleaned)) cleaned = "_" + (cleaned || "untitled");
  return cleaned;
}
export function assertZipPath(path: string): void {
  if (!path || path.includes("\\") || /[:\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(path) || encoder.encode(path).length > 1024 ||
      path.split("/").some(s => !s || s === "." || s === ".." || s.endsWith(".") || s.endsWith(" ") || encoder.encode(s).length > 255)) throw new DownloadError("ZIP_LIMIT");
}
export async function identityDigest(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}
export async function downloadNames(item: MangaItem, chapters: readonly MangaChapter[], taskId: string) {
  const work = `${safeFileComponent(item.title, 32)}__${item.providerId}__${await identityDigest(JSON.stringify([item.providerId, item.itemId, item.sourceId ?? null]))}`;
  const width = Math.max(6, String(Math.max(...chapters.map(c => c.sourceOrder)) + 1).length);
  const folders = new Map<string, string>();
  for (const chapter of chapters) folders.set(chapterKey(chapter), `${work}/${String(chapter.sourceOrder + 1).padStart(width, "0")}__${safeFileComponent(chapter.title, 40)}__${(await identityDigest(chapterKey(chapter))).slice(0, 20)}`);
  return { folders, volume: (index: number) => `${safeFileComponent(item.title, 48)}__${item.providerId}__${taskId}__${String(index).padStart(4, "0")}.zip` };
}
export const imageFileName = (index: number, format: string) => `${String(index + 1).padStart(6, "0")}.${format === "jpeg" ? "jpg" : format}`;
