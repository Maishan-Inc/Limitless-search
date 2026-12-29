import { NextRequest, NextResponse } from "next/server";
import { rankingEditFailure } from "../response";
import { readSiteWrite } from "@/lib/site-request";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { cloneRankingVersionToDraft } from "@/lib/admin-rankings";

export async function POST(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const body = await readSiteWrite(request, 64 * 1024);
  if (!body.ok) return body.response;
  const payload = body.data;

  const versionId = Number(payload.versionId);
  if (!Number.isSafeInteger(versionId) || versionId <= 0) {
    return NextResponse.json({ message: "Version id is required" }, { status: 400 });
  }

  try {
    const draftVersionId = await cloneRankingVersionToDraft({
      versionId,
      createdByEmail: currentUser.email,
    });

    return NextResponse.json({
      ok: true,
      versionId: draftVersionId,
    });
  } catch (error) {
    return rankingEditFailure(error);
  }
}
