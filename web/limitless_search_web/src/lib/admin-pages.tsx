import "server-only";

import { notFound, redirect } from "next/navigation";
import { AdminAuthPanel } from "@/components/admin/admin-auth-panel";
import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { AdminRankingsManager } from "@/components/admin/admin-rankings-manager";
import { AdminSettingsPanel } from "@/components/admin/admin-settings-panel";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminUsersManager } from "@/components/admin/admin-users-manager";
import { AdminOAuthSettings } from "@/components/admin/admin-oauth-settings";
import { AdminMangaLogs } from "@/components/admin/admin-manga-logs";
import { AdminNovelLogs } from "@/components/admin/admin-novel-logs";
import { listNovelRequestLogs } from "./novel-request-logs";
import { listMangaSearchLogs } from "./manga-search-logs";
import { getPublicMangaSourceConfig } from "./manga-settings-server";
import { listSiteUsers } from "@/lib/member-service";
import { getOAuthSettings, oauthCallbackURL } from "@/lib/oauth-settings";
import {
  getAdminBootstrapData,
  getAdminDashboardData,
  getAdminRankingWorkspace,
} from "@/lib/admin-service";
import { getCurrentAdminUser, requireAdminUser } from "@/lib/admin-auth";
import {
  getAdminPath,
  getAllSettings,
  getInstallState,
  normalizeAdminPath,
} from "@/lib/app-settings";

export type AdminSection = "login" | "dashboard" | "rankings" | "settings" | "users" | "oauth" | "manga-logs" | "novel-logs";

const resolveSection = (segments: string[]): AdminSection | null => {
  if (segments.length === 0) return "login";
  if (segments.length === 1 && segments[0] === "dashboard") return "dashboard";
  if (segments.length === 1 && segments[0] === "rankings") return "rankings";
  if (segments.length === 1 && segments[0] === "settings") return "settings";
  if (segments.length === 1 && segments[0] === "users") return "users";
  if (segments.length === 1 && segments[0] === "oauth") return "oauth";
  if (segments.length === 1 && segments[0] === "manga-logs") return "manga-logs";
  if (segments.length === 1 && segments[0] === "novel-logs") return "novel-logs";
  return null;
};

export const renderAdminPath = async (basePath: string, segments: string[]) => {
  const installState = await getInstallState();
  if (!installState.installed) {
    redirect("/install");
  }

  const configuredPath = await getAdminPath();
  if (normalizeAdminPath(basePath) !== configuredPath) {
    notFound();
  }

  const section = resolveSection(segments);
  if (!section) {
    notFound();
  }

  if (section === "login") {
    const currentUser = await getCurrentAdminUser();
    if (currentUser) {
      redirect(`${configuredPath}/dashboard`);
    }

    const bootstrap = await getAdminBootstrapData();
    return (
      <AdminAuthPanel bootstrap={bootstrap} adminBasePath={configuredPath} />
    );
  }

  const currentUser = await requireAdminUser(configuredPath);

  if (section === "manga-logs") {
    const [workspace, configuration] = await Promise.all([listMangaSearchLogs(), getPublicMangaSourceConfig()]);
    return <AdminShell section="manga-logs" currentUserEmail={currentUser.email} adminBasePath={configuredPath}><AdminMangaLogs workspace={workspace} sources={configuration.sources} /></AdminShell>;
  }

  if (section === "novel-logs") {
    return <AdminShell section="novel-logs" currentUserEmail={currentUser.email} adminBasePath={configuredPath}><AdminNovelLogs workspace={await listNovelRequestLogs()} /></AdminShell>;
  }

  if (section === "dashboard") {
    const preview = await getAdminDashboardData();
    return (
      <AdminShell
        section="dashboard"
        currentUserEmail={currentUser.email}
        adminBasePath={configuredPath}
      >
        <AdminDashboard preview={preview} adminBasePath={configuredPath} />
      </AdminShell>
    );
  }

  if (section === "rankings") {
    const workspace = await getAdminRankingWorkspace();
    return (
      <AdminShell
        section="rankings"
        currentUserEmail={currentUser.email}
        adminBasePath={configuredPath}
      >
        <AdminRankingsManager workspace={workspace} />
      </AdminShell>
    );
  }

  if (section === "users") {
    return <AdminShell section="users" currentUserEmail={currentUser.email} adminBasePath={configuredPath}>
      <AdminUsersManager workspace={await listSiteUsers()} />
    </AdminShell>;
  }

  if (section === "oauth") {
    const settings = await getOAuthSettings();
    return <AdminShell section="oauth" currentUserEmail={currentUser.email} adminBasePath={configuredPath}>
      <AdminOAuthSettings configuration={{ settings: { ...settings, clientSecret: "" }, secretConfigured: !!settings.clientSecret, callbackUrl: oauthCallbackURL(settings) }} />
    </AdminShell>;
  }

  const settings = await getAllSettings({ maskSecrets: true });
  return (
    <AdminShell
      section="settings"
      currentUserEmail={currentUser.email}
      adminBasePath={configuredPath}
    >
      <AdminSettingsPanel settings={settings} adminBasePath={configuredPath} />
    </AdminShell>
  );
};
