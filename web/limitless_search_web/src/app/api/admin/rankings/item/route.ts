import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { createRankingItem, deleteRankingItem, moveRankingItem, updateRankingItem, type RankingItemPatch } from "@/lib/admin-rankings";
import type { RankingKey } from "@/lib/rankings";

const rankingKeys: RankingKey[] = ["yearly", "monthly", "daily", "bili_rank"];

export async function POST(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const payload = (await request.json()) as {
    versionId?: number | string;
    listKey?: string;
    patch?: unknown;
  };

  const versionId = Number(payload.versionId);
  const listKey = payload.listKey as RankingKey | undefined;

  if (!Number.isInteger(versionId) || versionId <= 0) {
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

  let patch: RankingItemPatch | undefined;
  if (payload.patch !== undefined) {
    if (
      !payload.patch ||
      typeof payload.patch !== "object" ||
      Array.isArray(payload.patch)
    ) {
      return NextResponse.json(
        { message: "Item details are invalid" },
        { status: 400 },
      );
    }
    const fields = payload.patch as Record<string, unknown>;
    const title = typeof fields.title === "string" ? fields.title.trim() : "";
    const query = typeof fields.query === "string" ? fields.query.trim() : "";
    const rawScore = fields.score;
    const score =
      typeof rawScore === "number" ||
      (typeof rawScore === "string" && rawScore.trim())
        ? Number(rawScore)
        : Number.NaN;
    if (!title || !query) {
      return NextResponse.json(
        { message: "Title and query are required" },
        { status: 400 },
      );
    }
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      return NextResponse.json(
        { message: "Score must be a valid number from 0 to 100" },
        { status: 400 },
      );
    }
    if (
      (fields.displayTime !== undefined &&
        typeof fields.displayTime !== "string") ||
      (fields.sourceUrl !== undefined &&
        typeof fields.sourceUrl !== "string") ||
      (fields.hidden !== undefined && typeof fields.hidden !== "boolean")
    ) {
      return NextResponse.json(
        { message: "Item details are invalid" },
        { status: 400 },
      );
    }
    const sourceUrl =
      typeof fields.sourceUrl === "string" ? fields.sourceUrl.trim() : "";
    if (sourceUrl) {
      try {
        const url = new URL(sourceUrl);
        if (url.protocol !== "http:" && url.protocol !== "https:")
          throw new Error("Invalid protocol");
      } catch {
        return NextResponse.json(
          { message: "Source URL must use http or https" },
          { status: 400 },
        );
      }
    }
    patch = {
      title,
      query,
      score,
      displayTime:
        typeof fields.displayTime === "string"
          ? fields.displayTime.trim() || undefined
          : undefined,
      sourceUrl: sourceUrl || undefined,
      hidden: fields.hidden === true,
    };
  }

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
    const message =
      error instanceof Error ? error.message : "Failed to create item";
    return NextResponse.json({ message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const payload = (await request.json()) as {
    itemId?: number | string;
    title?: string;
    query?: string;
    score?: number | string;
    displayTime?: string;
    sourceUrl?: string;
    hidden?: boolean;
  };

  const itemId = Number(payload.itemId);
  const title = payload.title?.trim() || "";
  const query = payload.query?.trim() || "";
  const score = Number(payload.score);

  if (!Number.isInteger(itemId) || itemId <= 0) {
    return NextResponse.json({ message: "Item id is required" }, { status: 400 });
  }
  if (!title || !query) {
    return NextResponse.json({ message: "Title and query are required" }, { status: 400 });
  }
  if (!Number.isFinite(score)) {
    return NextResponse.json({ message: "Score must be a valid number" }, { status: 400 });
  }

  try {
    await updateRankingItem({
      itemId,
      patch: {
        title,
        query,
        score,
        displayTime: payload.displayTime?.trim() || undefined,
        sourceUrl: payload.sourceUrl?.trim() || undefined,
        hidden: Boolean(payload.hidden),
      },
    });

    return NextResponse.json({
      ok: true,
      itemId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update item";
    return NextResponse.json({ message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const payload = (await request.json()) as {
    itemId?: number | string;
  };

  const itemId = Number(payload.itemId);
  if (!Number.isInteger(itemId) || itemId <= 0) {
    return NextResponse.json({ message: "Item id is required" }, { status: 400 });
  }

  try {
    await deleteRankingItem({ itemId });
    return NextResponse.json({
      ok: true,
      itemId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to delete item";
    return NextResponse.json({ message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const currentUser = await getCurrentAdminUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const payload = (await request.json()) as {
    itemId?: number | string;
    direction?: string;
  };

  const itemId = Number(payload.itemId);
  const direction = payload.direction === "down" ? "down" : payload.direction === "up" ? "up" : null;

  if (!Number.isInteger(itemId) || itemId <= 0) {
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
    const message = error instanceof Error ? error.message : "Failed to reorder item";
    return NextResponse.json({ message }, { status: 500 });
  }
}
