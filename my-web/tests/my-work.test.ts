import { beforeAll, describe, expect, it } from "vitest";
import { myDuties, stepLink } from "@/app/admin/repairs/my-work";
import { queueTabs } from "@/app/admin/shell-links";
import { awaitsPartRequest, inMyQueue, waitingStatus, type Operator } from "@/app/admin/repairs/permissions";
import { approvedStatus, chargedStatus, dispatchStatus } from "@/app/admin/repairs/model";
import { analysisStatus } from "@/app/admin/repairs/findings";
import { team } from "./helpers";

let people: Awaited<ReturnType<typeof team>>;
beforeAll(async () => { people = await team(); });
const job = (status: string, quotationStatus: string | null = null) => ({ id: 7, status, quotationStatus });

// Owner's call 2026-12-14: every department works from หน้าที่ของฉัน, split by the buttons of its own steps.
describe("one work page per department", () => {
  it("each department's step buttons", () => {
    const labels = (actor: Operator) => myDuties(actor).map(duty => duty.label);
    expect(labels(people.cs)).toEqual(["รับแจ้งและตรวจรับเครื่อง", "แจ้งซ่อมเสร็จ / นัดส่งมอบ", "ส่งมอบเครื่อง"]);
    expect(labels(people.sales)).toEqual(["ทำใบเสนอราคา", "รอลูกค้าตอบ"]);
    expect(labels(people.delivery)).toEqual(["งานนำส่งเครื่อง"]);
    expect(labels(people.finance)).toEqual(["วางบิล", "รับชำระเงิน", "ปิดงาน"]);
    expect(labels(people.tech)).toEqual(["ตรวจและวิเคราะห์อาการ", "ขอเบิกอะไหล่", "ซ่อม สอบเทียบและตรวจคุณภาพ"]);
  });

  it("lists an assigned company delivery with dispatch until the instrument is handed over", () => {
    const assigned = job(dispatchStatus);
    const [dispatch] = myDuties(people.delivery);
    expect(dispatch.match(job(waitingStatus(5)))).toBe(false);
    expect(dispatch.match(assigned)).toBe(true);
    expect(stepLink(people.delivery, assigned)?.href).toBe("/admin?job=7#handover");
    expect(stepLink(people.cs, assigned)).toBeNull();
    expect(inMyQueue(people.cs, dispatchStatus, null)).toBe(false);
    expect(queueTabs(people.delivery, [assigned]).find(tab => tab.key === "mine")?.count).toBe(1);
    expect(dispatch.match(job(waitingStatus(6)))).toBe(false);
  });

  it("finance's buttons split billing, payment and closing", () => {
    const [bill, pay, close] = myDuties(people.finance);
    expect(bill.match(job(waitingStatus(6)))).toBe(true);
    expect(pay.match(job("ออกใบแจ้งหนี้แล้ว"))).toBe(true);
    expect(bill.match(job("ออกใบแจ้งหนี้แล้ว"))).toBe(false);
    expect(close.match(job(waitingStatus(7)))).toBe(true);
  });

  it("sales sees only quotation work, not the technician's repairs", () => {
    expect(inMyQueue(people.sales, "กำลังซ่อม", null)).toBe(false);
    expect(inMyQueue(people.sales, analysisStatus, null)).toBe(true);
    expect(inMyQueue(people.sales, chargedStatus, null)).toBe(true);
    const [make, waiting] = myDuties(people.sales);
    expect(make.match(job(analysisStatus))).toBe(true);
    expect(waiting.match(job(chargedStatus))).toBe(true);
  });

  it("each row keeps the button its old queue had", () => {
    expect(stepLink(people.cs, job(waitingStatus(4)))).toEqual({ label: "แจ้งลูกค้า / นัดส่งมอบ", href: "/admin?job=7#handover" });
    expect(stepLink(people.cs, job(waitingStatus(5)))).toEqual({ label: "ส่งมอบเครื่อง", href: "/admin?job=7#handover" });
    expect(stepLink(people.finance, job(waitingStatus(6)))).toEqual({ label: "วางบิล", href: "/admin?job=7#billing" });
    expect(stepLink(people.finance, job("ออกใบแจ้งหนี้แล้ว"))).toEqual({ label: "รับชำระเงิน", href: "/admin?job=7#closing" });
    expect(stepLink(people.finance, job(waitingStatus(7)))).toEqual({ label: "ปิดงาน", href: "/admin?job=7#closing" });
    expect(stepLink(people.delivery, job(waitingStatus(5)))).toBeNull();
  });

  it("the technician's part-request button is for the parts stage only, not once repair has started", () => {
    const parts = myDuties(people.tech).find(duty => duty.key === "parts")!;
    expect(parts.match(job(waitingStatus(2), approvedStatus))).toBe(true);
    expect(parts.match(job("กำลังซ่อม", approvedStatus))).toBe(false);
    expect(inMyQueue(people.tech, waitingStatus(2), approvedStatus)).toBe(true);
    expect(awaitsPartRequest(people.tech, "กำลังซ่อม", approvedStatus)).toBe(false);
  });

  it("a page the owner switched on for one person still shows as a tab", () => {
    const cs: Operator = { ...people.cs, access: { billing: true } };
    expect(queueTabs(cs, []).map(tab => tab.label)).toContain("รอตอบรับ");
  });
});
