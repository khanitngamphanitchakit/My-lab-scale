import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import Image from "next/image";
import { RepairWorkspace } from "./repairs/workspace";
import { login } from "./actions";
import { currentOperator } from "./session";
import { AccountsPanel } from "./accounts/panel";
import { AdminShell } from "./shell";
import { listJobs, readDashboard } from "./repairs/store";
import { Dashboard } from "./repairs/dashboard";
import { ManagerOverview } from "./repairs/manager-overview";
import { readStock } from "./repairs/stock-store";
import { StockPanel } from "./repairs/stock-panel";
import { canViewOverview, hasAccess, roleNames, type QueueFilter } from "./repairs/permissions";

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
            <p></p>
            <p className="login-progress-caption"></p>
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
  if ((view === "accounts" || view === "review") && !hasAccess(actor,view)) redirect("/admin");
  const home = !view && !queue && !job;
  const order: QueueFilter[] = actor.owner ? ["all","mine"] : ["mine","all","quotation","billing","closed"];
  const firstQueue = order.find(key => hasAccess(actor,key));
  const overview = view === "overview" || (home && canViewOverview(actor) && (actor.roles.includes("manager") || !firstQueue));
  if (overview && !canViewOverview(actor)) redirect("/admin");
  if (view === "profile" && !hasAccess(actor,"profile")) redirect("/admin");
  const dashboard = view === "dashboard";
  if (dashboard && !hasAccess(actor,"dashboard")) redirect("/admin");
  if (view === "stock" && !hasAccess(actor,"stock")) redirect("/admin");
  if ((queue === "all" || queue === "mine" || queue === "closed" || queue === "billing" || queue === "quotation" || queue === "parts") && !hasAccess(actor,queue)) redirect("/admin");
  if (home && !overview && !firstQueue) {
    if (hasAccess(actor,"intake")) redirect("/admin?job=new");
    if (hasAccess(actor,"profile")) redirect("/admin?view=profile");
    if (hasAccess(actor,"accounts")) redirect("/admin?view=accounts");
  }
  const selected = typeof job === "string" ? job : undefined;
  const filter = queue === "mine" || queue === "closed" || queue === "billing" || queue === "quotation" || queue === "parts" || queue === "all"
    ? queue : selected ? "all" : firstQueue ?? "mine";
  const section = selected && filter !== "billing" && filter !== "quotation" && filter !== "parts" ? "job" : filter;
  const jobs = await listJobs();
  const dashboardData = dashboard ? await readDashboard() : null;
  const stock = view === "stock" ? await readStock() : null;
  return <AdminShell actor={actor} jobs={jobs} section={overview ? "overview" : dashboardData ? "dashboard" : stock ? "stock" : view === "accounts" || view === "profile" ? view : section}>
    {overview ? <ManagerOverview jobs={jobs} showAll={hasAccess(actor,"all")} /> : dashboardData ? <Dashboard actor={actor} jobs={jobs} data={dashboardData} /> : stock ? <section className="repair-work stock-page">
        <header className="page-head"><div><h1>สต็อกอะไหล่</h1><p>ยอดคงเหลือที่ช่างเห็นตอนขอเบิกอะไหล่ นำเข้าหรืออัปเดตจากไฟล์ Excel</p></div></header>
        <StockPanel stock={stock} />
      </section> : view === "accounts" ? <AccountsPanel editable={actor.owner} result={typeof result === "string" ? result : undefined} edit={typeof edit === "string" ? edit : undefined} />
      : view === "profile" ? <section className="accounts-page">
        <header className="accounts-head"><h1>บัญชีของฉัน</h1></header>
        <dl className="account-editor profile-details">
          <div><dt>ชื่อแสดง</dt><dd>{actor.displayName || actor.username}</dd></div>
          <div><dt>อีเมลหรือชื่อผู้ใช้</dt><dd>{actor.username}</dd></div>
          <div><dt>สิทธิ์</dt><dd>{actor.owner ? "ผู้ดูแลระบบ" : actor.roles.map(role => roleNames[role]).join(" / ") || "ยังไม่ระบุแผนก"}</dd></div>
        </dl>
      </section> : !firstQueue && !selected ? <p className="surface">บัญชีนี้ยังไม่มีเมนูงานที่ได้รับอนุญาต</p>
      : <RepairWorkspace actor={actor} jobs={jobs} filter={filter} selected={selected} editIntake={view === "editJob"} customerReview={view === "review"} />}
  </AdminShell>;
}

export default function AdminPage(props: PageProps<"/admin">) {
  return <main className="admin-page">
    <Suspense fallback={<p className="admin-loading">กำลังตรวจสอบสิทธิ์…</p>}><AdminPanel {...props} /></Suspense>
  </main>;
}
