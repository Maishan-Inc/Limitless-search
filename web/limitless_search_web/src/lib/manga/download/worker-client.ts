import { DownloadError, type ZipPacker, type ZipSink } from "./types";
import { ZIP_WORKER_PROTOCOL, type ZipWorkerRequest, type ZipWorkerResponse } from "./worker-protocol";

export interface ZipWorkerLike {
  postMessage(message: ZipWorkerRequest, transfer?: Transferable[]): void;
  addEventListener(type: "message" | "error" | "messageerror", listener: EventListener): void;
  removeEventListener(type: "message" | "error" | "messageerror", listener: EventListener): void;
  terminate(): void;
}
export class WorkerZipPacker implements ZipPacker {
  private pending = new Map<number, { resolve: (value: string | undefined) => void; reject: (error: unknown) => void; timer: ReturnType<typeof setTimeout> }>();
  private request = 0;
  private disposed = false;
  private tail = Promise.resolve();
  private finalChunk = false;
  private readonly ready: Promise<string | undefined>;
  private readonly session = crypto.randomUUID();
  constructor(private readonly worker: ZipWorkerLike, private readonly sink: ZipSink, private readonly signal: AbortSignal, limits: { volumeBytes: number; entries: number }) {
    worker.addEventListener("message", this.message); worker.addEventListener("error", this.error); worker.addEventListener("messageerror", this.error);
    signal.addEventListener("abort", this.abort, { once: true });
    this.ready = this.send({ type: "open", limits });
    // Cancellation can precede the first add (an empty or failed chapter).
    void this.ready.catch(() => {});
  }
  private abort = () => this.fail(this.signal.reason ?? new DownloadError("SAVE_CANCELLED"));
  private error = () => this.fail(new DownloadError("WORKER_FAILED"));
  private message: EventListener = raw => {
    const message = (raw as MessageEvent<ZipWorkerResponse>).data;
    if (this.disposed || !message || message.protocol !== ZIP_WORKER_PROTOCOL || message.session !== this.session) return;
    if (message.type === "error") { this.fail(new DownloadError(message.code === "ZIP_LIMIT" ? "ZIP_LIMIT" : "WORKER_FAILED")); return; }
    if (message.type === "chunk") {
      if (!(message.bytes instanceof ArrayBuffer) || this.finalChunk) { this.error(); return; }
      this.finalChunk = message.final;
      this.tail = this.tail.then(async () => { if (!this.disposed) { this.signal.throwIfAborted(); await this.sink.write(new Uint8Array(message.bytes)); } });
      void this.tail.catch(error => this.fail(error));
    } else if (message.type === "ack") {
      const pending = this.pending.get(message.request);
      if (!pending) { this.error(); return; }
      // Backpressure: do not acknowledge an image until all of its output has reached the sink.
      void this.tail.then(() => { if (!this.disposed) { this.pending.delete(message.request); clearTimeout(pending.timer); pending.resolve(message.sha256); } }, error => this.fail(error));
    }
  };
  private send(payload: { type: "open"; limits: { volumeBytes: number; entries: number } } | { type: "add"; path: string; bytes: ArrayBuffer } | { type: "finish"; manifest: string }): Promise<string | undefined> {
    return new Promise((resolve, reject) => {
      if (this.disposed || this.signal.aborted) { reject(this.signal.reason ?? new DownloadError("WORKER_FAILED")); return; }
      const request = ++this.request;
      const timer = setTimeout(() => this.fail(new DownloadError("WORKER_FAILED")), 30_000);
      this.pending.set(request, { resolve, reject, timer });
      try { this.worker.postMessage({ ...payload, protocol: ZIP_WORKER_PROTOCOL, session: this.session, request } as ZipWorkerRequest, payload.type === "add" ? [payload.bytes] : []); }
      catch { this.error(); }
    });
  }
  async add(path: string, bytes: Uint8Array, signal: AbortSignal): Promise<{ sha256: string }> {
    signal.throwIfAborted(); await this.ready;
    const owned = bytes.buffer instanceof ArrayBuffer && !bytes.byteOffset && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : new Uint8Array(bytes).buffer;
    const sha256 = await this.send({ type: "add", path, bytes: owned });
    if (!sha256 || !/^[a-f0-9]{64}$/.test(sha256)) { this.error(); throw new DownloadError("WORKER_FAILED"); }
    return { sha256 };
  }
  async finish(manifest: string, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted(); await this.ready; await this.send({ type: "finish", manifest });
    if (!this.finalChunk) throw new DownloadError("WORKER_FAILED");
    this.dispose();
  }
  private fail(error: unknown): void {
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear(); this.dispose();
  }
  dispose(): void {
    if (this.disposed) return; this.disposed = true;
    this.signal.removeEventListener("abort", this.abort);
    this.worker.removeEventListener("message", this.message); this.worker.removeEventListener("error", this.error); this.worker.removeEventListener("messageerror", this.error);
    this.worker.terminate();
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new DownloadError("WORKER_FAILED")); }
    this.pending.clear();
  }
}
