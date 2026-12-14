import {
  canManageIntake, canOpenBillQueue, canRequestParts, inMyQueue, technicianQueueInMine, canOpenDeliverQueue, canOpenNotifyQueue, canSet, canViewOverview, canViewReceiving,
  hasAccess, hasOrderButton, matchesQueue, menuLabels, type Operator, type QueueFilter,
} from "./repairs/permissions";
import type { RepairJob } from "./repairs/store";

export type ShellKey = QueueFilter | "stock" | "orders" | "receiving" | "dashboard" | "overview" | "accounts" | "profile";
export type ShellLink = { key: ShellKey; href: string; label: string; count?: number };
export type ShellGroup = { title: string; links: ShellLink[] };

type Candidate = { show: boolean; key: ShellKey; href: string; label: string; counted?: boolean };

/** The work queues shown as tabs on the work pages (spec 6.3) instead of sidebar links. */
export const tabKeys = ["mine", "analysis", "quotation", "parts", "notify", "deliver", "bill", "billing", "handover"] as const satisfies readonly QueueFilter[];
export const isTabKey = (key: string): key is (typeof tabKeys)[number] => (tabKeys as readonly string[]).includes(key);

// The parts list shows only jobs whose parts may be requested now, so its tab counts those.
const countIn = (actor: Operator, jobs: Pick<RepairJob, "status" | "quotationStatus">[], key: QueueFilter) =>
  jobs.filter(job => key === "parts" ? canRequestParts(actor, job.status, job.quotationStatus)
    : key === "mine" ? inMyQueue(actor, job.status, job.quotationStatus) : matchesQueue(actor, job.status, key, job.quotationStatus)).length;

/** One tab per work queue the person may open, with the same condition and wording the sidebar link had, and its job count. */
export function queueTabs(actor: Operator, jobs: Pick<RepairJob, "status" | "quotationStatus">[]): ShellLink[] {
  const tabs: [QueueFilter, string, boolean][] = [
    ["mine", menuLabels.mine, hasAccess(actor, "mine")],
    // A technician finds analyses and part requests in หน้าที่ของฉัน; purchasing keeps its parts tab.
    ["analysis", menuLabels.analysis, hasAccess(actor, "analysis") && !technicianQueueInMine(actor)],
    ["quotation", menuLabels.quotation, hasAccess(actor, "quotation")],
    ["parts", menuLabels.parts, hasAccess(actor, "parts") && !(technicianQueueInMine(actor) && !actor.roles.includes("purchasing"))],
    ["notify", "แจ้งซ่อมเสร็จ", canOpenNotifyQueue(actor)],
    ["deliver", "ส่งมอบเครื่อง", canOpenDeliverQueue(actor)],
    ["bill", "วางบิล", canOpenBillQueue(actor)],
    ["billing", menuLabels.billing, hasAccess(actor, "billing")],
    ["handover", menuLabels.handover, hasAccess(actor, "handover")],
  ];
  return tabs.filter(([, , show]) => show).map(([key, label]) => ({ key, href: `/admin?queue=${key}`, label, count: countIn(actor, jobs, key) }));
}

/**
 * The sidebar, grouped (redesign spec 6.1). Every link keeps the condition, address and wording it had
 * as a separate button or link before; only the grouping is new. Empty groups are left out.
 */
export function shellMenu(actor: Operator, jobs: Pick<RepairJob, "status" | "quotationStatus">[]): { create: boolean; groups: ShellGroup[] } {
  const queue = (key: QueueFilter, label: string, show: boolean, counted = false): Candidate =>
    ({ show, key, href: `/admin?queue=${key}`, label, counted });
  const view = (key: ShellKey, href: string, label: string, show: boolean): Candidate => ({ show, key, href, label });
  const groups: [string, Candidate[]][] = [
    ["งานซ่อม", [
      queue("all", canManageIntake(actor) ? "จัดการใบงานทั้งหมด" : menuLabels.all, hasAccess(actor, "all"), true),
      queue("closed", menuLabels.closed, hasAccess(actor, "closed"), true),
    ]],
    ["อะไหล่", [
      view("stock", "/admin?view=stock", menuLabels.stock, hasAccess(actor, "stock")),
      view("orders", "/admin?view=stock&tab=orders", "สั่งซื้ออะไหล่", hasOrderButton(actor)),
      view("receiving", "/admin?view=receiving", "อะไหล่ที่รอรับ", canViewReceiving(actor)),
    ]],
    ["รายงาน", [
      view("dashboard", "/admin?view=dashboard", menuLabels.dashboard, hasAccess(actor, "dashboard")),
      view("overview", "/admin?view=overview", menuLabels.overview, canViewOverview(actor)),
    ]],
    ["บัญชี", [
      view("accounts", "/admin?view=accounts", actor.owner ? "จัดการพนักงาน" : "รายชื่อพนักงาน", hasAccess(actor, "accounts")),
      view("profile", "/admin?view=profile", menuLabels.profile, hasAccess(actor, "profile")),
    ]],
  ];
  // The work queues live in tabs now; the sidebar keeps one entry that opens the first one this person may use.
  const [firstTab] = queueTabs(actor, jobs);
  return {
    create: canSet(actor, "รับเครื่องแล้ว"),
    groups: groups
      .map(([title, candidates]) => ({
        title,
        links: candidates.filter(link => link.show).map(({ key, href, label, counted }): ShellLink => counted
          ? { key, href, label, count: countIn(actor, jobs, key as QueueFilter) }
          : { key, href, label }),
      }))
      .map((group, index) => index === 0 && firstTab ? { ...group, links: [{ key: "mine" as const, href: firstTab.href, label: "งานของฉัน", count: firstTab.count }, ...group.links] } : group)
      .filter(group => group.links.length > 0),
  };
}
