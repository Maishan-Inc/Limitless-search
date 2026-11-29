import { NextRequest, NextResponse } from "next/server";
import { deleteSiteSession } from "@/lib/member-service";
import { USER_SESSION_COOKIE } from "@/lib/oauth-settings";
import { mangaAdminSameOrigin } from "@/lib/manga/admin-origin";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  if (!mangaAdminSameOrigin(request)) return NextResponse.json({ error: "origin" }, { status: 403 });
  await deleteSiteSession(request.cookies.get(USER_SESSION_COOKIE)?.value || "");
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(USER_SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: 0 });
  return response;
}
