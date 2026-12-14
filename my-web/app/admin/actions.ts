"use server";

import { redirect } from "next/navigation";
import { adminSession } from "./session";
import { verifyPassword } from "../../lib/admin-db.mjs";
import { staffLogin } from "./accounts/staff";
import { clearLoginFailures, loginLocked, recordLoginFailure } from "./login-limit";
import { visitorKey } from "../track/client-ip";

export async function login(form: FormData) {
  // Checked before the password, so a locked-out guesser learns nothing and costs no password hashing.
  const visitor = await visitorKey();
  if (await loginLocked(visitor)) redirect("/admin?error=locked");
  const supplied = form.get("password");
  const username = String(form.get("username") ?? "admin").trim().toLowerCase();
  const credential = typeof supplied === "string" && (username === "admin" ? await verifyPassword(supplied) : await staffLogin(username,supplied));
  if (!credential) {
    await recordLoginFailure(visitor);
    redirect("/admin?error=1");
  }
  await clearLoginFailures(visitor);
  const session = await adminSession();
  session.credential = credential;
  session.username = username;
  await session.save();
  redirect(username === "admin" ? "/admin?view=accounts" : "/admin");
}

export async function logout() {
  const session = await adminSession();
  session.destroy();
  redirect("/admin");
}
