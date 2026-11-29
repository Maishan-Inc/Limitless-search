export type SiteUser = {
  id: number;
  issuer: string;
  subject: string;
  username: string;
  nickname: string;
  displayName: string;
  email: string | null;
  avatar: string | null;
  upstreamGroup: string | null;
  upstreamLevel: number | null;
  level: number;
  groupName: string;
  status: "active" | "banned";
  createdAt: string;
  lastLoginAt: string;
};

export type OAuthSettings = {
  enabled: boolean;
  providerName: string;
  issuer: string;
  siteUrl: string;
  clientId: string;
  clientSecret: string;
  scopes: string[];
};

export type MemberErrorCode = "disabled" | "configuration" | "invalid_state" | "access_denied" | "identity" | "unavailable" | "banned" | "rate_limited" | "captcha_required" | "captcha_failed" | "captcha_unavailable";
export class MemberAuthError extends Error {
  constructor(public readonly code: MemberErrorCode) { super(code); this.name = "MemberAuthError"; }
}

export type UserWorkspace = {
  users: SiteUser[];
  total: number;
  page: number;
  pages: number;
  stats: { total: number; active: number; banned: number };
};
