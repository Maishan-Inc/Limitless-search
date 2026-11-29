import { NextRequest, NextResponse } from "next/server";
import { getOAuthLoginCaptcha } from "@/lib/member-service";
import { getOAuthSettings } from "@/lib/oauth-settings";
import { MemberAuthError } from "@/lib/member-types";

export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try {
    const result = await getOAuthLoginCaptcha(await getOAuthSettings(), request.nextUrl.searchParams.get("lang") || "zh", request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown", request.signal);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof MemberAuthError ? error.code : "captcha_unavailable";
    return NextResponse.json({ error: code }, { status: code === "rate_limited" ? 429 : 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
