import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { approvedStatus, cancelledStatus, chargedStatus, inspectingStatus, noChargeStatus } from "@/app/admin/repairs/model";
import { analysisStatus } from "@/app/admin/repairs/findings";
import { cancelNote } from "@/app/admin/repairs/quotation";
import { correctionTargets, waitingStatus } from "@/app/admin/repairs/permissions";
import { skipInvoice } from "@/app/admin/invoice/store";
import { customerProgress } from "@/app/track/tracking";
import { advance, history, intake, jobState, priceQuotation, refused, team } from "./helpers";

let people: Awaited<ReturnType<typeof team>>;
beforeAll(async () => { people = await team(); });
const back = { correction: true, note: "กดผิดขั้น" };
const skip = async (job: number, actor = people.finance) => skipInvoice(actor, job, (await jobState(job)).latest, randomUUID());

async function charged() {
  const job = await intake(people.cs);
  await advance(people.tech, job, analysisStatus);
  await advance(people.sales, job, chargedStatus);
  return job;
}
async function freeJobAtBilling() {
  const { cs, tech, buyer, delivery } = people;
  const job = await intake(cs);
  await advance(tech, job, analysisStatus);
  await advance(tech, job, noChargeStatus);
  await advance(buyer, job, "เบิกอะไหล่แล้ว", { handoff: true });
  await advance(tech, job, "กำลังซ่อม");
  await advance(tech, job, inspectingStatus);
  await advance(tech, job, "ผ่าน QC", { handoff: true });
  await advance(cs, job, "นัดส่งมอบแล้ว", { handoff: true });
  await advance(delivery, job, "ส่งมอบแล้ว", { handoff: true });
  return job;
}

describe("which steps a manager may send a job back to", () => {
  it("offers the earlier steps, never intake", () => {
    expect(correctionTargets(waitingStatus(1))).toEqual([]);
    expect(correctionTargets(waitingStatus(3))).toEqual([1, 2].map(waitingStatus));
    expect(correctionTargets(waitingStatus(6))).toEqual([1, 2, 3, 4, 5].map(waitingStatus));
  });
  it("offers the start of the assessment when the quotation was sent by mistake", () => {
    expect(correctionTargets(chargedStatus)).toEqual([waitingStatus(1)]);
  });
  it("offers nothing once the tax invoice is issued", () => {
    for (const status of ["ออกใบแจ้งหนี้แล้ว", "รอชำระเงิน", "รับชำระแล้ว", waitingStatus(7), "ปิดงานแล้ว"]) expect(correctionTargets(status)).toEqual([]);
  });
  it("skips the parts and repair steps a cancelled job never had", () => {
    expect(correctionTargets(waitingStatus(6), cancelledStatus)).toEqual([1, 5].map(waitingStatus));
  });
  it("is refused by the server after the invoice, for the manager too", async () => {
    const job = await freeJobAtBilling();
    await advance(people.finance, job, "ออกใบแจ้งหนี้แล้ว");
    await refused(people.manager, job, waitingStatus(5), back);
  });
});

describe("a cancellation pressed by mistake", () => {
  it("goes back to the assessment, and the customer no longer sees it as cancelled", async () => {
    const job = await charged();
    await advance(people.sales, job, cancelledStatus);
    const seen = async () => customerProgress((await history(job)).map(status => ({ status, at: "2026-12-16T00:00:00Z" })));
    expect((await seen()).steps).toContain("ยกเลิกการซ่อม");
    await refused(people.manager, job, waitingStatus(3), back);
    await advance(people.manager, job, waitingStatus(1), back);
    expect((await seen()).steps).not.toContain("ยกเลิกการซ่อม");
    await advance(people.tech, job, analysisStatus);
    expect((await advance(people.tech, job, noChargeStatus)).status).toBe(waitingStatus(2));
    expect((await seen()).steps).not.toContain("ยกเลิกการซ่อม");
  });
});

describe("a job with nothing to charge", () => {
  it("goes from billing to closing without a tax invoice, by finance only, once", async () => {
    const job = await freeJobAtBilling();
    expect(await skip(job, people.cs)).toContain("ไม่มีสิทธิ์");
    const { latest } = await jobState(job), key = randomUUID();
    expect(await skipInvoice(people.finance, job, latest, key)).toBeNull();
    expect(await skipInvoice(people.finance, job, latest, key)).toBeNull();
    expect((await history(job)).filter(status => status === waitingStatus(7))).toHaveLength(1);
    expect(await skip(job)).toContain("ไม่ได้อยู่ในขั้นออกบิล");
    expect((await advance(people.finance, job, "ปิดงานแล้ว")).status).toBe("ปิดงานแล้ว");
  });
  it("includes a cancellation without an inspection fee, not one with a fee", async () => {
    for (const [fee, allowed] of [[null, true], [0, true], [50000, false]] as const) {
      const job = await charged();
      await advance(people.sales, job, cancelledStatus, { note: cancelNote("QT-1", fee) });
      await advance(people.delivery, job, "ส่งมอบแล้ว", { handoff: true });
      const result = await skip(job);
      if (allowed) expect(result).toBeNull(); else expect(result).toContain("มีค่าใช้จ่าย");
    }
  });
  it("is refused for a job the customer pays for, even if it began as free", async () => {
    const { tech, sales, buyer, cs, delivery } = people;
    const job = await intake(cs);
    await advance(tech, job, analysisStatus);
    await advance(tech, job, noChargeStatus);
    await advance(sales, job, chargedStatus);
    await priceQuotation(sales, job);
    await advance(sales, job, approvedStatus);
    await advance(buyer, job, "เบิกอะไหล่แล้ว", { handoff: true });
    await advance(tech, job, "กำลังซ่อม");
    await advance(tech, job, inspectingStatus);
    await advance(tech, job, "ผ่าน QC", { handoff: true });
    await advance(cs, job, "นัดส่งมอบแล้ว", { handoff: true });
    await advance(delivery, job, "ส่งมอบแล้ว", { handoff: true });
    expect(await skip(job)).toContain("มีค่าใช้จ่าย");
    expect((await jobState(job)).status).toBe(waitingStatus(6));
  });
});
