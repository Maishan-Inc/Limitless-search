import { NextRequest, NextResponse } from "next/server";
import { checkSearchCaptcha } from "@/lib/search-captcha";

const UPSTREAM_BASE =
  process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "") || "http://backend:8888";

const safeJsonParse = (input: string) => {
  try {
    return input ? JSON.parse(input) : {};
  } catch {
    return { message: input };
  }
};

export async function POST(request: NextRequest) {
  try {
    const payload = await request.json();
    if (!payload || typeof payload.kw !== "string" || !payload.kw.trim()) {
      return NextResponse.json({ message: "Missing keyword" }, { status: 400 });
    }
    const poll = payload.poll;
    if (poll !== undefined && (!Number.isInteger(poll) || poll < 1 || poll > 4)) {
      return NextResponse.json({ message: "Invalid search poll" }, { status: 400 });
    }
    const denied = await checkSearchCaptcha(request, "cloud", payload.kw, poll ? "search-poll-" + poll : "search", payload.captchaToken || payload.captcha_token);
    if (denied) return denied;
    delete payload.captchaToken;
    delete payload.captcha_token;
    delete payload.captchaProvider;
    delete payload.poll;

    const upstream = await fetch(`${UPSTREAM_BASE}/api/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(poll ? { kw: payload.kw, res: "merge" } : payload),
      signal: request.signal,
      cache: "no-store",
    });

    const contentType = upstream.headers.get("content-type") || "";
    const responseBody = await upstream.text();

    const isJson = contentType.includes("application/json");

    if (!upstream.ok) {
      if (isJson) {
        return NextResponse.json(safeJsonParse(responseBody), {
          status: upstream.status,
        });
      }
      return new NextResponse(responseBody || "Upstream error", {
        status: upstream.status,
      });
    }

    if (isJson) {
      return NextResponse.json(safeJsonParse(responseBody), {
        status: upstream.status,
      });
    }

    return new NextResponse(responseBody, {
      status: upstream.status,
      headers: {
        ...(contentType ? { "content-type": contentType } : {}),
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to reach backend";
    return NextResponse.json(
      {
        message,
      },
      { status: 502 },
    );
  }
}
