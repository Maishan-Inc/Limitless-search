/** Pin a configured public origin when a reverse proxy terminates HTTPS. Never trust forwarded headers alone. */
export function mangaAdminSameOrigin(request: Request, siteOrigin?: string): boolean {
  try {
    if (request.headers.get("Sec-Fetch-Site") === "cross-site") return false;
    if (siteOrigin) {
      const configured = new URL(siteOrigin);
      if (!["http:", "https:"].includes(configured.protocol) || configured.username || configured.password || configured.pathname !== "/" || configured.search || configured.hash) return false;
      return request.headers.get("Origin") === configured.origin;
    }
    const expected = new URL(request.url), host = request.headers.get("Host");
    if (host) {
      const incoming = new URL(`${expected.protocol}//${host}`);
      if (incoming.username || incoming.password || incoming.pathname !== "/" || incoming.search || incoming.hash || incoming.host !== host.toLowerCase()) return false;
      expected.host = incoming.host;
    }
    return request.headers.get("Origin") === expected.origin;
  } catch { return false; }
}
