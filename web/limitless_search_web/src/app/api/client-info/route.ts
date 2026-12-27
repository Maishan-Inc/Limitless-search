import { randomUUID } from "node:crypto";
import { isIP } from "node:net";

export async function GET(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    request.headers.get("cf-connecting-ip") || request.headers.get("x-real-ip") || "";
  const country = (request.headers.get("x-country") || request.headers.get("x-geo-country") ||
    request.headers.get("cf-ipcountry") || "").toUpperCase();
  return Response.json({
    sessionId: randomUUID(),
    ip: isIP(ip) ? ip : "unknown",
    country: /^[A-Z]{2}$/.test(country) && country !== "XX" ? country : "unknown",
  }, { headers: { "Cache-Control": "private, no-store" } });
}
