import {
  canManageIntake, canOpenBillQueue, canOpenDeliverQueue, canOpenNotifyQueue, canSet, canViewOverview, canViewReceiving,
  hasAccess, hasOrderButton, matchesQueue, menuLabels, type Operator, type QueueFilter,
} from "./repairs/permissions";
import type { RepairJob } from "./repairs/store";

export type ShellKey = QueueFilter | "stock" | "orders" | "receiving" | "dashboard" | "overview" | "accounts" | "profile";
export type ShellLink = { key: ShellKey; href: string; label: string; count?: number };
export type ShellGroup = { title: string; links: ShellLink[] };

type Candidate = { show: boolean; key: ShellKey; href: string; label: string; counted?: boolean };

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
      queue("mine", menuLabels.mine, hasAccess(actor, "mine"), true),
      queue("analysis", menuLabels.analysis, hasAccess(actor, "analysis")),
      queue("quotation", menuLabels.quotation, hasAccess(actor, "quotation")),
      queue("parts", menuLabels.parts, hasAccess(actor, "parts")),
      queue("notify", "แจ้งซ่อมเสร็จ", canOpenNotifyQueue(actor)),
      queue("deliver", "ส่งมอบเครื่อง", canOpenDeliverQueue(actor)),
      queue("bill", "วางบิล", canOpenBillQueue(actor)),
      queue("billing", menuLabels.billing, hasAccess(actor, "billing"), true),
      queue("handover", menuLabels.handover, hasAccess(actor, "handover"), true),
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
  return {
    create: canSet(actor, "รับเครื่องแล้ว"),
    groups: groups
      .map(([title, candidates]) => ({
        title,
        links: candidates.filter(link => link.show).map(({ key, href, label, counted }): ShellLink => counted
          ? { key, href, label, count: jobs.filter(job => matchesQueue(actor, job.status, key as QueueFilter, job.quotationStatus)).length }
          : { key, href, label }),
      }))
      .filter(group => group.links.length > 0),
  };
}
