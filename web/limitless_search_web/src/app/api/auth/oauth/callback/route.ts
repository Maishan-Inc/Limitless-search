import { NextRequest, NextResponse } from "next/server";
import { completeOAuthLogin } from "@/lib/member-service";
import { getOAuthSettings, OAUTH_BROWSER_COOKIE, siteSessionCookieOptions, USER_SESSION_COOKIE } from "@/lib/oauth-settings";
import { MemberAuthError } from "@/lib/member-types";
import { memberLoginErrorResponse } from "@/lib/member-route-errors";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try {
    const settings = await getOAuthSettings(), params = request.nextUrl.searchParams;
    if (["state", "code", "error", "iss"].some(key => params.getAll(key).length > 1) || (params.has("iss") && params.get("iss") !== settings.issuer)) throw new MemberAuthError("invalid_state");
    const result = await completeOAuthLogin(settings, { state: params.get("state") || "", browser: request.cookies.get(OAUTH_BROWSER_COOKIE)?.value || "", code: params.get("code") || "", error: params.get("error") || undefined, previousSession: request.cookies.get(USER_SESSION_COOKIE)?.value });
    const response = NextResponse.redirect(new URL(result.returnTo, settings.siteUrl), 303);
    response.cookies.set(USER_SESSION_COOKIE, result.sessionToken, siteSessionCookieOptions(settings, result.expires));
    response.headers.set("Cache-Control", "no-store"); response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch (error) {
    return memberLoginErrorResponse(error, 303);
  }
}
