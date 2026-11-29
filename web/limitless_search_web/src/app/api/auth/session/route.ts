import { NextRequest, NextResponse } from "next/server";
import { getOAuthSettings, USER_SESSION_COOKIE } from "@/lib/oauth-settings";
import { siteUserFromSession } from "@/lib/member-service";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try {
    const settings = await getOAuthSettings();
    const user = await siteUserFromSession(request.cookies.get(USER_SESSION_COOKIE)?.value || "", settings);
    return NextResponse.json({ user, enabled: settings.enabled, providerName: settings.providerName }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ user: null, enabled: false, unavailable: true }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
