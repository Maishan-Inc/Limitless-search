import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdminUser } from "@/lib/admin-auth";
import { getAdminPath, settingDefinitions, updateSettingValues, validateAdminPath, type SettingValue } from "@/lib/app-settings";
import { MANGA_SOURCE_SETTING_KEY, parseMangaSourceSettings } from "@/lib/manga/source-settings";
import { readBoundedJson } from "@/lib/manga/node-protocol";
import { mangaAdminSameOrigin } from "@/lib/manga/admin-origin";
import { MANGA_LOG_RETENTION_KEY, validMangaLogRetention } from "@/lib/manga/search-log-settings";
import { validNovelSettingValues } from "@/lib/novels/settings";

export async function PATCH(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try { payload = await readBoundedJson(new Response(request.body), 64 * 1024, request.signal); }
  catch { return NextResponse.json({ message: "Invalid settings payload" }, { status: 400 }); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return NextResponse.json({ message: "Invalid settings payload" }, { status: 400 });
  const values = (payload as { values?: Record<string, SettingValue> }).values;
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    return NextResponse.json({ message: "Invalid settings payload" }, { status: 400 });
  }
  if (Object.keys(values).some(key => key.startsWith("oauth."))) {
    return NextResponse.json({ message: "Use the third-party sign-in settings page" }, { status: 400 });
  }
  if (Object.keys(values).some(key => key.startsWith("novel."))) {
    if (!mangaAdminSameOrigin(request, process.env.MANGA_SITE_ORIGIN)) return NextResponse.json({ message: "novel_origin_rejected" }, { status: 403 });
    if (!validNovelSettingValues(values)) return NextResponse.json({ message: "invalid_novel_settings" }, { status: 400 });
  }
  if (MANGA_SOURCE_SETTING_KEY in values) {
    if (!mangaAdminSameOrigin(request, process.env.MANGA_SITE_ORIGIN)) return NextResponse.json({ message: "manga_origin_rejected" }, { status: 403 });
    const parsed = parseMangaSourceSettings(values[MANGA_SOURCE_SETTING_KEY]);
    if (!parsed) return NextResponse.json({ message: "invalid_manga_sources" }, { status: 400 });
    values[MANGA_SOURCE_SETTING_KEY] = { ...parsed };
  }
  if (MANGA_LOG_RETENTION_KEY in values) {
    if (!mangaAdminSameOrigin(request, process.env.MANGA_SITE_ORIGIN)) return NextResponse.json({ message: "manga_origin_rejected" }, { status: 403 });
    if (!validMangaLogRetention(values[MANGA_LOG_RETENTION_KEY])) return NextResponse.json({ message: "invalid_manga_log_retention" }, { status: 400 });
  }

  const adminPathKey = settingDefinitions.adminPath.key;
  if (adminPathKey in values) {
    const result = validateAdminPath(String(values[adminPathKey] || ""));
    if (!result.ok) {
      return NextResponse.json({ message: result.message }, { status: 400 });
    }
    values[adminPathKey] = result.path;
  }

  await updateSettingValues(values, {
    adminId: admin.id,
    preserveBlankSecrets: true,
  });

  const adminPath = await getAdminPath();
  return NextResponse.json({ ok: true, adminPath });
}
