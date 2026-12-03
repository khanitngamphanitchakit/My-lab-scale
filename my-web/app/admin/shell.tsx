import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "./actions";
import { canSet, roleNames, type Operator } from "./repairs/permissions";
import "./shell.css";

export type Crumb = { label: string; href?: string };
type Section = "repairs" | "new" | "accounts";

const paths = {
  repairs: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2m-6 7h6m-6 4h4",
  new: "M12 5v14m-7-7h14",
  accounts: "M17 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1m18 0v-1a4 4 0 0 0-3-3.87M14 4.13a4 4 0 0 1 0 7.75M10 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  user: "M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1m12-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9",
  logo: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
};

export function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}

export function AdminShell({ actor, section, trail, children }: {
  actor: Operator; section: Section; trail: Crumb[]; children: ReactNode;
}) {
  const roleLabel = actor.owner ? "ผู้ดูแลระบบ" : actor.roles.map(r => roleNames[r]).join(" / ") || "พนักงาน";
  const nav = [
    { id: "repairs" as const, label: "งานซ่อม", href: "/admin", show: true },
    { id: "new" as const, label: "เปิดใบงานซ่อม", href: "/admin?job=new", show: canSet(actor, "รับเครื่องแล้ว") },
    { id: "accounts" as const, label: "บัญชีพนักงาน", href: "/admin?view=accounts", show: actor.owner },
  ];
  return <div className="admin-shell">
    <aside className="shell-side">
      <Link href="/admin" className="shell-brand">
        <span className="shell-logo"><Icon d={paths.logo} size={20} /></span>
        <span><strong>RepairDesk</strong><small>ระบบจัดการงานซ่อม</small></span>
      </Link>
      <nav aria-label="เมนูผู้ดูแล">
        <p className="shell-label">พื้นที่ทำงาน</p>
        {nav.filter(item => item.show).map(item => <Link key={item.id} href={item.href}
          aria-current={item.id === section ? "page" : undefined}>
          <Icon d={paths[item.id]} />{item.label}
        </Link>)}
      </nav>
      <div className="shell-user">
        <span className="shell-avatar"><Icon d={paths.user} size={16} /></span>
        <span className="shell-who"><strong>{actor.displayName || actor.username}</strong><small>{roleLabel}</small></span>
        <form action={logout}><button type="submit" title="ออกจากระบบ" aria-label="ออกจากระบบ"><Icon d={paths.logout} size={16} /></button></form>
      </div>
    </aside>
    <div className="shell-main">
      <header className="shell-top">
        <nav aria-label="ตำแหน่งหน้า" className="shell-crumbs"><ol>
          {trail.map((crumb, i) => <li key={crumb.label}>
            {crumb.href && i < trail.length - 1 ? <Link href={crumb.href}>{crumb.label}</Link>
              : <span aria-current={i === trail.length - 1 ? "page" : undefined}>{crumb.label}</span>}
          </li>)}
        </ol></nav>
        <span className="shell-mode">{actor.owner ? "โหมดผู้ดูแลระบบ" : "โหมดพนักงาน"}</span>
      </header>
      <div className="shell-content">{children}</div>
    </div>
  </div>;
}
