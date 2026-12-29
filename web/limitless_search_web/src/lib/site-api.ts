import type { Language } from "./locale";

export const siteChallengeText: Record<Language, string> = {
  zh: "请刷新页面，完成 Cloudflare 验证后重试。",
  "zh-TW": "請重新整理頁面，完成 Cloudflare 驗證後再試一次。",
  en: "Refresh the page, complete the Cloudflare check, then try again.",
  ja: "ページを再読み込みして Cloudflare の認証を完了し、もう一度お試しください。",
  ru: "Обновите страницу, пройдите проверку Cloudflare и повторите попытку.",
  fr: "Actualisez la page, terminez la vérification Cloudflare et réessayez.",
};

export const siteOriginText: Record<Language, string> = {
  zh: "站点拒绝了请求，请联系管理员核对公开访问地址。",
  "zh-TW": "網站拒絕了請求，請聯絡管理員確認公開網址。",
  en: "The site rejected the request. Ask the administrator to check the public site address.",
  ja: "リクエストが拒否されました。管理者にサイトの公開 URL の確認を依頼してください。",
  ru: "Сайт отклонил запрос. Попросите администратора проверить публичный адрес сайта.",
  fr: "Le site a refusé la requête. Demandez à l’administrateur de vérifier l’adresse publique du site.",
};

export class CloudflareChallengeError extends Error {
  constructor(readonly status: number) {
    super("cloudflare_challenge");
    this.name = "CloudflareChallengeError";
  }
}

export function isCloudflareChallenge(response: Response): boolean {
  return response.headers.get("cf-mitigated")?.trim().toLowerCase() === "challenge";
}

/** Allow browser-managed clearance cookies only on our own API requests. */
export async function fetchSiteApi(
  path: `/api/${string}`,
  init: Pick<RequestInit, "method" | "headers" | "body" | "signal"> = {},
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<Response> {
  const response = await fetchImpl(path, {
    ...init, mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store",
    referrerPolicy: "strict-origin",
  });
  // Check before reading JSON or image bytes. A normal 403 can have a different cause.
  if (isCloudflareChallenge(response)) {
    void response.body?.cancel().catch(() => {});
    throw new CloudflareChallengeError(response.status);
  }
  return response;
}
