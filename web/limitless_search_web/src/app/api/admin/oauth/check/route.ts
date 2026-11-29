import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { readBoundedJson } from "@/lib/manga/node-protocol";
import { mangaAdminSameOrigin } from "@/lib/manga/admin-origin";
import { discoverOIDC, isJsonObject } from "@/lib/oauth-oidc";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  if (!await getCurrentAdminUser()) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!mangaAdminSameOrigin(request, process.env.MANGA_SITE_ORIGIN)) return NextResponse.json({ error: "origin" }, { status: 403 });
  try {
    const input = await readBoundedJson(new Response(request.body), 4096, request.signal);
    if (!isJsonObject(input) || typeof input.issuer !== "string") throw new Error();
    const discovery = await discoverOIDC(input.issuer);
    return NextResponse.json({ ok: true, discovery }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "configuration" }, { status: 400 }); }
}
