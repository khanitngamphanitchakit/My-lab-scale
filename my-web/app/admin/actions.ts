"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { adminSession } from "./session";

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function login(form: FormData) {
  const supplied = form.get("password");
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof supplied !== "string" || !timingSafeEqual(digest(supplied), digest(expected))) {
    redirect("/admin?error=1");
  }
  const session = await adminSession();
  session.admin = true;
  await session.save();
  redirect("/admin");
}

export async function logout() {
  const session = await adminSession();
  session.destroy();
  redirect("/admin");
}
