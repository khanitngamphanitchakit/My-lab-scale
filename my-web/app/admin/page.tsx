import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import Image from "next/image";
import { RepairWorkspace } from "./repairs/workspace";
import { login } from "./actions";
import { PendingSubmit } from "./pending-submit";
import { currentOperator } from "./session";
import { AccountsPanel } from "./accounts/panel";
import { AdminShell } from "./shell";
import { listJobs, readDashboard, readStageHistory } from "./repairs/store";
import { jobTimings } from "./repairs/dashboard-model";
import { Dashboard } from "./repairs/dashboard";
import { parseRange } from "./repairs/dashboard-model";
import { ManagerOverview } from "./repairs/manager-overview";
import { PartRequests, StockView, type StockTab } from "./stock/view";
import { ReceivingView } from "./stock/receiving";
import { countPendingRequests, requestsInMine } from "./stock/store";
import { canOpenBillQueue, canOpenDeliverQueue, canOpenNotifyQueue, canViewOverview, canViewReceiving, hasAccess, roleNames, worksFromRequests, type QueueFilter } from "./repairs/permissions";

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
          <Image className="login-intro-photo" src="/lab-microscope.webp" alt="" fill sizes="(max-width: 700px) 120vw, 1400px" loading="eager" fetchPriority="high" />
          <div>
            <h2 id="login-intro-title">ติดตามงานซ่อมและสอบเทียบ <span>ทุกขั้นในที่เดียว</span></h2>
            <p>ทุกแผนกเห็นงานที่รอตัวเอง และส่งต่องานถึงกันได้ในระบบเดียว</p>
            {/* The photo's free licence asks for this line; remove it only with a Premium licence. */}
            <p className="login-intro-credit"><a href="https://www.magnific.com" target="_blank" rel="noreferrer">Designed by Magnific</a></p>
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
              {error === "locked" && <p role="alert">ใส่ข้อมูลผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่</p>}
              <PendingSubmit className="button" type="submit" pendingText="กำลังเข้าสู่ระบบ…">เข้าสู่ระบบ</PendingSubmit>
            </form>
            <p>ลืมรหัสผ่าน ติดต่อผู้ดูแลระบบของบริษัทเพื่อรีเซ็ต</p>
          </div>
        </section>
      </div>
    );
  }
  const { job, view, result, edit, queue, tab, part, order: orderFor, po, add, range } = await searchParams;
  if ((view === "accounts" || view === "review") && !hasAccess(actor,view)) redirect("/admin");
  // Purchasing-only accounts: their menu counts the part requests waiting, on every page.
  const requestsOnly = worksFromRequests(actor);
  const waiting = () => requestsOnly ? countPendingRequests() : undefined;
  const home = !view && !queue && !job;
  const order: Exclude<QueueFilter, "notify" | "deliver" | "bill">[] = actor.owner ? ["all","mine"] : ["mine","all","quotation","billing","closed"];
  const firstQueue = order.find(key => hasAccess(actor,key));
  const overview = view === "overview" || (home && canViewOverview(actor) && (actor.roles.includes("manager") || !firstQueue));
  if (overview && !canViewOverview(actor)) redirect("/admin");
  if (view === "profile" && !hasAccess(actor,"profile")) redirect("/admin");
  if (view === "receiving") {
    if (!canViewReceiving(actor)) redirect("/admin");
    const [jobs, waitingRequests] = await Promise.all([listJobs(), waiting()]);
    return <AdminShell actor={actor} jobs={jobs} waitingRequests={waitingRequests} section="receiving">
      <ReceivingView actor={actor} orderId={orderFor === undefined ? undefined : Number(orderFor)}
        po={typeof po === "string" && /^\d+$/.test(po) ? Number(po) : undefined} />
    </AdminShell>;
  }
  if (view === "stock") {
    if (!hasAccess(actor,"stock")) redirect("/admin");
    const stockTab: StockTab = tab === "requests" || tab === "orders" || tab === "new" ? tab : "list";
    const [jobs, waitingRequests] = await Promise.all([listJobs(), waiting()]);
    return <AdminShell actor={actor} jobs={jobs} waitingRequests={waitingRequests} section={stockTab === "orders" ? "orders" : "stock"}>
      <StockView actor={actor} tab={stockTab} code={typeof part === "string" ? part : undefined} orderFor={typeof orderFor === "string" ? orderFor : undefined} po={typeof po === "string" ? po : undefined} add={typeof add === "string" ? add.slice(0, 200) : undefined} />
    </AdminShell>;
  }
  const dashboard = view === "dashboard";
  if (dashboard && !hasAccess(actor,"dashboard")) redirect("/admin");
  if ((queue === "all" || queue === "mine" || queue === "closed" || queue === "billing" || queue === "handover" || queue === "quotation" || queue === "analysis" || queue === "parts") && !hasAccess(actor,queue)) redirect("/admin");
  if ((queue === "notify" && !canOpenNotifyQueue(actor)) || (queue === "deliver" && !canOpenDeliverQueue(actor)) || (queue === "bill" && !canOpenBillQueue(actor))) redirect("/admin");
  if (home && !overview && !firstQueue) {
    if (hasAccess(actor,"intake")) redirect("/admin?job=new");
    if (hasAccess(actor,"profile")) redirect("/admin?view=profile");
    if (hasAccess(actor,"accounts")) redirect("/admin?view=accounts");
  }
  const selected = typeof job === "string" ? job : undefined;
  const filter = queue === "mine" || queue === "closed" || queue === "billing" || queue === "handover" || queue === "quotation" || queue === "analysis" || queue === "parts" || queue === "all" || queue === "notify" || queue === "deliver" || queue === "bill"
    ? queue : selected ? "all" : firstQueue ?? "mine";
  const section = selected && filter !== "billing" && filter !== "quotation" && filter !== "analysis" && filter !== "parts" ? "job" : filter;
  const showRequests = !selected && filter === "mine" && requestsInMine(actor);
  // Independent reads: run them together instead of waiting on each in turn.
  // The queue and job pages show how long each job has been in its stage.
  const workPage = !dashboard && !overview && view !== "accounts" && view !== "profile";
  const [jobs, dashboardData, pendingCount, stageHistory] = await Promise.all([
    listJobs(),
    dashboard || overview ? readDashboard() : null,
    showRequests || requestsOnly ? countPendingRequests() : 0,
    workPage ? readStageHistory() : null,
  ]);
  const timings = stageHistory ? jobTimings(jobs, stageHistory.history, stageHistory.now) : {};
  const requests = showRequests ? {
    count: pendingCount, only: requestsOnly,
    content: tab === "requests" || requestsOnly ? <PartRequests actor={actor} /> : undefined,
  } : undefined;
  const waitingRequests = requestsOnly ? pendingCount : undefined;
  return <AdminShell actor={actor} jobs={jobs} waitingRequests={waitingRequests} section={overview ? "overview" : dashboardData ? "dashboard" : view === "accounts" || view === "profile" ? view : section}>
    {overview && dashboardData ? <ManagerOverview jobs={jobs} data={dashboardData} showAll={hasAccess(actor,"all")} /> : dashboardData ? <Dashboard actor={actor} jobs={jobs} data={dashboardData} range={parseRange(range)} /> : view === "accounts" ? <AccountsPanel editable={actor.owner} result={typeof result === "string" ? result : undefined} edit={typeof edit === "string" ? edit : undefined} />
      : view === "profile" ? <section className="accounts-page">
        <header className="accounts-head"><h1>บัญชีของฉัน</h1></header>
        <dl className="account-editor profile-details">
          <div><dt>ชื่อแสดง</dt><dd>{actor.displayName || actor.username}</dd></div>
          <div><dt>อีเมลหรือชื่อผู้ใช้</dt><dd>{actor.username}</dd></div>
          <div><dt>สิทธิ์</dt><dd>{actor.owner ? "ผู้ดูแลระบบ" : actor.roles.map(role => roleNames[role]).join(" / ") || "ยังไม่ระบุแผนก"}</dd></div>
        </dl>
      </section> : !firstQueue && !selected ? <p className="surface">บัญชีนี้ยังไม่มีเมนูงานที่ได้รับอนุญาต</p>
      : <RepairWorkspace actor={actor} jobs={jobs} filter={filter} selected={selected} editIntake={view === "editJob"} customerReview={view === "review"} requests={requests} waitingRequests={waitingRequests} timings={timings} />}
  </AdminShell>;
}

export default function AdminPage(props: PageProps<"/admin">) {
  return <main className="admin-page">
    <Suspense fallback={<div className="admin-skeleton" aria-busy="true">
      <aside /><div><i /><i /><i /><p className="admin-skeleton-text" role="status">กำลังตรวจสอบสิทธิ์…</p></div>
    </div>}><AdminPanel {...props} /></Suspense>
  </main>;
}
