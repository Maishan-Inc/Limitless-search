import { getCurrentAdminUser } from "@/lib/admin-auth";
import { listNovelRequestLogs } from "@/lib/novel-request-logs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!await getCurrentAdminUser()) return Response.json({ message: "Unauthorized" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const before = Number(params.get("before"));
  return Response.json(await listNovelRequestLogs({
    query: params.get("q") ?? undefined,
    operation: params.get("operation") ?? undefined,
    failedOnly: params.get("failed") === "1",
    before: Number.isSafeInteger(before) && before > 0 ? before : undefined,
  }), { headers: { "Cache-Control": "no-store" } });
}
