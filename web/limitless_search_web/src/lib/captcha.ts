import "server-only";

import { allRows, firstRow } from "@/lib/admin-db";
import { settingDefinitions } from "@/lib/settings-definitions";

export type CaptchaProvider = "turnstile" | "hcaptcha" | "none";

export type CaptchaConfig = {
  provider: CaptchaProvider;
  siteKey: string;
  siteKeyPresent: boolean;
};

export const getCaptchaConfig = async (): Promise<CaptchaConfig> => {
  // A search fans out to multiple providers. Read public keys in one query without reseeding settings.
  const rows = await allRows("SELECT key, value_json FROM app_settings WHERE key IN (?, ?, ?)", [
    settingDefinitions.captchaProvider.key, settingDefinitions.turnstileSiteKey.key, settingDefinitions.hcaptchaSiteKey.key,
  ]);
  const values = new Map(rows.map(row => [row.key, row.value_json]));
  const provider = String(values.get(settingDefinitions.captchaProvider.key) ?? "none").toLowerCase();
  if (provider !== "turnstile" && provider !== "hcaptcha" && provider !== "none") throw new Error("Invalid captcha provider");
  const siteKey = provider === "none" ? "" : String(values.get(
    provider === "turnstile" ? settingDefinitions.turnstileSiteKey.key : settingDefinitions.hcaptchaSiteKey.key,
  ) ?? "").trim();

  return {
    provider,
    siteKey,
    siteKeyPresent: provider === "none" ? true : Boolean(siteKey),
  };
};

export const verifyCaptchaToken = async (
  request: Request,
  token?: string | null,
  current?: CaptchaConfig,
) => {
  const config = current ?? await getCaptchaConfig();
  if (config.provider === "none") {
    return { ok: true as const };
  }

  if (!config.siteKeyPresent) return { ok: false as const, message: "Captcha site key not configured" };
  if (typeof token !== "string" || !token.trim() || token.length > 8192) {
    return { ok: false as const, message: "Captcha token missing" };
  }

  const verifyUrl =
    config.provider === "turnstile"
      ? "https://challenges.cloudflare.com/turnstile/v0/siteverify"
      : "https://api.hcaptcha.com/siteverify";

  const key = config.provider === "turnstile" ? settingDefinitions.turnstileSecretKey : settingDefinitions.hcaptchaSecretKey;
  const row = await firstRow("SELECT value_json FROM app_settings WHERE key = ?", [key.key]);
  const secret = row?.value_json;
  if (typeof secret !== "string" || !secret.trim()) {
    return { ok: false as const, message: "Captcha secret not configured" };
  }

  const remoteIp =
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    request.headers.get("cf-connecting-ip") ||
    undefined;

  const form = new URLSearchParams();
  form.append("secret", secret);
  form.append("response", token);
  if (config.provider === "hcaptcha") form.append("sitekey", config.siteKey);
  if (remoteIp) form.append("remoteip", remoteIp);

  const response = await fetch(verifyUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
  });

  const json = (await response.json()) as {
    success?: boolean;
    ["error-codes"]?: string[];
  };

  if (!response.ok || json?.success !== true) {
    return {
      ok: false as const,
      message: "Captcha validation failed",
      detail: json?.["error-codes"] || [],
    };
  }

  return { ok: true as const };
};
