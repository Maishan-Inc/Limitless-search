import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { deleteSiteUser, listSiteUsers, updateSiteUser } from "@/lib/member-service";
import { readBoundedJson } from "@/lib/manga/node-protocol";
import { mangaAdminSameOrigin } from "@/lib/manga/admin-origin";
import { isJsonObject } from "@/lib/oauth-oidc";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  if (!await getCurrentAdminUser()) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = request.nextUrl.searchParams;
  return NextResponse.json(await listSiteUsers(q.get("keyword") || "", q.get("status") || "", Number(q.get("page") || "1")), { headers: { "Cache-Control": "private, no-store" } });
}
async function mutateUser(request: NextRequest, remove: boolean) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!mangaAdminSameOrigin(request, process.env.MANGA_SITE_ORIGIN)) return NextResponse.json({ error: "origin" }, { status: 403 });
  try {
    const body = await readBoundedJson(new Response(request.body), 8192, request.signal);
    if (!isJsonObject(body) || typeof body.id !== "number") throw new Error("invalid_user");
    if (remove) await deleteSiteUser(body.id, admin.id);
    else return NextResponse.json({ ok: true, user: await updateSiteUser(body.id, body.values, admin.id) }, { headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const missing = error instanceof Error && error.message === "user_not_found";
    return NextResponse.json({ error: missing ? "user_not_found" : "invalid_user" }, { status: missing ? 404 : 400 });
  }
}
export function PATCH(request: NextRequest) { return mutateUser(request, false); }
export function DELETE(request: NextRequest) { return mutateUser(request, true); }
