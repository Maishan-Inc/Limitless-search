import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { readSiteWrite } from "@/lib/site-request";
import { discoverOIDC } from "@/lib/oauth-oidc";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  if (!await getCurrentAdminUser()) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = await readSiteWrite(request, 4096);
  if (!parsed.ok) return parsed.response;
  try {
    const input = parsed.data;
    if (typeof input.issuer !== "string") throw new Error();
    const discovery = await discoverOIDC(input.issuer);
    return NextResponse.json({ ok: true, discovery }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "configuration" }, { status: 400 }); }
}
