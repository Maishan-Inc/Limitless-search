import { mangaAdminSameOrigin } from "./manga/admin-origin";
import { readBoundedJson } from "./manga/node-protocol";

const reject = (status: number, error: string, message: string) =>
  Response.json({ error, message }, { status, headers: { "Cache-Control": "private, no-store" } });

/** Match the browser's public origin even when TLS terminates in front of Next. */
export function checkSiteOrigin(request: Request, siteOrigin = process.env.MANGA_SITE_ORIGIN) {
  return mangaAdminSameOrigin(request, siteOrigin) ? null : reject(403, "origin", "origin_rejected");
}

type SiteWrite = { ok: true; data: Record<string, unknown> } | { ok: false; response: Response };

/** For the site's JSON forms. Authentication and business validation stay in each route. */
export async function readSiteWrite(request: Request, limit: number, siteOrigin = process.env.MANGA_SITE_ORIGIN): Promise<SiteWrite> {
  const denied = checkSiteOrigin(request, siteOrigin);
  if (denied) return { ok: false, response: denied };
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return { ok: false, response: reject(415, "json_required", "Expected JSON") };
  }
  const data = await readBoundedJson(new Response(request.body), limit, request.signal).catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, response: reject(400, "invalid_request", "Invalid JSON payload") };
  }
  return { ok: true, data: data as Record<string, unknown> };
}
