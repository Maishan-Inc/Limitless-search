import { RankingEditError } from "@/lib/admin-rankings";

export function rankingEditFailure(error: unknown) {
  if (error instanceof RankingEditError) {
    return Response.json({ message: error.message }, { status: error.status });
  }
  return Response.json({ message: "Ranking update failed" }, { status: 500 });
}
