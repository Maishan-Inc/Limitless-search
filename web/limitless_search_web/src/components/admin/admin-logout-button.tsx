"use client";
import { CloudflareChallengeError, fetchSiteApi, siteChallengeText } from "@/lib/site-api";

import { useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { getAdminCopy } from "@/lib/admin-i18n";

export function AdminLogoutButton({
  adminBasePath = "/admin",
}: {
  adminBasePath?: string;
}) {
  const { language } = useLanguage();
  const copy = getAdminCopy(language);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"challenge" | "logout">();
  const handleLogout = async () => {
    setBusy(true);
    setFailed(undefined);
    try {
      const response = await fetchSiteApi("/api/admin/logout", { method: "POST" });
      if (!response.ok) throw new Error("logout");
      window.location.href = adminBasePath;
    } catch (error) {
      setFailed(error instanceof CloudflareChallengeError ? "challenge" : "logout");
      setBusy(false);
    }
  };
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleLogout()}
        className="inline-flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-xs font-medium text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-60 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="h-4 w-4" aria-hidden="true" />
        )}
        {busy ? copy.signingOut : copy.signOut}
      </button>
      {failed && (
        <p
          role="alert"
          className="mt-2 px-3 text-xs text-red-600 dark:text-red-400"
        >
          {failed === "challenge" ? siteChallengeText[language] : copy.logoutError}
        </p>
      )}
    </div>
  );
}
