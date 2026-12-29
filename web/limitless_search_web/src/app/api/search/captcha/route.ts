import { readSiteWrite } from "@/lib/site-request";
import { captchaError, issueSearchTicket } from "@/lib/search-captcha";

export async function POST(request: Request) {
  const body = await readSiteWrite(request, 16_384);
  if (!body.ok) return body.response;
  const { type, keyword, token } = body.data;
  if ((type !== "cloud" && type !== "manga" && type !== "novel") || typeof keyword !== "string" || !keyword.trim()
    || keyword.length > 2048 || typeof token !== "string" || !token) return captchaError();
  try {
    const ticket = await issueSearchTicket(request, type, keyword, token);
    if (ticket === null) return captchaError();
    return Response.json({ ticket }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return captchaError(true); }
}
