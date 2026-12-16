"use server";

import { redirect } from "next/navigation";
import { isAdmin } from "../session";
import { writeStaff, disableStaff, deleteStaff } from "./staff";
import { actionLabels, menuLabels, legacyStaffId, roleNames, type AccessKey, type AccessOverrides, type Role } from "../repairs/permissions";

export async function deleteStaffAccount(username: string) {
  if (!await isAdmin()) redirect("/admin");
  if (typeof username !== "string" || !username.trim() || username.trim().toLowerCase() === "admin") {
    redirect("/admin?view=accounts&result=invalidDelete");
  }
  const deleted = await deleteStaff(username.trim().toLowerCase());
  redirect("/admin?view=accounts&result=" + (deleted ? "deleted" : "missing"));
}

export async function manageStaff(form: FormData) {
  if (!await isAdmin()) redirect("/admin");
  const username = String(form.get("username") ?? "").trim().toLowerCase();
  const previous = String(form.get("previous") ?? "").trim().toLowerCase();
  const name = String(form.get("displayName") ?? "").trim();
  const roles = [...new Set(form.getAll("roles").map(String))] as Role[];
  const password = String(form.get("password") ?? "");
  const action = String(form.get("intent"));
  const access: AccessOverrides = {};
  const hasAccessFields = form.has("accessSettings");
  let validAccess = true;
  if (hasAccessFields) {
    for (const key of Object.keys({...menuLabels,...actionLabels}) as AccessKey[]) {
      const value = form.get("access." + key);
      if (value === "allow" || value === "deny") access[key] = value === "allow";
      else if (value !== "inherit") validAccess = false;
    }
  }
  let result = "invalid";
  const validUsername = /^[a-z0-9][a-z0-9_.-]{1,39}$/.test(username);
  const validEmail = username.length <= 254 && /^[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(username);
  if ((validUsername || validEmail) && username !== "admin") {
    if (action === "disable" && previous && previous !== "admin") {
      await disableStaff(previous); result = "saved";
    } else if (!legacyStaffId(username) && name && name.length <= 100 &&
      ((action === "create" && !previous) || (action === "save" && previous)) &&
      validAccess && roles.length && roles.every(role => Object.hasOwn(roleNames,role)) &&
      password.length <= 256 && (!password || (password.length >= 8 && /\p{L}/u.test(password)))) {
      result = await writeStaff(username,name,roles,password,previous,hasAccessFields ? access : undefined) ? "saved" : "conflict";
    }
  }
  const params = new URLSearchParams({ view: "accounts", result });
  if (result !== "saved") params.set("edit", previous || "+");
  redirect("/admin?" + params);
}
