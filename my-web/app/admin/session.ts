import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getIronSession } from "iron-session";
import { currentCredential } from "../../lib/admin-db.mjs";

export async function isAdmin() {
  const session = await adminSession();
  return Boolean(session.credential && session.credential === await currentCredential());
}

export async function adminSession() {
  await connection();
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) {
    throw new Error("Configure SESSION_SECRET for admin access.");
  }
  return getIronSession<{ credential?: string }>(await cookies(), {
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
