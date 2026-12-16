import Link from "next/link";
import { listStaff } from "./staff";
import { manageStaff } from "./actions";
import { legacyStaffId, roleNames } from "../repairs/permissions";
import { AccessFields } from "./access-fields";
import { DeleteAccount } from "./delete-account";
import { RowMenu } from "../row-menu";
import { PendingSubmit } from "../pending-submit";
import "../repairs/workspace.css";

type Account = Awaited<ReturnType<typeof listStaff>>[number];
const feedback: Record<string, string> = {
  saved: "บันทึกบัญชีแล้ว",
  deleted: "ลบบัญชีพนักงานแล้ว",
  missing: "ไม่พบบัญชีพนักงานนี้ในระบบ",
  invalidDelete: "ไม่สามารถลบบัญชีนี้ได้",
  conflict: "ชื่อผู้ใช้ซ้ำ หรือบัญชีนี้ต้องตั้งรหัสผ่านใหม่",
  invalid: "ตรวจสอบชื่อพนักงาน ชื่อผู้ใช้ (อังกฤษหรือตัวเลข) แผนก และรหัสผ่าน (อย่างน้อย 8 ตัว และมีตัวอักษรอย่างน้อย 1 ตัว)",
};

function Fields({ account }: {account?: Account}) {
  const shared = !!account && legacyStaffId(account.username);
  const keepId = !!account && !shared;
  return <form action={manageStaff} className="repair-form staff-fields"><fieldset>
    {account && <input type="hidden" name="previous" value={account.username} />}
    <label>ชื่อพนักงาน<input name="displayName" required maxLength={100} defaultValue={account?.displayName} /></label>
    <label>ชื่อผู้ใช้ (ตัวอักษรอังกฤษหรือตัวเลข)<input name="username" required placeholder="เช่น cs.02" maxLength={40}
      pattern="[A-Za-z0-9][A-Za-z0-9_.\-]{1,39}" title="ใช้ตัวอักษรอังกฤษ ตัวเลข จุด ขีด หรือขีดล่าง 2–40 ตัว ขึ้นต้นด้วยตัวอักษรหรือตัวเลข"
      autoCapitalize="none" readOnly={keepId} defaultValue={keepId ? account.username : ""} /></label>
    <label>{account?.active && !shared ? "รหัสผ่านใหม่ (อย่างน้อย 8 ตัว และมีตัวอักษร เว้นว่างเพื่อใช้รหัสเดิม)" : "ตั้งรหัสผ่านส่วนตัว (อย่างน้อย 8 ตัว และมีตัวอักษร)"}
      <input type="password" name="password" minLength={8} maxLength={256} pattern=".*\p{L}.*" title="ต้องมีตัวอักษรอย่างน้อย 1 ตัว ใช้ตัวเลขล้วนไม่ได้" autoComplete="new-password" required={!account?.active || shared} /></label>
    <AccessFields initialRoles={account?.roles ?? []} access={account?.access ?? {}} />
    <div className="job-actions"><PendingSubmit name="intent" value={account ? "save" : "create"} className="button" pendingText="กำลังบันทึก…">
      {shared ? "เปลี่ยนเป็นบัญชีพนักงาน" : account ? "บันทึกบัญชี" : "สร้างบัญชี"}</PendingSubmit>
      {account?.active && <PendingSubmit formNoValidate name="intent" value="disable" className="repair-link" pendingText="กำลังระงับ…">ระงับการใช้งาน</PendingSubmit>}
    </div></fieldset></form>;
}

export async function AccountsPanel({ result, edit, editable }: { result?: string; edit?: string; editable: boolean }) {
  const staff = await listStaff();
  const selected = staff.find(account => account.username === edit);
  const creating = edit === "+";
  return <section className="accounts-page">
    <header className="accounts-head">
      <div><h1>{editable ? "จัดการพนักงาน" : "รายชื่อพนักงาน"}</h1>{editable && <p>เพิ่มบัญชี กำหนดแผนก และเลือกสิทธิ์เมนูและปุ่มของแต่ละคน</p>}</div>
      {editable && <Link className="button" href="/admin?view=accounts&edit=%2B#staff-editor">+ เพิ่มพนักงาน</Link>}
    </header>
    {result && Object.hasOwn(feedback,result) && <p className="account-feedback" role="status">{feedback[result]}</p>}
    <div className="staff-table"><table>
      <thead><tr><th scope="col">ชื่อแสดง</th><th scope="col">ชื่อผู้ใช้</th><th scope="col">แผนก</th>
        <th scope="col">สิทธิ์</th><th scope="col">สถานะ</th><th scope="col"><span className="sr-only">จัดการบัญชี</span></th></tr></thead>
      <tbody>
        <tr><th scope="row">ผู้ดูแลระบบ</th><td>admin</td><td>—</td><td>Admin</td>
          <td><span className="staff-chip">ใช้งานอยู่</span></td><td /></tr>
        {staff.map(account => <tr key={account.username}>
          <th scope="row">{account.displayName || account.username}</th>
          <td>{account.username}</td>
          <td><div className="staff-departments">{account.roles.length ? account.roles.map(role => <span className="staff-chip" key={role}>{roleNames[role]}</span>) : "ยังไม่ระบุแผนก"}</div></td>
          <td>{Object.keys(account.access).length ? "กำหนดรายบุคคล" : "ตามแผนก"}</td>
          <td><span className={account.active ? "staff-chip" : "staff-chip inactive"}>{account.active ? "ใช้งานอยู่" : "ปิดใช้งาน"}</span></td>
          <td>{editable && <RowMenu label={`ตัวเลือกบัญชี ${account.displayName || account.username}`}
            editHref={`/admin?view=accounts&edit=${encodeURIComponent(account.username)}#staff-editor`}>
            <DeleteAccount username={account.username} />
          </RowMenu>}</td>
        </tr>)}
      </tbody>
    </table></div>
    <p className="accounts-note">บัญชีที่ปิดใช้งานแล้วยังมีชื่อในประวัติของ Job เดิม และเข้าสู่ระบบไม่ได้</p>
    {editable && (creating || selected) && <section className="account-editor" id="staff-editor">
      <div className="accounts-head"><h2>{creating ? "เพิ่มพนักงาน" : "แก้ไขบัญชีพนักงาน"}</h2>
        <Link className="staff-edit-link" href="/admin?view=accounts">ปิดฟอร์ม</Link></div>
      <Fields key={edit} account={selected} />
    </section>}
  </section>;
}
