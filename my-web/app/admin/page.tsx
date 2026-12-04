import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import Image from "next/image";
import { RepairWorkspace } from "./repairs/workspace";
import { login } from "./actions";
import { currentOperator } from "./session";
import { AccountsPanel } from "./accounts/panel";
import { AdminShell } from "./shell";
import { listJobs } from "./repairs/store";
import { ManagerOverview } from "./repairs/manager-overview";
import { canEditQuotation, canViewBilling, canViewOverview, roleNames } from "./repairs/permissions";

export const metadata: Metadata = {
  title: "ระบบติดตามงานซ่อม | My Lab Scale",
  robots: { index: false, follow: false },
};

async function AdminPanel({ searchParams }: PageProps<"/admin">) {
  const actor = await currentOperator();
  if (!actor) {
    const { error } = await searchParams;
    return (
      <div className="staff-login">
        <section className="login-intro" aria-labelledby="login-intro-title">
          <div>
            <h2 id="login-intro-title">ระบบติดตามงานซ่อมและสอบเทียบ</h2>
            <p>ทุกเครื่องที่รับเข้ามาอยู่ในที่เดียว เห็นว่าค้างอยู่ขั้นไหน ใครดูแล และลูกค้าเช็กสถานะเองได้ด้วยเลข Job</p>
            <div className="login-progress" aria-hidden="true">
              {Array.from({ length: 9 }, (_, step) => <span key={step} />)}
            </div>
            <p className="login-progress-caption">ตัวอย่างขั้นตอน 7 จาก 9 · ส่งมอบเครื่อง</p>
          </div>
        </section>
        <section className="login-pane">
          <div className="login-content">
            <Image src="/logo.png" alt="My Lab Scale" width={104} height={40} />
            <h1>เข้าสู่ระบบสำหรับพนักงาน</h1>
            <p>ใช้อีเมลหรือชื่อผู้ใช้และรหัสผ่านที่ผู้ดูแลระบบสร้างให้</p>
            <form action={login} className="login-form">
              <label htmlFor="username">อีเมลหรือชื่อผู้ใช้</label>
              <input id="username" name="username" placeholder="Account" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
              <label htmlFor="password">รหัสผ่าน</label>
              <input id="password" name="password" type="password" placeholder="••••••••" autoComplete="current-password" required />
              {error === "1" && <p role="alert">ข้อมูลเข้าสู่ระบบไม่ถูกต้อง หรือบัญชียังไม่เปิดใช้งาน</p>}
              <button className="button" type="submit">เข้าสู่ระบบ</button>
            </form>
            <p>ลืมรหัสผ่าน ติดต่อผู้ดูแลระบบของบริษัทเพื่อรีเซ็ต</p>
          </div>
        </section>
      </div>
    );
  }
  const { job, view, result, edit, queue } = await searchParams;
  if (!actor.owner && (view === "accounts" || view === "review")) redirect("/admin");
  const overview = view === "overview" || (!view && !queue && !job && actor.roles.includes("manager"));
  if (overview && !canViewOverview(actor)) redirect("/admin");
  if (queue === "billing" && !canViewBilling(actor)) redirect("/admin");
  if (queue === "quotation" && !canEditQuotation(actor)) redirect("/admin");
  const jobs = await listJobs();
  const selected = typeof job === "string" ? job : undefined;
  const filter = queue === "mine" || queue === "waiting" || queue === "closed" || queue === "billing" || queue === "quotation"
    ? queue : queue === "all" || actor.owner ? "all" : "mine";
  const section = selected && filter !== "billing" && filter !== "quotation" ? "job" : filter;
  return <AdminShell actor={actor} jobs={jobs} section={overview ? "overview" : view === "accounts" || view === "profile" ? view : section}>
    {overview ? <ManagerOverview jobs={jobs} /> : view === "accounts" ? <AccountsPanel result={typeof result === "string" ? result : undefined} edit={typeof edit === "string" ? edit : undefined} />
      : view === "profile" ? <section className="accounts-page">
        <header className="accounts-head"><h1>บัญชีของฉัน</h1></header>
        <dl className="account-editor profile-details">
          <div><dt>ชื่อแสดง</dt><dd>{actor.displayName || actor.username}</dd></div>
          <div><dt>อีเมลหรือชื่อผู้ใช้</dt><dd>{actor.username}</dd></div>
          <div><dt>สิทธิ์</dt><dd>{actor.owner ? "ผู้ดูแลระบบ" : actor.roles.map(role => roleNames[role]).join(" / ")}</dd></div>
        </dl>
      </section> : <RepairWorkspace actor={actor} jobs={jobs} filter={filter} selected={selected} editIntake={view === "editJob"} customerReview={view === "review" && actor.owner} />}
  </AdminShell>;
}

export default function AdminPage(props: PageProps<"/admin">) {
  return <main className="admin-page">
    <Suspense fallback={<p className="admin-loading">กำลังตรวจสอบสิทธิ์…</p>}><AdminPanel {...props} /></Suspense>
  </main>;
}
