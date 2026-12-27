import { readBoundedJson } from "@/lib/manga/node-protocol";
import { captchaError, issueSearchTicket } from "@/lib/search-captcha";

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return captchaError();
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return new Response(null, { status: 415 });
  const body = await readBoundedJson(new Response(request.body), 16_384, request.signal).catch(() => null);
  if (!body || typeof body !== "object") return captchaError();
  const { type, keyword, token } = body as Record<string, unknown>;
  if ((type !== "cloud" && type !== "manga" && type !== "novel") || typeof keyword !== "string" || !keyword.trim()
    || keyword.length > 2048 || typeof token !== "string" || !token) return captchaError();
  try {
    const ticket = await issueSearchTicket(request, type, keyword, token);
    if (ticket === null) return captchaError();
    return Response.json({ ticket }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return captchaError(true); }
}
