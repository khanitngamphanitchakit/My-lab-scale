"use server";

import { redirect } from "next/navigation";
import { adminSession } from "./session";
import { verifyPassword } from "../../lib/admin-db.mjs";

export async function login(form: FormData) {
  const supplied = form.get("password");
  const credential = typeof supplied === "string" && await verifyPassword(supplied);
  if (!credential) {
    redirect("/admin?error=1");
  }
  const session = await adminSession();
  session.credential = credential;
  await session.save();
  redirect("/admin");
}

export async function logout() {
  const session = await adminSession();
  session.destroy();
  redirect("/admin");
}
