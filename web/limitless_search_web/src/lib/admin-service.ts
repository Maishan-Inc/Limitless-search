import "server-only";

import type {
  AdminBootstrapState,
  AdminDashboardPreview,
} from "@/lib/admin-preview";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getAdminRankingWorkspaceData } from "@/lib/admin-rankings";
import { getCaptchaConfig } from "@/lib/captcha";
import {
  getInstallState,
  getSettingValue,
  settingDefinitions,
} from "@/lib/app-settings";
import { allRows, toNumber, toStringValue } from "@/lib/admin-db";

export const getAdminBootstrapData = async (): Promise<AdminBootstrapState> => {
  const config = await getCaptchaConfig();
  const installState = await getInstallState();

  const helperText =
    config.provider === "none"
      ? "Captcha is disabled. Login and setup can submit directly."
      : config.siteKeyPresent
        ? `The login page uses ${config.provider}. Verification must pass before continuing.`
        : `${config.provider} is enabled but the site key is missing. Update it in the admin configuration center.`;

  return {
    setupRequired: installState.setupRequired,
    captchaProvider: config.provider,
    siteKeyPresent: config.siteKeyPresent,
    siteKey: config.siteKey,
    helperText,
  };
};

export const getAdminDashboardData =
  async (): Promise<AdminDashboardPreview> => {
    const [
      versions,
      user,
      aiEnabled,
      aiBase,
      aiModel,
      aiKey,
      captcha,
      turnstileSecret,
      hcaptchaSecret,
      rankingsEnabled,
    ] = await Promise.all([
      allRows(
        "SELECT id, name, source_type, status, updated_at, published_at, created_by_email FROM ranking_versions ORDER BY updated_at DESC, id DESC",
      ),
      getCurrentAdminUser(),
      getSettingValue(settingDefinitions.aiSuggestEnabled),
      getSettingValue(settingDefinitions.aiSuggestBaseUrl),
      getSettingValue(settingDefinitions.aiSuggestModel),
      getSettingValue(settingDefinitions.aiSuggestApiKey),
      getCaptchaConfig(),
      getSettingValue(settingDefinitions.turnstileSecretKey),
      getSettingValue(settingDefinitions.hcaptchaSecretKey),
      getSettingValue(settingDefinitions.rankingsEnabled),
    ]);
    const published = versions
      .filter((version) => version.status === "published")
      .sort((a, b) =>
        toStringValue(b.published_at).localeCompare(
          toStringValue(a.published_at),
        ),
      )[0];
    return {
      totalVersions: versions.length,
      draftCount: versions.filter((version) => version.status === "draft")
        .length,
      pendingCount: versions.filter((version) => version.status === "generated")
        .length,
      liveVersion: published
        ? {
            name: toStringValue(published.name),
            sourceType:
              published.source_type === "manual" ||
              published.source_type === "clone"
                ? published.source_type
                : "ai",
            publishedAt: published.published_at
              ? toStringValue(published.published_at)
              : null,
            operator: published.created_by_email
              ? toStringValue(published.created_by_email)
              : null,
          }
        : null,
      recentVersions: versions.slice(0, 5).map((version) => ({
        id: String(toNumber(version.id)),
        name: toStringValue(version.name),
        sourceType:
          version.source_type === "manual" || version.source_type === "clone"
            ? version.source_type
            : "ai",
        statusCode:
          version.status === "published" || version.status === "draft"
            ? version.status
            : "generated",
        updatedAt: toStringValue(version.updated_at),
      })),
      lastLoginAt: user?.lastLoginAt || null,
      aiState: !aiEnabled
        ? "disabled"
        : aiBase && aiModel && aiKey
          ? "enabled"
          : "needsConfiguration",
      captchaState:
        captcha.provider === "none"
          ? "disabled"
          : captcha.siteKeyPresent &&
              (captcha.provider === "turnstile"
                ? turnstileSecret
                : hcaptchaSecret)
            ? "enabled"
            : "needsConfiguration",
      automationEnabled: Boolean(rankingsEnabled),
    };
  };

export const getAdminRankingWorkspace = async () =>
  getAdminRankingWorkspaceData();
