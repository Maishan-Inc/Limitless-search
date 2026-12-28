import { mangaRequestMatchesConfiguredOrigin } from "./configured-origin";

/** Pin the configured public origin when a reverse proxy terminates HTTPS. */
export function mangaAdminSameOrigin(request: Request, siteOrigin?: string): boolean {
  return mangaRequestMatchesConfiguredOrigin(request, siteOrigin, true);
}
