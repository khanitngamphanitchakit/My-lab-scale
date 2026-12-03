import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getIronSession } from "iron-session";
import { currentCredential } from "../../lib/admin-db.mjs";
import { staffIdentity } from "./accounts/staff";
import type { Operator } from "./repairs/permissions";

export async function isAdmin() {
  return (await currentOperator())?.owner === true;
}

export async function currentOperator(): Promise<Operator | null> {
  const session = await adminSession();
  if (!session.credential) return null;
  if (!session.username || session.username === "admin") {
    return session.credential === await currentCredential() ? {username:"admin",owner:true,roles:[]} : null;
  }
  const identity = await staffIdentity(session.username,session.credential);
  return identity ? {username:session.username,owner:false,...identity} : null;
}

export async function adminSession() {
  await connection();
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) {
    throw new Error("Configure SESSION_SECRET for admin access.");
  }
  return getIronSession<{ credential?: string; username?: string }>(await cookies(), {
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
