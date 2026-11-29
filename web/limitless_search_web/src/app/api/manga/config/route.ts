import { getPublicMangaSourceConfig } from "@/lib/manga-settings-server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  const config = await getPublicMangaSourceConfig();
  return Response.json(config, { status: config.policyState === "unavailable" || config.policyState === "invalid" ? 503 : 200, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
