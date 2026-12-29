import type { ErrorCode, MangaError, Operation, ProviderId, RequestState } from "./types";
import { siteChallengeText, siteOriginText } from "../site-api";

const messages: Record<ErrorCode, string> = {
  TIMEOUT: "该来源响应超时，请稍后重试。",
  CANCELLED: "请求已取消。",
  RATE_LIMITED: "该来源请求过于频繁，请稍后重试。",
  ACCESS_FAILED: "浏览器未能读取该来源。可能与网络或跨域许可有关。",
  CLOUDFLARE_CHALLENGE: siteChallengeText.zh,
  SITE_ORIGIN_REJECTED: siteOriginText.zh,
  SEARCH_CAPTCHA_FAILED: "搜索验证失败或已过期，请重新提交搜索并完成验证。",
  SEARCH_CAPTCHA_UNAVAILABLE: "搜索验证服务暂时不可用，请稍后再试。",
  HTTP_ERROR: "该来源返回了访问错误。",
  PARSE_FAILED: "来源返回的内容无法解析，请稍后重试或打开源站查看。",
  UNAVAILABLE: "该来源暂不支持此操作。",
  UNCONFIGURED: "该来源尚未配置经过验证的解析器。",
  SOURCE_DISABLED: "此来源已关闭，未完成请求已取消；收藏、历史与阅读进度保留。",
  SOURCE_CONFIG_UNAVAILABLE: "无法确认来源配置，已停止新请求，请刷新配置或联系管理员。",
  INVALID_REQUEST: "请求参数无效。",
  INVALID_KEYWORD_LENGTH: "读漫屋要求关键词长度为 2–12 字符，请调整关键词；不会自动截断。",
  SEARCH_MATCH_UNVERIFIED: "源站返回的作品标题均未直接匹配关键词，匹配依据尚未验证。",
  INVALID_IMAGE: "返回的内容不是可验证的图片，不能用于打包。",
  IMAGE_TOO_LARGE: "图片超过单文件容量上限，已停止读取。",
  EXPIRED_IMAGE: "图片地址已过期，请重新加载章节。",
  NODE_UNCONFIGURED: "尚未配置漫画数据节点，请由管理员完成接入。",
  NODE_UNAUTHORIZED: "漫画数据节点认证失败，请由管理员检查配置。",
  PROTOCOL_MISMATCH: "此节点不支持漫画数据协议，视频 V2 解析接口不能代替漫画搜索。",
  GEOIP_BLOCKING: "MANGA Plus 在当前部署地区不可用。",
  MAINTENANCE: "来源正在维护，请稍后重试。",
  UPSTREAM_ERROR: "来源返回业务错误，请稍后重试。",
  UPSTREAM_UNAUTHORIZED: "来源要求授权，当前搜索不可用。",
  CONTENT_LANGUAGE_UNSUPPORTED: "该来源不支持所选漫画内容语言。",
};

const nonRetryable = new Set<ErrorCode>([
  "CANCELLED", "CLOUDFLARE_CHALLENGE", "SITE_ORIGIN_REJECTED", "SEARCH_CAPTCHA_FAILED", "SEARCH_CAPTCHA_UNAVAILABLE",
  "IMAGE_TOO_LARGE", "UNCONFIGURED", "UNAVAILABLE", "SOURCE_DISABLED", "SOURCE_CONFIG_UNAVAILABLE",
  "INVALID_REQUEST", "INVALID_KEYWORD_LENGTH", "SEARCH_MATCH_UNVERIFIED", "NODE_UNCONFIGURED", "NODE_UNAUTHORIZED",
  "PROTOCOL_MISMATCH", "GEOIP_BLOCKING", "CONTENT_LANGUAGE_UNSUPPORTED", "UPSTREAM_UNAUTHORIZED",
]);

/** These errors affect the submission, independently of the selected source. */
export function isMangaGatewayError(error?: MangaError) {
  return error?.code === "CLOUDFLARE_CHALLENGE" || error?.code === "SITE_ORIGIN_REJECTED"
    || error?.code === "SEARCH_CAPTCHA_FAILED" || error?.code === "SEARCH_CAPTCHA_UNAVAILABLE";
}

export function mangaError(providerId: ProviderId, operation: Operation, code: ErrorCode, details: { httpStatus?: number; retryAfterMs?: number } = {}): MangaError {
  return { providerId, operation, code, message: messages[code], retryable: !nonRetryable.has(code), ...details };
}

/** Only our own errors can supply diagnostic fields. Never show thrown messages/stacks/URLs. */
export class MangaRequestError extends Error {
  readonly diagnostic: MangaError;
  constructor(providerId: ProviderId, operation: Operation, code: ErrorCode, details?: { httpStatus?: number; retryAfterMs?: number }) {
    const diagnostic = mangaError(providerId, operation, code, details);
    super(diagnostic.message);
    this.name = "MangaRequestError";
    this.diagnostic = diagnostic;
  }
}

export function normalizeError(error: unknown, providerId: ProviderId, operation: Operation): MangaError {
  if (error instanceof MangaRequestError) {
    return mangaError(providerId, operation, error.diagnostic.code, {
      httpStatus: error.diagnostic.httpStatus, retryAfterMs: error.diagnostic.retryAfterMs,
    });
  }
  if (error instanceof Error && error.name === "AbortError") return mangaError(providerId, operation, "CANCELLED");
  return mangaError(providerId, operation, "ACCESS_FAILED");
}

export function errorState(error: MangaError): RequestState {
  switch (error.code) {
    case "GEOIP_BLOCKING": return "region_unavailable";
    case "MAINTENANCE": return "maintenance";
    case "CONTENT_LANGUAGE_UNSUPPORTED": return "unavailable";
    case "TIMEOUT": return "timeout";
    case "CANCELLED": return "cancelled";
    case "RATE_LIMITED": return "rate_limited";
    case "PARSE_FAILED": case "INVALID_IMAGE": return "parse_failed";
    case "UNCONFIGURED": case "NODE_UNCONFIGURED": case "SOURCE_CONFIG_UNAVAILABLE": return "unconfigured";
    case "PROTOCOL_MISMATCH": return "unavailable";
    case "UNAVAILABLE": case "SOURCE_DISABLED": return "unavailable";
    default: return "access_failed";
  }
}
