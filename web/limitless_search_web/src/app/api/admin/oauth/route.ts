import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getOAuthSettings, oauthCallbackURL, saveOAuthSettings } from "@/lib/oauth-settings";
import { readBoundedJson } from "@/lib/manga/node-protocol";
import { mangaAdminSameOrigin } from "@/lib/manga/admin-origin";
import { isJsonObject } from "@/lib/oauth-oidc";
export const runtime = "nodejs";
export async function GET() {
  if (!await getCurrentAdminUser()) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const settings = await getOAuthSettings();
  return NextResponse.json({ settings: { ...settings, clientSecret: "" }, secretConfigured: !!settings.clientSecret, callbackUrl: oauthCallbackURL(settings) }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function PATCH(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!mangaAdminSameOrigin(request, process.env.MANGA_SITE_ORIGIN)) return NextResponse.json({ error: "origin" }, { status: 403 });
  try {
    const input = await readBoundedJson(new Response(request.body), 16 * 1024, request.signal);
    if (!isJsonObject(input)) return NextResponse.json({ error: "configuration" }, { status: 400 });
    const result = await saveOAuthSettings(input, admin.id);
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "configuration" }, { status: 400 }); }
}
