import { beforeAll, describe, expect, it } from "vitest";
import { shellMenu } from "@/app/admin/shell-links";
import {
  canOpenBillQueue, canOpenDeliverQueue, canOpenNotifyQueue, canSet, canViewOverview, canViewReceiving, hasAccess, hasOrderButton, type Operator,
} from "@/app/admin/repairs/permissions";
import { owner, team } from "./helpers";

/** The sidebar links as shell.tsx showed them at tag before-redesign, one line per link. */
function oldHrefs(actor: Operator): string[] {
  return [
    canSet(actor, "รับเครื่องแล้ว") && "/admin?job=new",
    hasAccess(actor, "analysis") && "/admin?queue=analysis",
    hasAccess(actor, "quotation") && "/admin?queue=quotation",
    hasAccess(actor, "parts") && "/admin?queue=parts",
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
  return [...(menu.create ? ["/admin?job=new"] : []), ...menu.groups.flatMap(group => group.links.map(link => link.href))].sort();
}

let people: Awaited<ReturnType<typeof team>>;
beforeAll(async () => { people = await team(); });

describe("sidebar menu", () => {
  it("matches the old menu for every department", () => {
    const everyone: Operator[] = [...Object.values(people), { username: "x", owner: false, roles: ["cs", "technician"] }];
    for (const actor of everyone) expect(newHrefs(actor), actor.username).toEqual(oldHrefs(actor));
  });

  it("matches the old menu for access overrides", () => {
    const tech: Operator = { ...people.tech, access: { stock: true, closed: false, dashboard: true } };
    const cs: Operator = { ...people.cs, access: { all: false, accounts: true } };
    for (const actor of [tech, cs]) expect(newHrefs(actor), actor.username).toEqual(oldHrefs(actor));
  });

  it("owner sees every link", () => {
    const menu = shellMenu(owner, []);
    expect(menu.create).toBe(true);
    expect(menu.groups.map(group => group.title)).toEqual(["งานซ่อม", "อะไหล่", "รายงาน", "บัญชี"]);
    expect(newHrefs(owner)).toEqual(oldHrefs(owner));
  });

  it("counts jobs like before", () => {
    const jobs = [{ status: "รับเครื่องแล้ว", quotationStatus: null }, { status: "รับเครื่องแล้ว", quotationStatus: null }];
    const links = shellMenu(people.tech, jobs).groups.flatMap(group => group.links);
    expect(links.find(link => link.key === "mine")?.count).toBe(2);
    expect(links.find(link => link.key === "analysis")).toBeDefined();
    expect(links.find(link => link.key === "analysis")?.count).toBeUndefined();
  });

  it("drops empty groups", () => {
    const keys = ["dashboard", "mine", "all", "closed", "overview", "analysis", "quotation", "parts", "stock", "billing", "handover", "profile", "accounts", "review"] as const;
    const nobody: Operator = { username: "nobody", owner: false, roles: [], access: Object.fromEntries(keys.map(key => [key, false])) };
    const titles = shellMenu(nobody, []).groups.map(group => group.title);
    expect(titles).not.toContain("อะไหล่");
    expect(titles).not.toContain("รายงาน");
  });
});
