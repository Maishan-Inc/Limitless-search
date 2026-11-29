import { MangaRequestError } from "./errors";
import type { BrowserTransport } from "./transport";
import type { ChapterImages, MangaImage } from "./types";

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

export function validateImageBytes(image: MangaImage, result: { bytes: Uint8Array; contentType: string; format?: MangaImage["format"] }, strictMime = false) {
  const format = imageFormat(result.bytes), mime = result.contentType.split(";", 1)[0].trim().toLowerCase();
  const expected = format === "jpeg" ? "image/jpeg" : `image/${format}`;
  if (!format || !(strictMime ? [expected] : [expected, "application/octet-stream", ""]).includes(mime) ||
      (image.format && image.format !== format) || (result.format && result.format !== format)) throw new MangaRequestError(image.providerId, "imageBytes", "INVALID_IMAGE");
  return format;
}

export function imageFormat(bytes: Uint8Array): MangaImage["format"] | undefined {
  if (bytes.length < 12) return;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return "png";
  if (["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6))) return "gif";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "webp";
  if (ascii(bytes, 4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(bytes, 8, 12))) return "avif";
}

/** Signature/MIME validation is not full decode/completeness proof; never grants ZIP by itself. */
export async function readImageBytes(image: MangaImage, transport: BrowserTransport, signal: AbortSignal, now = Date.now()) {
  if (image.address.expiresAt && Date.parse(image.address.expiresAt) <= now) throw new MangaRequestError(image.providerId, "imageBytes", "EXPIRED_IMAGE");
  const result = await transport.bytes(image.providerId, image.url, signal);
  const format = validateImageBytes(image, result);
  return { ...result, format };
}

export function chapterPageIssues(chapter: ChapterImages): { missing: number[]; duplicates: number[]; complete: boolean } {
  const seen = new Set<number>();
  const duplicates: number[] = [];
  let invalid = false;
  for (const image of chapter.images) {
    if (image.providerId !== chapter.providerId || image.itemId !== chapter.itemId || image.chapterId !== chapter.chapterId || !Number.isSafeInteger(image.pageIndex) || image.pageIndex < 0) invalid = true;
    if (seen.has(image.pageIndex)) duplicates.push(image.pageIndex);
    seen.add(image.pageIndex);
  }
  const count = chapter.expectedPages;
  const validCount = count !== undefined && Number.isSafeInteger(count) && count > 0;
  const missing = validCount ? Array.from({ length: count }, (_, i) => i).filter(i => !seen.has(i)) : [];
  return { missing, duplicates, complete: chapter.completeness === "complete" && validCount && !invalid && !duplicates.length && !missing.length && !chapter.missingPageIndices.length && chapter.images.length === count };
}
