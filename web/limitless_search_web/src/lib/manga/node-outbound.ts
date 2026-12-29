import { lookup } from "node:dns/promises";
import { Agent, request } from "node:https";
import { BlockList, isIP } from "node:net";
import { Readable } from "node:stream";
import { HttpsProxyAgent } from "https-proxy-agent";

const reserved = new BlockList();
for (const [address, prefix] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) reserved.addSubnet(address, prefix);
for (const [address, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) reserved.addSubnet(address, prefix, "ipv6");
const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");
export const isPublicMangaAddress = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) return !reserved.check(address);
  return family === 6 && globalIPv6.check(address, "ipv6") && !reserved.check(address, "ipv6");
};

export function parseMangaProxy(raw?: string, gateway?: string): URL | undefined {
  if (!raw?.trim()) return;
  const value = raw.trim();
  const url = new URL(value.includes("://") ? value : "http://" + value);
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.pathname !== "/" || url.search || url.hash) throw new Error("Expected an HTTP(S) proxy URL");
  if (gateway && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) url.hostname = gateway;
  return url;
}

/** Direct sockets are pinned to public DNS answers. A configured HTTP proxy is a trusted egress service. */
export function createMangaOutbound(proxy?: URL): typeof fetch {
  const options = { keepAlive: true, maxSockets: 8, maxTotalSockets: 32, maxFreeSockets: 4 };
  const agent = proxy ? new HttpsProxyAgent(proxy, options) : new Agent(options);
  return (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    if (url.protocol !== "https:" || url.username || url.password || url.hash || url.port || !/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/i.test(url.hostname) || /\.(?:local|internal|localhost|test|invalid)$/i.test(url.hostname)) throw new Error("Invalid manga source target");
    const signal = init.signal ?? AbortSignal.timeout(12_000);
    signal.throwIfAborted();
    const headers = new Headers(init.headers);
    // node:https has no Fetch credentials mode. Keep site and gateway credentials off source requests.
    for (const name of ["cookie", "authorization", "proxy-authorization", "x-search-ticket", "x-captcha-token"]) headers.delete(name);
    headers.set("Accept-Encoding", "identity");
    if (init.body !== undefined && init.body !== null) {
      if (typeof init.body !== "string") throw new Error("Invalid manga request body");
      headers.set("Content-Length", String(Buffer.byteLength(init.body)));
    }
    return new Promise<Response>((resolve, reject) => {
      const req = request(url, {
        agent, signal, method: init.method, headers: Object.fromEntries(headers),
        ...(!proxy && { lookup(host, lookupOptions, callback) {
          void lookup(host, { all: true, order: "verbatim" }).then(addresses => {
            if (!addresses.length || addresses.some(({ address }) => !isPublicMangaAddress(address))) {
              callback(new Error("Manga source DNS did not return public addresses"), "", 0);
            } else if (lookupOptions.all) {
              callback(null, addresses);
            } else {
              callback(null, addresses[0].address, addresses[0].family);
            }
          }, error => callback(error, "", 0));
        } }),
      }, incoming => {
        if (incoming.headers["content-encoding"] && incoming.headers["content-encoding"] !== "identity") {
          incoming.destroy();
          reject(new Error("Unexpected manga response encoding"));
          return;
        }
        const status = incoming.statusCode ?? 502;
        const responseHeaders = new Headers();
        for (let i = 0; i < incoming.rawHeaders.length; i += 2) responseHeaders.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
        const empty = init.method === "HEAD" || [204, 205, 304].includes(status);
        if (empty) incoming.resume();
        resolve(new Response(empty ? null : Readable.toWeb(incoming) as ReadableStream<Uint8Array>, { status, headers: responseHeaders }));
      });
      req.once("error", reject);
      req.end(init.body ?? undefined);
    });
  }) as typeof fetch;
}
