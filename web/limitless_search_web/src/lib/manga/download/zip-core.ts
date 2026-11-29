import { Zip, ZipPassThrough } from "fflate";
import { assertZipPath } from "./names";
import { DOWNLOAD_BOUNDS } from "./limits";
import { DownloadError } from "./types";

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}

/** fflate's final STORE chunk is only the central directory and the ZIP32 footer.
 * Reorder these small records without retaining or copying the streamed image bytes.
 * Local-header offsets remain unchanged, including for pages recovered by retry.
 */
function orderedCentralDirectory(bytes: Uint8Array, entries: number): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = bytes.length - 22;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50 || view.getUint16(end + 10, true) !== entries ||
      view.getUint32(end + 12, true) !== end || view.getUint16(end + 20, true) !== 0) throw new DownloadError("ZIP_LIMIT");
  const records: { path: string; bytes: Uint8Array }[] = [];
  let offset = 0;
  while (offset < end) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50) throw new DownloadError("ZIP_LIMIT");
    const nameLength = view.getUint16(offset + 28, true);
    const length = 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    if (offset + length > end) throw new DownloadError("ZIP_LIMIT");
    const path = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    records.push({ path, bytes: bytes.subarray(offset, offset + length) }); offset += length;
  }
  if (records.length !== entries) throw new DownloadError("ZIP_LIMIT");
  records.sort((a, b) => a.path === "manifest.json" ? 1 : b.path === "manifest.json" ? -1 : a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const output = new Uint8Array(bytes.length); offset = 0;
  for (const record of records) { output.set(record.bytes, offset); offset += record.bytes.length; }
  output.set(bytes.subarray(end), end);
  return output;
}

/** Streaming STORE, UTF-8 names, CRC32 and data descriptors. No ZIP64 or image recompression. */
export class MangaZipWriter {
  private readonly zip: Zip;
  private readonly paths = new Set<string>();
  private outputBytes = 0;
  private inputBytes = 0;
  private ended = false;
  constructor(private readonly limits: { volumeBytes: number; entries: number }, output: (bytes: Uint8Array, final: boolean) => void) {
    if (!Number.isSafeInteger(limits.volumeBytes) || limits.volumeBytes <= 0 || limits.volumeBytes > DOWNLOAD_BOUNDS.volumeBytes ||
        !Number.isSafeInteger(limits.entries) || limits.entries < 1 || limits.entries > DOWNLOAD_BOUNDS.volumeEntries) throw new DownloadError("ZIP_LIMIT");
    this.zip = new Zip((error, bytes, final) => {
      if (error) throw new DownloadError("WORKER_FAILED");
      this.outputBytes += bytes.length;
      if (this.outputBytes > limits.volumeBytes || this.outputBytes >= 0xffffffff) throw new DownloadError("ZIP_LIMIT");
      output(final ? orderedCentralDirectory(bytes, this.paths.size) : bytes, final);
    });
  }
  add(path: string, bytes: Uint8Array): void {
    assertZipPath(path);
    if (this.ended || this.paths.has(path) || this.paths.size >= this.limits.entries || bytes.length > DOWNLOAD_BOUNDS.imageBytes ||
        this.inputBytes + bytes.length > this.limits.volumeBytes) throw new DownloadError("ZIP_LIMIT");
    this.paths.add(path); this.inputBytes += bytes.length;
    const file = new ZipPassThrough(path);
    file.mtime = new Date("2020-01-01T00:00:00Z");
    const name = new TextEncoder().encode(path);
    if (name.some(byte => byte >= 128)) {
      // Info-ZIP Unicode Path extra field also supports tools that misread the UTF-8 flag alone.
      const unicodePath = new Uint8Array(name.length + 5);
      unicodePath[0] = 1; new DataView(unicodePath.buffer).setUint32(1, crc32(name), true); unicodePath.set(name, 5);
      file.extra = { 0x7075: unicodePath };
    }
    this.zip.add(file);
    file.push(bytes, true);
  }
  finish(): void { if (this.ended) throw new DownloadError("ZIP_LIMIT"); this.ended = true; this.zip.end(); }
  dispose(): void { this.ended = true; this.zip.terminate(); this.paths.clear(); }
}
