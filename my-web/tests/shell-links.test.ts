import { beforeAll, describe, expect, it } from "vitest";
import { queueTabs, shellMenu } from "@/app/admin/shell-links";
import {
  canOpenBillQueue, canOpenDeliverQueue, canOpenNotifyQueue, canSet, canViewOverview, canViewReceiving, hasAccess, hasOrderButton, matchesQueue, technicianQueueInMine, type Operator,
} from "@/app/admin/repairs/permissions";
import { owner, team } from "./helpers";

/** The sidebar links as shell.tsx showed them at tag before-redesign, one line per link. */
function oldHrefs(actor: Operator): string[] {
  return [
    canSet(actor, "รับเครื่องแล้ว") && "/admin?job=new",
    // Owner's call 2026-12-14: a technician's analyses and part requests moved into หน้าที่ของฉัน (no tab of their own).
    hasAccess(actor, "analysis") && !technicianQueueInMine(actor) && "/admin?queue=analysis",
    hasAccess(actor, "quotation") && "/admin?queue=quotation",
    hasAccess(actor, "parts") && !(technicianQueueInMine(actor) && !actor.roles.includes("purchasing")) && "/admin?queue=parts",
    canOpenNotifyQueue(actor) && "/admin?queue=notify",
    canOpenDeliverQueue(actor) && "/admin?queue=deliver",
    canOpenBillQueue(actor) && "/admin?queue=bill",
    hasAccess(actor, "stock") && "/admin?view=stock",
    hasOrderButton(actor) && "/admin?view=stock&tab=orders",
    canViewReceiving(actor) && "/admin?view=receiving",
    hasAccess(actor, "dashboard") && "/admin?view=dashboard",
    canViewOverview(actor) && "/admin?view=overview",
    ...(["mine", "all", "billing", "handover", "closed"] as const).map(id => hasAccess(actor, id) && `/admin?queue=${id}`),
    hasAccess(actor, "accounts") && "/admin?view=accounts",
    hasAccess(actor, "profile") && "/admin?view=profile",
  ].filter((href): href is string => !!href).sort();
}

function newHrefs(actor: Operator): string[] {
  const menu = shellMenu(actor, []);
  // Round B: work queues moved from the sidebar into tabs; together they must still reach every old link.
  return [...new Set([...(menu.create ? ["/admin?job=new"] : []), ...menu.groups.flatMap(group => group.links.map(link => link.href)),
    ...queueTabs(actor, []).map(tab => tab.href)])].sort();
}

let people: Awaited<ReturnType<typeof team>>;
beforeAll(async () => { people = await team(); });

describe("sidebar menu", () => {
  // Owner's call 2026-12-14: work queues a department already sees in หน้าที่ของฉัน are no longer tabs.
  // Every other link is unchanged, and a queue may only disappear for someone who has หน้าที่ของฉัน.
  const queueLink = /\/admin\?queue=(analysis|quotation|parts|notify|deliver|bill|billing|handover)$/;
  function sameMenu(actor: Operator) {
    const before = oldHrefs(actor), after = newHrefs(actor);
    expect(after.filter(href => !queueLink.test(href)), actor.username).toEqual(before.filter(href => !queueLink.test(href)));
    for (const href of before.filter(href => queueLink.test(href) && !after.includes(href))) expect(hasAccess(actor, "mine"), `${actor.username} ${href}`).toBe(true);
    expect(after.filter(href => !before.includes(href)), actor.username).toEqual([]);
  }

  it("matches the old menu for every department", () => {
    const everyone: Operator[] = [...Object.values(people), { username: "x", owner: false, roles: ["cs", "technician"] }];
    for (const actor of everyone) sameMenu(actor);
  });

  it("matches the old menu for access overrides", () => {
    const tech: Operator = { ...people.tech, access: { stock: true, closed: false, dashboard: true } };
    const cs: Operator = { ...people.cs, access: { all: false, accounts: true } };
    for (const actor of [tech, cs]) sameMenu(actor);
  });

  it("owner sees every link", () => {
    const menu = shellMenu(owner, []);
    expect(menu.create).toBe(true);
    expect(menu.groups.map(group => group.title)).toEqual(["งานซ่อม", "อะไหล่", "รายงาน", "บัญชี"]);
    expect(newHrefs(owner)).toEqual(oldHrefs(owner));
  });

  it("tabs count like matchesQueue", () => {
    // After intake a job waits for the technician's assessment (intake itself is customer service's step).
    const jobs = [{ status: "รอเริ่มขั้นตอน ประเมินราคา", quotationStatus: null }, { status: "รอเริ่มขั้นตอน ประเมินราคา", quotationStatus: null }];
    const tabs = queueTabs(people.tech, jobs);
    expect(queueTabs(owner, jobs).find(tab => tab.key === "analysis")?.count).toBe(jobs.filter(job => matchesQueue(owner, job.status, "analysis", null)).length);
    expect(tabs.find(tab => tab.key === "mine")?.count).toBe(2);
  });

  it("parts tab counts only jobs the parts list shows", () => {
    const jobs = [{ status: "ปิดงานแล้ว", quotationStatus: null }, { status: "รับเครื่องแล้ว", quotationStatus: null }];
    expect(queueTabs(owner, jobs).find(tab => tab.key === "parts")?.count).toBe(0);
  });

  it("sidebar keeps one work entry that opens the first allowed tab", () => {
    const { finance } = people;
    const work = shellMenu(finance, []).groups.find(group => group.title === "งานซ่อม")!;
    expect(work.links[0].label).toBe("งานของฉัน");
    expect(work.links[0].href).toBe(queueTabs(finance, [])[0].href);
  });

  it("custom account with only parts reaches parts", () => {
    const keys = ["dashboard", "mine", "all", "closed", "overview", "analysis", "quotation", "billing", "handover", "profile", "accounts", "review", "stock"] as const;
    const parts: Operator = { username: "p", owner: false, roles: [], access: { ...Object.fromEntries(keys.map(key => [key, false])), parts: true } };
    expect(queueTabs(parts, []).map(tab => tab.href)).toEqual(["/admin?queue=parts"]);
    expect(shellMenu(parts, []).groups[0].links[0].href).toBe("/admin?queue=parts");
  });

  it("drops empty groups", () => {
    const keys = ["dashboard", "mine", "all", "closed", "overview", "analysis", "quotation", "parts", "stock", "billing", "handover", "profile", "accounts", "review"] as const;
    const nobody: Operator = { username: "nobody", owner: false, roles: [], access: Object.fromEntries(keys.map(key => [key, false])) };
    const titles = shellMenu(nobody, []).groups.map(group => group.title);
    expect(titles).not.toContain("อะไหล่");
    expect(titles).not.toContain("รายงาน");
  });
});
