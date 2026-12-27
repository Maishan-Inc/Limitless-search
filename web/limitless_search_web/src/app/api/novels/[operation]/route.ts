import { checkSearchCaptcha } from "@/lib/search-captcha";
import { recordNovelRequest } from "@/lib/novel-request-logs";
import { getBook, getChapter, getFont, searchBooks, SourceError } from "@/lib/novels/source";
import { getNovelServerConfig } from "@/lib/novels/settings-server";
import { publicNovelConfig } from "@/lib/novels/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const jsonHeaders = { "Cache-Control": "no-store" };

export async function GET(request: Request, context: { params: Promise<{ operation: string }> }) {
  const started = performance.now();
  const { operation } = await context.params;
  const query = new URL(request.url).searchParams;
  const queryText = query.get("q") ?? "";
  const bookId = query.get("book") ?? (operation === "book" ? query.get("id") ?? "" : "");
  const chapterId = operation === "chapter" || operation === "font" ? query.get("id") ?? "" : "";
  let statusCode = 200, resultCount = 0, errorCode = "";
  let response: Response;
  try {
    if (!["config", "search", "book", "chapter", "font"].includes(operation)) throw new SourceError(404);
    const config = await getNovelServerConfig();
    if (operation === "config") {
      response = Response.json(publicNovelConfig(config), { headers: jsonHeaders });
    } else if (!config.enabled) {
      statusCode = 403; errorCode = "novel_channel_disabled";
      response = Response.json({ error: errorCode }, { status: statusCode, headers: jsonHeaders });
    } else {
      const { signal } = request;
      switch (operation) {
        case "search": {
          const denied = await checkSearchCaptcha(request, "novel", queryText, "search");
          if (denied) { errorCode = "captcha_required"; response = denied; break; }
          const books = await searchBooks(queryText.trim(), signal);
          resultCount = books.length;
          response = Response.json(books, { headers: jsonHeaders });
          break;
        }
        case "book": {
          const book = await getBook(query.get("id") ?? "", signal);
          resultCount = book.chapters.length;
          response = Response.json({ ...book, fullTextConfigured: config.fullText !== null }, { headers: jsonHeaders });
          break;
        }
        case "chapter": {
          const chapter = await getChapter(bookId, chapterId, signal, config.fullText);
          resultCount = 1;
          response = Response.json(chapter, { headers: jsonHeaders });
          break;
        }
        case "font": {
          const font = await getFont(chapterId, signal);
          resultCount = 1;
          response = new Response(font, { headers: { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
          break;
        }
        default: throw new SourceError(404);
      }
    }
  } catch (error) {
    statusCode = error instanceof SourceError ? error.status : 502;
    errorCode = error instanceof SourceError ? `source_${error.status}` : "internal_error";
    response = Response.json({ error: "novel_unavailable" }, { status: statusCode, headers: { "Cache-Control": "no-store" } });
  }
  statusCode = response.status;
  await recordNovelRequest({ operation, query: queryText, bookId, chapterId, statusCode, resultCount, elapsedMs: performance.now() - started, errorCode }).catch(() => {});
  return response;
}
