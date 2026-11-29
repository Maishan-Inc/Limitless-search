import { DOWNLOAD_BOUNDS } from "./limits";
import { MangaZipWriter } from "./zip-core";
import { DownloadError } from "./types";
import { ZIP_WORKER_PROTOCOL, type ZipWorkerRequest, type ZipWorkerResponse } from "./worker-protocol";

const scope = globalThis as unknown as {
  postMessage(message: ZipWorkerResponse, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ZipWorkerRequest>) => void) | null;
};
let writer: MangaZipWriter | undefined, session = "", stopped = false;
let chain = Promise.resolve();
const send = (message: Omit<ZipWorkerResponse, "protocol" | "session">) => scope.postMessage({ ...message, protocol: ZIP_WORKER_PROTOCOL, session } as ZipWorkerResponse);
scope.onmessage = event => {
  const message = event.data;
  if (!message || message.protocol !== ZIP_WORKER_PROTOCOL || typeof message.session !== "string" || !Number.isSafeInteger(message.request)) return;
  if (message.type === "cancel") { stopped = true; writer?.dispose(); writer = undefined; return; }
  chain = chain.then(async () => {
    if (stopped) return;
    try {
      if (message.type === "open") {
        if (writer || session) throw new DownloadError("WORKER_FAILED");
        session = message.session;
        writer = new MangaZipWriter(message.limits, (bytes, final) => {
          const owned = new Uint8Array(bytes);
          scope.postMessage({ protocol: ZIP_WORKER_PROTOCOL, session, type: "chunk", bytes: owned.buffer, final }, [owned.buffer]);
        });
      } else {
        if (!writer || message.session !== session) throw new DownloadError("WORKER_FAILED");
        if (message.type === "add") {
          if (!(message.bytes instanceof ArrayBuffer)) throw new DownloadError("WORKER_FAILED");
          const bytes = new Uint8Array(message.bytes);
          const digest = await crypto.subtle.digest("SHA-256", bytes);
          if (stopped) return;
          writer.add(message.path, bytes);
          send({ type: "ack", request: message.request, sha256: Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("") } as Omit<ZipWorkerResponse, "protocol" | "session">);
          return;
        }
        if (message.type === "finish") {
          const manifest = new TextEncoder().encode(message.manifest);
          if (manifest.length > DOWNLOAD_BOUNDS.manifestBytes) throw new DownloadError("ZIP_LIMIT");
          writer.add("manifest.json", manifest); writer.finish(); writer = undefined;
        }
      }
      send({ type: "ack", request: message.request } as Omit<ZipWorkerResponse, "protocol" | "session">);
    } catch (error) {
      stopped = true; writer?.dispose(); writer = undefined;
      send({ type: "error", request: message.request, code: error instanceof DownloadError && error.code === "ZIP_LIMIT" ? "ZIP_LIMIT" : "WORKER_FAILED" } as Omit<ZipWorkerResponse, "protocol" | "session">);
    }
  });
};
