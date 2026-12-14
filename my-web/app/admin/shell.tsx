import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "./actions";
import { PendingSubmit } from "./pending-submit";
import { ShellMenu } from "./shell-menu";
import { canSet, canManageIntake, canViewOverview, canViewReceiving, hasAccess, hasOrderButton, canOpenBillQueue, canOpenDeliverQueue, canOpenNotifyQueue, matchesQueue, menuLabels, roleNames, type Operator, type QueueFilter } from "./repairs/permissions";
import type { RepairJob } from "./repairs/store";
import "./shell.css";
import "./buttons.css";
import "./motion.css";
import { Toaster } from "./toast";

const queues: { id: Exclude<QueueFilter, "notify" | "deliver" | "bill">; label: string }[] = [
  { id: "mine", label: "หน้าที่ของฉัน" },
  { id: "all", label: "งานทั้งหมด" },
  { id: "billing", label: menuLabels.billing },
  { id: "handover", label: menuLabels.handover },
  { id: "closed", label: "ปิดแล้ว" },
];

export function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}

export function AdminShell({ actor, jobs, section, children }: {
  actor: Operator; jobs: RepairJob[]; section: QueueFilter | "job" | "accounts" | "profile" | "overview" | "dashboard" | "stock" | "orders" | "receiving"; children: ReactNode;
}) {
  const roleLabel = actor.owner ? "ผู้ดูแลระบบ" : actor.roles.map(role => roleNames[role]).join(" / ") || "พนักงาน";

  return <div className="admin-shell">
    <aside className="shell-side">
      <Link href="/admin" className="shell-brand" aria-label="My Lab Scale · งานซ่อม">
        <Image src="/logo.png" alt="My Lab Scale" width={92} height={36} />
      </Link>
      <ShellMenu>
      {canSet(actor, "รับเครื่องแล้ว") && <Link href="/admin?job=new" className="shell-create create-intake">รับเครื่องใหม่</Link>}
      {hasAccess(actor,"analysis") && <Link href="/admin?queue=analysis" className="shell-create create-analysis" aria-current={section === "analysis" ? "page" : undefined}>วิเคราะห์อาการ</Link>}
      {hasAccess(actor,"quotation") && <Link href="/admin?queue=quotation" className="shell-create create-quotation" aria-current={section === "quotation" ? "page" : undefined}>ออกใบเสนอราคา</Link>}
      {hasAccess(actor,"parts") && <Link href="/admin?queue=parts" className="shell-create create-parts" aria-current={section === "parts" ? "page" : undefined}>ขอเบิกอะไหล่</Link>}
      {canOpenNotifyQueue(actor) && <Link href="/admin?queue=notify" className="shell-create create-notify" aria-current={section === "notify" ? "page" : undefined}>แจ้งซ่อมเสร็จ</Link>}
      {canOpenDeliverQueue(actor) && <Link href="/admin?queue=deliver" className="shell-create create-deliver" aria-current={section === "deliver" ? "page" : undefined}>ส่งมอบเครื่อง</Link>}
      {canOpenBillQueue(actor) && <Link href="/admin?queue=bill" className="shell-create create-bill" aria-current={section === "bill" ? "page" : undefined}>วางบิล</Link>}
      {hasAccess(actor,"stock") && <Link href="/admin?view=stock" className="shell-create create-stock" aria-current={section === "stock" ? "page" : undefined}>สต็อกอะไหล่</Link>}
      {hasOrderButton(actor) && <Link href="/admin?view=stock&tab=orders" className="shell-create create-orders" aria-current={section === "orders" ? "page" : undefined}>สั่งซื้ออะไหล่</Link>}
      {canViewReceiving(actor) && <Link href="/admin?view=receiving" className="shell-create create-receiving" aria-current={section === "receiving" ? "page" : undefined}>อะไหล่ที่รอรับ</Link>}
      <nav className="shell-queues" aria-label="คิวงานซ่อม">
        {hasAccess(actor,"dashboard") && <Link href="/admin?view=dashboard" aria-current={section === "dashboard" ? "page" : undefined}>แดชบอร์ด</Link>}
        {canViewOverview(actor) && <Link href="/admin?view=overview" aria-current={section === "overview" ? "page" : undefined}>ภาพรวมงานซ่อม</Link>}
        {queues.filter(({ id }) => hasAccess(actor,id)).map(({ id, label }) => <Link key={id} href={`/admin?queue=${id}`} aria-current={id === section ? "page" : undefined}>
          <span>{id === "all" && canManageIntake(actor) ? "จัดการใบงานทั้งหมด" : label}</span><span>{jobs.filter(job => matchesQueue(actor, job.status, id, job.quotationStatus)).length}</span>
        </Link>)}
      </nav>
      <nav aria-label="บัญชี">
        {hasAccess(actor,"accounts") && <Link href="/admin?view=accounts" aria-current={section === "accounts" ? "page" : undefined}>{actor.owner ? "จัดการพนักงาน" : "รายชื่อพนักงาน"}</Link>}
        {hasAccess(actor,"profile") && <Link href="/admin?view=profile" aria-current={section === "profile" ? "page" : undefined}>บัญชีของฉัน</Link>}
      </nav>
      <div className="shell-user">
        <span className="shell-who"><strong>{actor.displayName || actor.username}</strong><small>{roleLabel}</small></span>
        <form action={logout}><PendingSubmit type="submit" title="ออกจากระบบ" aria-label="ออกจากระบบ">
          <Icon d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9" size={16} />
        </PendingSubmit></form>
      </div>
      </ShellMenu>
    </aside>
    <div className="shell-content">{children}</div>
    <Toaster />
  </div>;
}
