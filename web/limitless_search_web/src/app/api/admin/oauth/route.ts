import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getOAuthSettings, oauthCallbackURL, saveOAuthSettings } from "@/lib/oauth-settings";
import { readSiteWrite } from "@/lib/site-request";
export const runtime = "nodejs";
export async function GET() {
  if (!await getCurrentAdminUser()) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const settings = await getOAuthSettings();
  return NextResponse.json({ settings: { ...settings, clientSecret: "" }, secretConfigured: !!settings.clientSecret, callbackUrl: oauthCallbackURL(settings) }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function PATCH(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = await readSiteWrite(request, 16 * 1024);
  if (!parsed.ok) return parsed.response;
  try {
    const input = parsed.data;
    const result = await saveOAuthSettings(input, admin.id);
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "configuration" }, { status: 400 }); }
}
