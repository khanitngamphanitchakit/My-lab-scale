import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { RepairWorkspace } from "./repairs/workspace";
import { login } from "./actions";
import { currentOperator } from "./session";
import { AccountsPanel } from "./accounts/panel";
import { AdminShell, type Crumb } from "./shell";

export const metadata: Metadata = {
  title: "ผู้ดูแลระบบ · ",
  robots: { index: false, follow: false },
};

async function AdminPanel({ searchParams }: PageProps<"/admin">) {
  const actor = await currentOperator();
  if (!actor) {
    const { error } = await searchParams;
    return (
      <section className="panel">
        <h1>เข้าสู่ระบบพนักงาน</h1>
        <form action={login} className="login-form">
          <label htmlFor="username">รหัสพนักงาน / ชื่อผู้ใช้</label>
          <input id="username" name="username" autoComplete="username" autoCapitalize="none" required />
          <label htmlFor="password">รหัสผ่าน</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
          {error === "1" && <p role="alert">ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชียังไม่เปิดใช้งาน</p>}
          <button className="button" type="submit">เข้าสู่ระบบ</button>
        </form>
      </section>
    );
  }
  const { job, view, result } = await searchParams;
  if (!actor.owner && (view === "accounts" || view === "review")) redirect("/admin");
  if (view === "accounts" && actor.owner) return <AdminShell actor={actor} section="accounts" trail={[{ label: "บัญชีพนักงาน" }]}>
    <AccountsPanel result={typeof result === "string" ? result : undefined} />
  </AdminShell>;
  const selected = typeof job === "string" ? job : undefined;
  const trail: Crumb[] = [{ label: "งานซ่อม", href: "/admin" }];
  if (selected === "new") trail.push({ label: "เปิดใบงานซ่อม" });
  else if (selected) trail.push({ label: "รายละเอียดงานซ่อม" });
  return <AdminShell actor={actor} section={selected === "new" ? "new" : "repairs"} trail={trail}>
    <RepairWorkspace actor={actor} selected={selected} customerReview={view === "review" && actor.owner} />
  </AdminShell>;
}

export default function AdminPage(props: PageProps<"/admin">) {
  return <main className="container admin">
    <Suspense fallback={<p>กำลังตรวจสอบสิทธิ์…</p>}><AdminPanel {...props} /></Suspense>
  </main>;
}
