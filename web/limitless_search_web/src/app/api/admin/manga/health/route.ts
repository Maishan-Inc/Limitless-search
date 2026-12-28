import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getMangaSourceHealth } from "@/lib/manga-search-logs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  if (!await getCurrentAdminUser()) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  try {
    return Response.json(await getMangaSourceHealth(), { headers });
  } catch {
    return Response.json({ error: "source_health_unavailable" }, { status: 503, headers });
  }
}
