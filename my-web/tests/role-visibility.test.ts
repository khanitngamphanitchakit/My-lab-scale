import { beforeAll, describe, expect, it } from "vitest";
import { queueTabs, shellMenu } from "@/app/admin/shell-links";
import { canOpenJob, canSet, hasAccess, inMyQueue, type Operator } from "@/app/admin/repairs/permissions";
import { approvedStatus } from "@/app/admin/repairs/model";
import { team } from "./helpers";

/** What one department sees: the create button, its queue tabs, then the other sidebar links. */
function sees(actor: Operator) {
  const menu = shellMenu(actor, []);
  return [
    ...(menu.create ? ["รับเครื่องใหม่"] : []),
    ...queueTabs(actor, []).map(tab => tab.label),
    ...menu.groups.flatMap(group => group.links).filter(link => link.label !== "งานของฉัน").map(link => link.label),
  ];
}

let people: Awaited<ReturnType<typeof team>>;
beforeAll(async () => { people = await team(); });

// The owner's table of the 8 stages (2026-12-14): each department sees the pages of its own stages;
// everyone keeps "งานทั้งหมด" / "ปิดแล้ว"; technicians still send part requests.
describe("pages per department follow the stage table", () => {
  it("customer service: intake, notify, hand-over", () => {
    expect(sees(people.cs)).toEqual(["รับเครื่องใหม่", "หน้าที่ของฉัน", "งานทั้งหมด", "ปิดแล้ว", "แดชบอร์ด", "บัญชีของฉัน"]);
  });
  it("technician works from หน้าที่ของฉัน only: no analysis, parts or quotation-answer tabs", () => {
    expect(sees(people.tech)).toEqual(["หน้าที่ของฉัน", "งานทั้งหมด", "ปิดแล้ว", "บัญชีของฉัน"]);
  });
  it("a job ready for a part request is in the technician's own queue, and counted there", () => {
    const ready = { status: "รอเริ่มขั้นตอน จัดการอะไหล่", quotationStatus: approvedStatus };
    expect(inMyQueue(people.tech, ready.status, ready.quotationStatus)).toBe(true);
    expect(queueTabs(people.tech, [ready]).find(tab => tab.key === "mine")?.count).toBe(1);
    // Purchasing keeps its own parts tab; sales never had part requests.
    expect(queueTabs(people.buyer, []).map(tab => tab.key)).toContain("parts");
    expect(inMyQueue(people.sales, ready.status, ready.quotationStatus)).toBe(false);
  });
  it("the parts tab counts only jobs whose request is still to be sent", () => {
    const tab = (job: { status: string; quotationStatus: string | null; partRounds?: number }) => queueTabs(people.buyer, [job]).find(item => item.key === "parts")?.count;
    const waiting = { status: "รอเริ่มขั้นตอน จัดการอะไหล่", quotationStatus: approvedStatus };
    expect(tab({ ...waiting, partRounds: 1 })).toBe(1);
    expect(tab({ ...waiting, partRounds: 0 })).toBe(0);
    expect(tab({ ...waiting, status: "กำลังซ่อม", partRounds: 0 })).toBe(0);
    expect(tab({ ...waiting, status: "ส่งมอบแล้ว", partRounds: 1 })).toBe(0);
  });
  it("purchasing's own count is the requests waiting, the same list the page shows, not every job in the parts stage", () => {
    const jobs = [{ status: "รอเริ่มขั้นตอน จัดการอะไหล่", quotationStatus: approvedStatus }];
    const counts = (actor: Operator, waiting: number) => [queueTabs(actor, jobs, waiting).find(tab => tab.key === "mine")?.count,
      shellMenu(actor, jobs, waiting).groups[0].links.find(link => link.key === "mine")?.count];
    expect(counts(people.buyer, 0)).toEqual([0, 0]);
    expect(counts(people.buyer, 3)).toEqual([3, 3]);
    // Someone who also has another role sees a job list there, so jobs are counted.
    expect(counts({ ...people.buyer, roles: ["purchasing", "technician"] }, 3)).toEqual([1, 1]);
  });
  it("sales: quotation and its answers only", () => {
    expect(sees(people.sales)).toEqual(["หน้าที่ของฉัน", "งานทั้งหมด", "ปิดแล้ว", "บัญชีของฉัน"]);
  });
  it("purchasing: parts, stock, orders, receiving", () => {
    expect(sees(people.buyer)).toEqual(["หน้าที่ของฉัน", "รอช่างขอเบิก", "งานทั้งหมด", "ปิดแล้ว", "สต็อกอะไหล่", "สั่งซื้ออะไหล่", "อะไหล่ที่รอรับ", "แดชบอร์ด", "บัญชีของฉัน"]);
  });
  it("delivery: deliver and hand-over", () => {
    expect(sees(people.delivery)).toEqual(["หน้าที่ของฉัน", "งานทั้งหมด", "ปิดแล้ว", "บัญชีของฉัน"]);
  });
  it("finance: billing and closing; no quotation answers", () => {
    expect(sees(people.finance)).toEqual(["หน้าที่ของฉัน", "งานทั้งหมด", "ปิดแล้ว", "แดชบอร์ด", "บัญชีของฉัน"]);
  });
  it("every department edits and deletes intake from the ⋮ menu (owner's call 2026-12-14)", () => {
    for (const actor of Object.values(people)) {
      expect(hasAccess(actor, "editIntake"), actor.username).toBe(true);
      expect(hasAccess(actor, "deleteJob"), actor.username).toBe(true);
    }
  });

  it("only customer service opens a new job", () => {
    expect(canSet(people.cs, "รับเครื่องแล้ว")).toBe(true);
    expect(canSet(people.tech, "รับเครื่องแล้ว")).toBe(false);
    expect(canSet(people.sales, "รับเครื่องแล้ว")).toBe(false);
  });
  it("finance still opens a job waiting for its invoice even without the all-jobs page", () => {
    const finance: Operator = { ...people.finance, access: { all: false } };
    expect(canOpenJob(finance, "รอเริ่มขั้นตอน วางบิล / ชำระเงิน")).toBe(true);
  });
});
