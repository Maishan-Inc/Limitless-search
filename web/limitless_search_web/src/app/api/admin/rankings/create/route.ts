import { NextRequest, NextResponse } from "next/server";
import { rankingEditFailure } from "../response";
import { readSiteWrite } from "@/lib/site-request";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { createManualRankingDraft } from "@/lib/admin-rankings";

export async function POST(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const body = await readSiteWrite(request, 64 * 1024);
  if (!body.ok) return body.response;
  const payload = body.data;

  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const year = Number(payload.year);
  const month = Number(payload.month);

  if (!name) {
    return NextResponse.json({ message: "Version name is required" }, { status: 400 });
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return NextResponse.json({ message: "Year must be a valid integer" }, { status: 400 });
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return NextResponse.json({ message: "Month must be between 1 and 12" }, { status: 400 });
  }

  try {
    const versionId = await createManualRankingDraft({
      name,
      year,
      month,
      createdByEmail: currentUser.email,
    });

    return NextResponse.json({
      ok: true,
      versionId,
    });
  } catch (error) {
    return rankingEditFailure(error);
  }
}
