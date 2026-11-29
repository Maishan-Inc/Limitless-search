import { getBook, getChapter, getFont, searchBooks, SourceError } from "@/lib/novels/source";
import { getNovelServerConfig } from "@/lib/novels/settings-server";
import { publicNovelConfig } from "@/lib/novels/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const jsonHeaders = { "Cache-Control": "no-store" };

export async function GET(request: Request, context: { params: Promise<{ operation: string }> }) {
  const { operation } = await context.params;
  const query = new URL(request.url).searchParams;
  const id = query.get("id") ?? "";
  try {
    if (!["config", "search", "book", "chapter", "font"].includes(operation)) throw new SourceError(404);
    const config = await getNovelServerConfig();
    if (operation === "config") return Response.json(publicNovelConfig(config), { headers: jsonHeaders });
    if (!config.enabled) return Response.json({ error: "novel_channel_disabled" }, { status: 403, headers: jsonHeaders });
    const { signal } = request;
    switch (operation) {
      case "search":
        return Response.json(await searchBooks((query.get("q") ?? "").trim(), signal), { headers: jsonHeaders });
      case "book":
        return Response.json({ ...await getBook(id, signal), fullTextConfigured: config.fullText !== null }, { headers: jsonHeaders });
      case "chapter":
        return Response.json(await getChapter(query.get("book") ?? "", id, signal, config.fullText), { headers: jsonHeaders });
      case "font":
        return new Response(await getFont(id, signal), { headers: { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
      default: throw new SourceError(404);
    }
  } catch (error) {
    return Response.json({ error: "novel_unavailable" }, { status: error instanceof SourceError ? error.status : 502, headers: { "Cache-Control": "no-store" } });
  }
}
