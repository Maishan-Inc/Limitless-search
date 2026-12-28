import { createServer } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createBundledMangaHandler } from "./node-handler";
import { createMangaOutbound, parseMangaProxy } from "./node-outbound";

try {
  const port = Number(process.env.MANGA_ACCESS_PORT || 61912);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid manga node port");
  const proxy = parseMangaProxy(process.env.MANGA_PROXY, process.env.PROXY_HOST_GATEWAY);
  const handle = createBundledMangaHandler(process.env.MANGA_ACCESS_KEY ?? "", createMangaOutbound(proxy));
  const server = createServer({ maxHeaderSize: 8192, headersTimeout: 5000, requestTimeout: 15000, keepAliveTimeout: 5000 }, async (req, res) => {
    const cancel = new AbortController();
    res.once("close", () => { if (!res.writableFinished) cancel.abort(); });
    try {
      if (!req.url?.startsWith("/") || req.url.startsWith("//") || req.url.length > 256) {
        res.writeHead(400).end();
        return;
      }
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(",") : value);
      const init = { method: req.method, headers, signal: cancel.signal,
        ...(!["GET", "HEAD"].includes(req.method ?? "") && { body: Readable.toWeb(req) as ReadableStream<Uint8Array>, duplex: "half" }),
      };
      const result = await handle(new Request("http://127.0.0.1" + req.url, init));
      res.writeHead(result.status, Object.fromEntries(result.headers));
      if (result.body) await pipeline(Readable.fromWeb(result.body as Parameters<typeof Readable.fromWeb>[0]), res, { signal: cancel.signal });
      else res.end();
    } catch {
      if (res.headersSent) res.destroy();
      else res.writeHead(502, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end('{"error":"node_request_failed"}');
    }
  });
  server.maxConnections = 64;
  server.on("error", () => { console.error("Could not bind manga data node"); process.exitCode = 1; });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => {
    server.close();
    setTimeout(() => server.closeAllConnections(), 5000).unref();
  });
  server.listen(port, "127.0.0.1", () => console.log("Manga data node listening on loopback"));
} catch {
  console.error("Manga data node startup failed. Check the local port, key and proxy settings.");
  process.exitCode = 1;
}
