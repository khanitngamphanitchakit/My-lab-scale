"use server";

import { redirect } from "next/navigation";
import { isAdmin } from "../session";
import { writeStaff, disableStaff } from "./staff";
import { roleNames, type Role } from "../repairs/permissions";

export async function manageStaff(form: FormData) {
  if (!await isAdmin()) redirect("/admin");
  const username = String(form.get("username") ?? "").trim().toLowerCase();
  const roles = [...new Set(form.getAll("roles").map(String))] as Role[];
  const password = String(form.get("password") ?? "");
  const action = String(form.get("intent"));
  let result = "invalid";
  if (/^[a-z0-9][a-z0-9_.-]{1,39}$/.test(username) && username !== "admin") {
    if (action === "disable") {
      await disableStaff(username); result = "saved";
    } else if (["create","save"].includes(action) && roles.length && roles.every(role => Object.hasOwn(roleNames,role)) &&
      password.length <= 256 && (!password || password.length >= 8)) {
      result = await writeStaff(username,roles,password,action === "create") ? "saved" : "conflict";
    }
  }
  redirect("/admin?view=accounts&result=" + result);
}
