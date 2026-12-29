import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, createAdminSession, createAdminUser, getAdminUserCount } from "@/lib/admin-auth";
import { completeInstallState, getInstallState, validateAdminPath } from "@/lib/app-settings";
import { verifyCaptchaToken } from "@/lib/captcha";
import { readSiteWrite } from "@/lib/site-request";

const cookieOptions = (expiresAt: string) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  expires: new Date(expiresAt),
});

export async function POST(request: NextRequest) {
  const body = await readSiteWrite(request, 32 * 1024);
  if (!body.ok) return body.response;
  const installState = await getInstallState();
  if (installState.installed) {
    return NextResponse.json({ message: "Application already installed" }, { status: 409 });
  }

  const { email: address, password, confirmPassword, adminPath, licenseAccepted, captchaToken } = body.data;
  const email = typeof address === "string" ? address.trim() : "";
  const adminPathResult = validateAdminPath(typeof adminPath === "string" ? adminPath : "");

  const adminUserCount = await getAdminUserCount();
  if (adminUserCount > 0) {
    return NextResponse.json({ message: "Admin already initialized" }, { status: 409 });
  }

  if (!email || typeof password !== "string" || !password || typeof confirmPassword !== "string" || !confirmPassword) {
    return NextResponse.json({ message: "Email and password are required" }, { status: 400 });
  }
  if (licenseAccepted !== true) {
    return NextResponse.json({ message: "License agreement must be accepted" }, { status: 400 });
  }
  if (!adminPathResult.ok) {
    return NextResponse.json({ message: adminPathResult.message }, { status: 400 });
  }

  if (password.length < 8) {
    return NextResponse.json({ message: "Password must be at least 8 characters" }, { status: 400 });
  }

  if (password !== confirmPassword) {
    return NextResponse.json({ message: "Passwords do not match" }, { status: 400 });
  }

  const captcha = await verifyCaptchaToken(request, typeof captchaToken === "string" ? captchaToken : undefined);
  if (!captcha.ok) {
    return NextResponse.json(
      { message: captcha.message, detail: "detail" in captcha ? captcha.detail : [] },
      { status: 400 },
    );
  }

  try {
    const user = await createAdminUser(email, password);
    await completeInstallState({
      adminPath: adminPathResult.path,
      adminId: user.id,
    });
    const session = await createAdminSession(user.id, {
      ip: request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.headers.get("cf-connecting-ip"),
      userAgent: request.headers.get("user-agent"),
    });

    const response = NextResponse.json({
      ok: true,
      user,
      adminPath: adminPathResult.path,
    });
    response.cookies.set(ADMIN_SESSION_COOKIE, session.token, cookieOptions(session.expiresAt));
    return response;
  } catch {
    return NextResponse.json({ message: "Failed to initialize admin" }, { status: 500 });
  }
}
