export type LoginCaptchaConfig = {
  enabled: boolean;
  provider: "off" | "turnstile" | "hcaptcha" | "recaptcha" | "geetest_v4";
  siteKey?: string;
  captchaId?: string;
  sessionId?: string;
  locale?: string;
};
