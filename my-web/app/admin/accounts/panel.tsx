import Link from "next/link";
import { listStaff } from "./staff";
import { manageStaff } from "./actions";
import { roleNames, type Role } from "../repairs/permissions";
import "../repairs/workspace.css";

function Fields({ account }: {account?: {username:string; roles:Role[]; active:boolean}}) {
  return <form action={manageStaff} className="repair-form staff-fields"><fieldset>
    {account ? <input type="hidden" name="username" value={account.username} /> :
      <label>ชื่อผู้ใช้<input name="username" required placeholder="เช่น somchai" maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9_.\-]{1,39}" /></label>}
    <label>{account?.active ? "รหัสผ่านใหม่ (เว้นว่างเพื่อใช้รหัสเดิม)" : "ตั้งรหัสผ่านเพื่อเปิดใช้งาน"}
      <input type="password" name="password" minLength={8} maxLength={256} autoComplete="new-password" required={!account?.active} /></label>
    <fieldset className="staff-roles"><legend>บทบาทที่รับผิดชอบ</legend>
      {Object.entries(roleNames).map(([id,label]) => <label key={id}><input type="checkbox" name="roles" value={id}
        defaultChecked={account?.roles.includes(id as Role)} /> {label}</label>)}</fieldset>
    <div className="job-actions"><button name="intent" value={account ? "save" : "create"} className="button">{account ? "บันทึกบัญชี" : "สร้างบัญชี"}</button>
      {account?.active && <button formNoValidate name="intent" value="disable" className="repair-link">ระงับการใช้งาน</button>}
    </div></fieldset></form>;
}

export async function AccountsPanel({result}: {result?: string}) {
  const staff = await listStaff();
  return <section className="repair-work"><Link className="repair-back" href="/admin">กลับไปรายการงานซ่อม</Link>
    <h1>บัญชีพนักงาน</h1>
    {result && <p role="status">{result === "saved" ? "บันทึกบัญชีแล้ว" : result === "conflict" ? "ชื่อผู้ใช้ซ้ำ หรือบัญชีนี้ต้องตั้งรหัสผ่านเพื่อเปิดใช้งาน" : "ตรวจชื่อผู้ใช้ เลือกอย่างน้อยหนึ่งบทบาท และตั้งรหัสผ่านอย่างน้อย 8 ตัวอักษร"}</p>}
    <div className="job-columns"><section className="repair-card"><h2>บัญชีที่มีอยู่</h2>
      {staff.map(account => <details className="job-reference" key={account.username}><summary>{account.username} · {account.active ? "ใช้งาน" : "ยังไม่เปิดใช้งาน"}</summary>
        <Fields account={account}/></details>)}</section>
      <section className="repair-card"><h2>เพิ่มบัญชีรายบุคคล</h2><Fields /></section></div>
  </section>;
}
