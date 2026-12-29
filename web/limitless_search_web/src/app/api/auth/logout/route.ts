import { NextRequest, NextResponse } from "next/server";
import { deleteSiteSession } from "@/lib/member-service";
import { USER_SESSION_COOKIE } from "@/lib/oauth-settings";
import { checkSiteOrigin } from "@/lib/site-request";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const denied = checkSiteOrigin(request);
  if (denied) return denied;
  await deleteSiteSession(request.cookies.get(USER_SESSION_COOKIE)?.value || "");
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(USER_SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: request.headers.get("Origin")?.startsWith("https://"), path: "/", maxAge: 0 });
  return response;
}
