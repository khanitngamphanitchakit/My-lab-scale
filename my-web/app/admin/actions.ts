"use server";

import { redirect } from "next/navigation";
import { adminSession } from "./session";
import { verifyPassword } from "../../lib/admin-db.mjs";
import { staffLogin } from "./accounts/staff";

export async function login(form: FormData) {
  const supplied = form.get("password");
  const username = String(form.get("username") ?? "admin").trim().toLowerCase();
  const credential = typeof supplied === "string" && (username === "admin" ? await verifyPassword(supplied) : await staffLogin(username,supplied));
  if (!credential) {
    redirect("/admin?error=1");
  }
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
