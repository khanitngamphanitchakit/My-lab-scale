import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "./actions";
import { PendingSubmit } from "./pending-submit";
import { ShellMenu } from "./shell-menu";
import { roleNames, type Operator } from "./repairs/permissions";
import { isTabKey, shellMenu, type ShellKey } from "./shell-links";
import type { RepairJob } from "./repairs/store";
import "./shell.css";
import "./buttons.css";
import "./motion.css";
import { Toaster } from "./toast";

export function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}

export function AdminShell({ actor, jobs, waitingRequests, section, children }: {
  actor: Operator; jobs: RepairJob[]; waitingRequests?: number; section: ShellKey | "job"; children: ReactNode;
}) {
  const menu = shellMenu(actor, jobs, waitingRequests);
  const roleLabel = actor.owner ? "ผู้ดูแลระบบ" : actor.roles.map(role => roleNames[role]).join(" / ") || "พนักงาน";

  return <div className="admin-shell">
    <aside className="shell-side">
      <Link href="/admin" className="shell-brand" aria-label="My Lab Scale · งานซ่อม">
        <Image src="/logo.png" alt="My Lab Scale" width={92} height={36} />
      </Link>
      <ShellMenu>
      {menu.create && <Link href="/admin?job=new" className="shell-create create-intake">+ รับเครื่องใหม่</Link>}
      {menu.groups.map(group => <nav key={group.title} className="shell-group" aria-labelledby={`shell-group-${group.title}`}>
        <h2 id={`shell-group-${group.title}`}>{group.title}</h2>
        {group.links.map(link => <Link key={link.key} href={link.href} aria-current={link.key === (isTabKey(section) ? "mine" : section) ? "page" : undefined}>
          <span>{link.label}</span>{link.count !== undefined && <span className="shell-count">{link.count}</span>}
        </Link>)}
      </nav>)}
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
