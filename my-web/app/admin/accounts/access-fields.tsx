"use client";

import { useState } from "react";
import { actionLabels, hasAccess, menuLabels, roleNames, type AccessKey, type AccessOverrides, type Role } from "../repairs/permissions";

export function AccessFields({initialRoles, access}: {initialRoles: Role[]; access: AccessOverrides}) {
  const [roles, setRoles] = useState(initialRoles);
  const department = {username:"", owner:false, roles};
  return <>
    <fieldset className="staff-roles"><legend>หน้าที่ของพนักงาน</legend>
      {(Object.keys(roleNames) as Role[]).map(role => <label key={role}>
        <input type="checkbox" name="roles" value={role} checked={roles.includes(role)}
          onChange={e=>setRoles(e.target.checked ? [...roles,role] : roles.filter(r=>r !== role))} /> {roleNames[role]}
      </label>)}
    </fieldset>
    <input type="hidden" name="accessSettings" value="1" />
    {([["สิทธิ์เมนู", menuLabels], ["สิทธิ์ปุ่มและการทำงาน", actionLabels]] as const).map(([title, labels]) =>
      <fieldset key={title} className="staff-access"><legend>{title}</legend>
        {Object.entries(labels).map(([id,label]) => {
          const key = id as AccessKey;
          const value = access[key];
          return <label key={key}>{label}
            <select name={"access." + key} defaultValue={value === undefined ? "inherit" : value ? "allow" : "deny"}>
              <option value="inherit">ตามแผนก · {hasAccess(department,key) ? "อนุญาต" : "ไม่อนุญาต"}</option>
              <option value="allow">อนุญาต</option><option value="deny">ไม่อนุญาต</option>
            </select>
          </label>;
        })}
      </fieldset>)}
  </>;
}
