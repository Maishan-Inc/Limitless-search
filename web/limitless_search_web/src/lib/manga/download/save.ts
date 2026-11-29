import { DownloadError, type ZipSink } from "./types";

export interface DownloadWritable {
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}
export interface DownloadFile { createWritable(): Promise<DownloadWritable>; }
export interface DownloadDirectory {
  getFileHandle(name: string, options?: { create: boolean }): Promise<DownloadFile>;
  removeEntry(name: string): Promise<void>;
}
export function supportsStreamingSave(): boolean {
  return typeof window !== "undefined" && window.isSecureContext && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";
}
export async function pickDownloadDirectory(): Promise<DownloadDirectory> {
  if (!supportsStreamingSave()) throw new DownloadError("SAVE_UNSUPPORTED");
  try { return await (window as unknown as { showDirectoryPicker(options: { mode: string }): Promise<DownloadDirectory> }).showDirectoryPicker({ mode: "readwrite" }); }
  catch (error) { throw saveError(error); }
}
export function saveError(error: unknown): DownloadError {
  if (error instanceof DownloadError) return error;
  return new DownloadError(error instanceof Error && error.name === "AbortError" ? "SAVE_CANCELLED" : error instanceof Error && error.name === "QuotaExceededError" ? "SAVE_QUOTA" : "SAVE_FAILED");
}
export class BlobZipSink implements ZipSink {
  private parts: Uint8Array<ArrayBuffer>[] = [];
  private size = 0;
  private ended = false;
  constructor(private readonly limit: number) {}
  async write(bytes: Uint8Array): Promise<void> {
    if (this.ended || this.size + bytes.length > this.limit) throw new DownloadError("ZIP_LIMIT");
    this.size += bytes.length;
    this.parts.push(bytes.buffer instanceof ArrayBuffer ? bytes as Uint8Array<ArrayBuffer> : new Uint8Array(bytes));
  }
  async close() {
    if (this.ended) throw new DownloadError("SAVE_FAILED");
    this.ended = true;
    try { return { bytes: this.size, blob: new Blob(this.parts, { type: "application/zip" }), saved: false }; }
    finally { this.parts = []; }
  }
  async abort() { this.ended = true; this.parts = []; this.size = 0; }
}
/** Only a newly created task file can be removed on failure; existing files are never overwritten. */
export async function directoryZipSink(directory: DownloadDirectory, name: string, limit: number): Promise<ZipSink> {
  try {
    try { await directory.getFileHandle(name); throw new DownloadError("SAVE_FAILED"); }
    catch (error) { if (!(error instanceof Error) || error.name !== "NotFoundError") throw error; }
    const file = await directory.getFileHandle(name, { create: true });
    let writable: DownloadWritable;
    try { writable = await file.createWritable(); }
    catch (error) { await directory.removeEntry(name).catch(() => {}); throw error; }
    let size = 0, ended = false, saved = false;
    return {
      async write(bytes) {
        if (ended || size + bytes.length > limit) throw new DownloadError("ZIP_LIMIT");
        try { await writable.write(bytes); size += bytes.length; } catch (error) { throw saveError(error); }
      },
      async close() {
        if (ended) throw new DownloadError("SAVE_FAILED");
        try { await writable.close(); ended = true; saved = true; return { bytes: size, saved: true }; }
        catch (error) { throw saveError(error); }
      },
      async abort() {
        if (saved) return;
        ended = true; await writable.abort().catch(() => {}); await directory.removeEntry(name).catch(() => {});
      },
    };
  } catch (error) { throw saveError(error); }
}
export async function browserSaveBlob(blob: Blob, name: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  try {
    link.href = url; link.download = name; link.hidden = true; document.body.append(link); link.click();
    // The click only initiates a browser download. No disk success is inferred from it.
    await new Promise<void>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      timer = setTimeout(resolve, 1000);
      if (signal.aborted) abort();
    });
  } finally { if (timer) clearTimeout(timer); if (abort) signal.removeEventListener("abort", abort); link.remove(); URL.revokeObjectURL(url); }
}
