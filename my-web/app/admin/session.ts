import "server-only";
import { cookies } from "next/headers";
import { getIronSession } from "iron-session";

export async function adminSession() {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32 || !process.env.ADMIN_PASSWORD) {
    throw new Error("Configure ADMIN_PASSWORD and SESSION_SECRET for admin access.");
  }
  return getIronSession<{ admin?: boolean }>(await cookies(), {
    cookieName: "tonebook_admin",
    password,
    ttl: 8 * 60 * 60,
    cookieOptions: {
      path: "/admin",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
  });
}
