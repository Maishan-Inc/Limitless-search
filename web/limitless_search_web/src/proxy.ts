import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  // The root layout cannot read searchParams. Pass only this request's explicit preference.
  const language = request.nextUrl.searchParams.get("lang");
  if (language) requestHeaders.set("x-limitless-language", language.replace(/[^\x20-\x7E]/g, "").trim() || "zh");
  else requestHeaders.delete("x-limitless-language");
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
