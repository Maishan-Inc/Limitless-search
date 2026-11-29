import "server-only";
import { NextResponse } from "next/server";
import { MemberAuthError } from "./member-types";

// Keep the browser on its public origin when Next runs behind a reverse proxy.
export function memberLoginErrorResponse(error: unknown, status: 302 | 303) {
  const query = new URLSearchParams({ error: error instanceof MemberAuthError ? error.code : "unavailable" });
  return new NextResponse(null, { status, headers: { Location: `/login?${query}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
