import { NextRequest, NextResponse } from "next/server";
import { rankingEditFailure } from "../response";
import { readSiteWrite } from "@/lib/site-request";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { createRankingItem, deleteRankingItem, moveRankingItem, updateRankingItem, type RankingItemPatch } from "@/lib/admin-rankings";
import type { RankingKey } from "@/lib/rankings";

const rankingKeys: RankingKey[] = ["yearly", "monthly", "daily", "bili_rank"];

function isRankingSourceUrl(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

function parseItemPatch(value: unknown): RankingItemPatch | Response {
  const invalid = (message = "Item details are invalid") => NextResponse.json({ message }, { status: 400 });
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const fields = value as Record<string, unknown>;
  const title = typeof fields.title === "string" ? fields.title.trim() : "";
  const query = typeof fields.query === "string" ? fields.query.trim() : "";
  if (!title || !query) return invalid("Title and query are required");
  const raw = fields.score;
  const score = typeof raw === "number" || (typeof raw === "string" && raw.trim()) ? Number(raw) : Number.NaN;
  if (!Number.isFinite(score) || score < 0 || score > 100) return invalid("Score must be a valid number from 0 to 100");
  if ((fields.displayTime !== undefined && typeof fields.displayTime !== "string") ||
      (fields.sourceUrl !== undefined && typeof fields.sourceUrl !== "string") ||
      (fields.hidden !== undefined && typeof fields.hidden !== "boolean")) return invalid();
  const sourceUrl = fields.sourceUrl?.trim() || undefined;
  if (sourceUrl && !isRankingSourceUrl(sourceUrl)) return invalid("Source URL must use http or https");
  return { title, query, score, displayTime: fields.displayTime?.trim() || undefined, sourceUrl, hidden: fields.hidden === true };
}

export async function POST(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const body = await readSiteWrite(request, 64 * 1024);
  if (!body.ok) return body.response;
  const payload = body.data;

  const versionId = Number(payload.versionId);
  const listKey = payload.listKey as RankingKey | undefined;

  if (!Number.isSafeInteger(versionId) || versionId <= 0) {
    return NextResponse.json(
      { message: "Draft version id is required" },
      { status: 400 },
    );
  }
  if (!listKey || !rankingKeys.includes(listKey)) {
    return NextResponse.json(
      { message: "Ranking group is invalid" },
      { status: 400 },
    );
  }

  const patch = payload.patch === undefined ? undefined : parseItemPatch(payload.patch);
  if (patch instanceof Response) return patch;

  try {
    const itemId = await createRankingItem({
      versionId,
      listKey,
      patch,
    });

    return NextResponse.json({
      ok: true,
      itemId,
    });
  } catch (error) {
    return rankingEditFailure(error);
  }
}

export async function PATCH(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const body = await readSiteWrite(request, 64 * 1024);
  if (!body.ok) return body.response;
  const payload = body.data;

  const itemId = Number(payload.itemId);
  if (!Number.isSafeInteger(itemId) || itemId <= 0) {
    return NextResponse.json({ message: "Item id is required" }, { status: 400 });
  }
  const patch = parseItemPatch(payload);
  if (patch instanceof Response) return patch;

  try {
    await updateRankingItem({ itemId, patch });

    return NextResponse.json({
      ok: true,
      itemId,
    });
  } catch (error) {
    return rankingEditFailure(error);
  }
}

export async function DELETE(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const body = await readSiteWrite(request, 64 * 1024);
  if (!body.ok) return body.response;
  const payload = body.data;

  const itemId = Number(payload.itemId);
  if (!Number.isSafeInteger(itemId) || itemId <= 0) {
    return NextResponse.json({ message: "Item id is required" }, { status: 400 });
  }

  try {
    await deleteRankingItem({ itemId });
    return NextResponse.json({
      ok: true,
      itemId,
    });
  } catch (error) {
    return rankingEditFailure(error);
  }
}

export async function PUT(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const body = await readSiteWrite(request, 64 * 1024);
  if (!body.ok) return body.response;
  const payload = body.data;

  const itemId = Number(payload.itemId);
  const direction = payload.direction === "down" ? "down" : payload.direction === "up" ? "up" : null;

  if (!Number.isSafeInteger(itemId) || itemId <= 0) {
    return NextResponse.json({ message: "Item id is required" }, { status: 400 });
  }
  if (!direction) {
    return NextResponse.json({ message: "Direction must be up or down" }, { status: 400 });
  }

  try {
    const moved = await moveRankingItem({
      itemId,
      direction,
    });

    return NextResponse.json({
      ok: true,
      itemId,
      moved,
    });
  } catch (error) {
    return rankingEditFailure(error);
  }
}
