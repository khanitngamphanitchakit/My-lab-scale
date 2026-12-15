import {
  canManageIntake, canOpenBillQueue, canRequestParts, inMyQueue, canOpenDeliverQueue, canOpenNotifyQueue, canSet, canViewOverview, canViewReceiving,
  hasAccess, hasOrderButton, matchesQueue, menuLabels, worksFromRequests, type AccessKey, type Operator, type QueueFilter,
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

// The access switch behind each queue, for "switched on for this person by hand".
const mergedAccess: Partial<Record<QueueFilter, AccessKey>> = {
  analysis: "analysis", quotation: "quotation", parts: "parts", notify: "handover", deliver: "handover", bill: "invoice", billing: "billing", handover: "handover",
};

/** One tab per work queue the person may open, with the same condition and wording the sidebar link had, and its job count.
 *  waitingRequests: part requests still pending; it is the "my work" count of purchasing-only accounts, whose page lists those. */
export function queueTabs(actor: Operator, jobs: Pick<RepairJob, "status" | "quotationStatus">[], waitingRequests?: number): ShellLink[] {
  // Owner's call 2026-12-14: each department works from หน้าที่ของฉัน, so a queue it already lists there is not a tab too.
  // Kept as tabs: the owner's, a page switched on for one person by hand, purchasing's job list, and anyone without หน้าที่ของฉัน.
  const inMine = (key: QueueFilter) => !actor.owner && hasAccess(actor, "mine") && actor.access?.[mergedAccess[key] ?? "mine"] !== true &&
    !(key === "parts" && actor.roles.includes("purchasing"));
  const tabs: [QueueFilter, string, boolean][] = [
    ["mine", menuLabels.mine, hasAccess(actor, "mine")],
    ["analysis", menuLabels.analysis, hasAccess(actor, "analysis") && !inMine("analysis")],
    ["quotation", menuLabels.quotation, hasAccess(actor, "quotation") && !inMine("quotation")],
    // Purchasing's "my work" is the technicians' requests; this tab is the jobs waiting for parts, named so.
    ["parts", actor.roles.includes("purchasing") && !actor.owner ? "ใบงานรอเบิกอะไหล่" : menuLabels.parts, hasAccess(actor, "parts") && !inMine("parts")],
    ["notify", "แจ้งซ่อมเสร็จ", canOpenNotifyQueue(actor) && !inMine("notify")],
    ["deliver", "ส่งมอบเครื่อง", canOpenDeliverQueue(actor) && !inMine("deliver")],
    ["bill", "วางบิล", canOpenBillQueue(actor) && !inMine("bill")],
    ["billing", menuLabels.billing, hasAccess(actor, "billing") && !inMine("billing")],
    ["handover", menuLabels.handover, hasAccess(actor, "handover") && !inMine("handover")],
  ];
  return tabs.filter(([, , show]) => show).map(([key, label]) => ({ key, href: `/admin?queue=${key}`, label,
    count: key === "mine" && waitingRequests !== undefined && worksFromRequests(actor) ? waitingRequests : countIn(actor, jobs, key) }));
}

/**
 * The sidebar, grouped (redesign spec 6.1). Every link keeps the condition, address and wording it had
 * as a separate button or link before; only the grouping is new. Empty groups are left out.
 */
export function shellMenu(actor: Operator, jobs: Pick<RepairJob, "status" | "quotationStatus">[], waitingRequests?: number): { create: boolean; groups: ShellGroup[] } {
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
  const [firstTab] = queueTabs(actor, jobs, waitingRequests);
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
