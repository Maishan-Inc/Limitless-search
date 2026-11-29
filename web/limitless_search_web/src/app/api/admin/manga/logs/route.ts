import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getMangaSearchLog, listMangaSearchLogs } from "@/lib/manga-search-logs";
import { isProviderId } from "@/lib/manga/routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!await getCurrentAdminUser()) return Response.json({ message: "Unauthorized" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  if (params.has("id")) {
    const id = Number(params.get("id"));
    if (!Number.isSafeInteger(id) || id < 1) return Response.json({ message: "Invalid log ID" }, { status: 400 });
    const log = await getMangaSearchLog(id);
    return log ? Response.json({ log }, { headers: { "Cache-Control": "no-store" } }) : Response.json({ message: "Log not found" }, { status: 404 });
  }
  const provider = params.get("provider"), state = params.get("state"), before = Number(params.get("before"));
  return Response.json(await listMangaSearchLogs({ keyword: params.get("q") ?? undefined, ...(provider && isProviderId(provider) ? { providerId: provider } : {}), ...(state && ["success", "empty", "partial", "failed"].includes(state) ? { state } : {}), ...(Number.isSafeInteger(before) && before > 0 ? { before } : {}) }), { headers: { "Cache-Control": "no-store" } });
}
