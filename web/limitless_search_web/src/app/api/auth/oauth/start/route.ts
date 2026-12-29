import { NextRequest, NextResponse } from "next/server";
import { beginOAuthLogin } from "@/lib/member-service";
import { getOAuthSettings, OAUTH_BROWSER_COOKIE } from "@/lib/oauth-settings";
import { memberLoginErrorResponse } from "@/lib/member-route-errors";
import { MemberAuthError } from "@/lib/member-types";
import { readSiteWrite } from "@/lib/site-request";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try {
    const settings = await getOAuthSettings();
    const result = await beginOAuthLogin(settings, request.cookies.get(OAUTH_BROWSER_COOKIE)?.value || "", request.nextUrl.searchParams.get("returnTo") || "/account", request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown", request.nextUrl.searchParams.get("lang") || "zh", undefined, undefined, request.signal);
    const response = NextResponse.redirect(result.authorizationUrl, 302);
    response.cookies.set(OAUTH_BROWSER_COOKIE, result.browserToken, { httpOnly: true, secure: new URL(settings.siteUrl).protocol === "https:", sameSite: "lax", path: "/api/auth/oauth", maxAge: 600 });
    response.headers.set("Cache-Control", "no-store"); response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch (error) {
    return memberLoginErrorResponse(error, 302);
  }
}

export async function POST(request: NextRequest) {
  const parsed = await readSiteWrite(request, 16_384);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  try {
    if (typeof body.captchaToken !== "string" || body.captchaToken.length > 8192) throw new MemberAuthError("captcha_failed");
    const settings = await getOAuthSettings();
    const result = await beginOAuthLogin(settings, request.cookies.get(OAUTH_BROWSER_COOKIE)?.value || "", request.nextUrl.searchParams.get("returnTo") || "/account", request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown", request.nextUrl.searchParams.get("lang") || "zh", body.captchaToken, typeof body.sessionId === "string" ? body.sessionId : undefined, request.signal);
    const response = NextResponse.json({ authorizationUrl: result.authorizationUrl });
    response.cookies.set(OAUTH_BROWSER_COOKIE, result.browserToken, { httpOnly: true, secure: new URL(settings.siteUrl).protocol === "https:", sameSite: "lax", path: "/api/auth/oauth", maxAge: 600 });
    response.headers.set("Cache-Control", "no-store"); response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch (error) {
    const code = error instanceof MemberAuthError ? error.code : "captcha_unavailable";
    return NextResponse.json({ error: code }, { status: code === "rate_limited" ? 429 : code === "captcha_unavailable" ? 503 : 400, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  }
}
