/** Normalize a pinned public site origin and reject configuration that includes a path. */
export function configuredMangaSiteOrigin(value: string | undefined, allowHttp = false): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return;
    if (url.protocol === "http:" && !allowHttp && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return;
    return url.origin;
  } catch {
    return;
  }
}

/** Validate Origin against the configured public origin, falling back to request-host validation. */
export function mangaRequestMatchesConfiguredOrigin(request: Request, configured: string | undefined, allowHttp = false): boolean {
  const site = request.headers.get("Sec-Fetch-Site")?.trim().toLowerCase();
  if (site === "cross-site" || site === "same-site") return false;
  if (configured) {
    const expected = configuredMangaSiteOrigin(configured, allowHttp);
    return !!expected && request.headers.get("Origin") === expected;
  }
  try {
    const expected = new URL(request.url), host = request.headers.get("Host");
    if (host && host.toLowerCase() !== expected.host) {
      const incoming = new URL(expected.protocol + "//" + host);
      if (incoming.host !== host.toLowerCase() || incoming.username || incoming.password || incoming.pathname !== "/" || incoming.search || incoming.hash) return false;
      expected.host = incoming.host;
    }
    return request.headers.get("Origin") === expected.origin;
  } catch { return false; }
}
