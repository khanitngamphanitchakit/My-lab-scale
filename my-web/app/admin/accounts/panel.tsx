import Link from "next/link";
import { listStaff } from "./staff";
import { manageStaff } from "./actions";
import { roleNames, type Role } from "../repairs/permissions";
import "../repairs/workspace.css";

type Account = Awaited<ReturnType<typeof listStaff>>[number];

function Fields({ account }: {account?: Account}) {
  const shared = !!account && Object.hasOwn(roleNames,account.username);
  const keepId = !!account && !shared;
  return <form action={manageStaff} className="repair-form staff-fields"><fieldset>
    {account && <input type="hidden" name="previous" value={account.username} />}
    <label>ชื่อพนักงาน<input name="displayName" required maxLength={100} defaultValue={account?.displayName} /></label>
    <label>รหัสพนักงาน / ชื่อผู้ใช้<input name="username" required placeholder="เช่น emp001" maxLength={40}
      autoCapitalize="none" readOnly={keepId} defaultValue={keepId ? account.username : ""} /></label>
    <label>{account?.active && !shared ? "รหัสผ่านใหม่ (เว้นว่างเพื่อใช้รหัสเดิม)" : "ตั้งรหัสผ่านส่วนตัว (อย่างน้อย 8 ตัวอักษร)"}
      <input type="password" name="password" minLength={8} maxLength={256} autoComplete="new-password" required={!account?.active || shared} /></label>
    <fieldset className="staff-roles"><legend>หน้าที่ของพนักงาน</legend>
      {Object.entries(roleNames).map(([id,label]) => <label key={id}><input type="checkbox" name="roles" value={id}
        defaultChecked={account?.roles.includes(id as Role)} /> {label}</label>)}</fieldset>
    <div className="job-actions"><button name="intent" value={account ? "save" : "create"} className="button">
      {shared ? "เปลี่ยนเป็นบัญชีพนักงาน" : account ? "บันทึกบัญชี" : "สร้างบัญชี"}</button>
      {account?.active && <button formNoValidate name="intent" value="disable" className="repair-link">ระงับการใช้งาน</button>}
    </div></fieldset></form>;
}

export async function AccountsPanel({result}: {result?: string}) {
  const staff = await listStaff();
  return <section className="repair-work"><Link className="repair-back" href="/admin">กลับไปรายการงานซ่อม</Link>
    <h1>บัญชีพนักงาน</h1>
    {result && <p role="status">{result === "saved" ? "บันทึกบัญชีแล้ว" : result === "conflict" ? "รหัสพนักงานซ้ำ หรือบัญชีนี้ต้องตั้งรหัสผ่านใหม่" : "กรอกชื่อและรหัสพนักงาน (ตัวอักษรอังกฤษหรือตัวเลข 2–40 ตัว ใช้จุด ขีด หรือขีดล่างได้) เลือกหน้าที่ และตั้งรหัสผ่านอย่างน้อย 8 ตัวอักษร"}</p>}
    <div className="job-columns"><section className="repair-card"><h2>เพิ่มบัญชีรายบุคคล</h2><Fields /></section>
      <section className="repair-card"><h2>บัญชีที่มีอยู่</h2>
        {staff.length === 0 && <p>ยังไม่มีบัญชีพนักงาน</p>}
        {staff.map(account => <details className="job-reference" key={account.username}><summary>
          {account.displayName ? account.displayName + " · " : ""}{account.username} · {Object.hasOwn(roleNames,account.username)
            ? "รอเปลี่ยนเป็นบัญชีรายบุคคล" : account.active ? "ใช้งาน" : "ระงับการใช้งาน"}
        </summary><Fields account={account}/></details>)}
      </section></div>
  </section>;
}
