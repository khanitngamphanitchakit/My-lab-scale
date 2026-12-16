import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { approvedStatus, cancelledStatus, chargedStatus, noChargeStatus } from "@/app/admin/repairs/model";
import { analysisStatus } from "@/app/admin/repairs/findings";
import { waitingStatus } from "@/app/admin/repairs/permissions";
import { cancelNote } from "@/app/admin/repairs/quotation";
import { skipInvoice } from "@/app/admin/invoice/store";
import { customerProgress } from "@/app/track/tracking";
import { readTrackingCode, trackJob } from "@/app/track/tracking-store";
import { advance, intake, jobState, team } from "./helpers";

let people: Awaited<ReturnType<typeof team>>;
beforeAll(async () => { people = await team(); });

/** What the customer's page says for this job. */
async function seen(job: number) {
  const result = await trackJob(String(job), await readTrackingCode(job), "test");
  if (result.kind !== "ok") throw new Error(result.kind);
  const { steps, current, done, times } = result.job.progress;
  expect(times).toHaveLength(steps.length);
  return { steps, now: steps[current], done };
}
async function cancelledAtBilling(feeSatang: number | null) {
  const job = await intake(people.cs);
  await advance(people.tech, job, analysisStatus);
  await advance(people.sales, job, chargedStatus);
  await advance(people.sales, job, cancelledStatus, { note: cancelNote("QT-1", feeSatang) });
  await advance(people.delivery, job, "ส่งมอบแล้ว", { handoff: true });
  return job;
}

describe("the payment step on the customer's page", () => {
  it("is never shown for a cancellation without an inspection fee", async () => {
    const job = await cancelledAtBilling(null);
    expect((await seen(job)).steps).not.toContain("ชำระค่าตรวจเช็ค");
    expect(await skipInvoice(people.finance, job, (await jobState(job)).latest, randomUUID())).toBeNull();
    expect(await seen(job)).toMatchObject({ now: "รอปิดงาน", done: false });
    await advance(people.finance, job, "ปิดงานแล้ว");
    expect(await seen(job)).toEqual({ steps: ["รับเครื่อง", "ตรวจและประเมินราคา", "ยกเลิกการซ่อม", "ส่งคืนเครื่อง", "เสร็จสิ้น"], now: "เสร็จสิ้น", done: true });
  });
  it("is passed once an inspection fee is paid", async () => {
    const job = await cancelledAtBilling(50000);
    expect((await seen(job)).now).toBe("ชำระค่าตรวจเช็ค");
    await advance(people.finance, job, "ออกใบแจ้งหนี้แล้ว");
    expect((await seen(job)).now).toBe("ชำระค่าตรวจเช็ค");
    await advance(people.finance, job, "รับชำระแล้ว", { handoff: true });
    expect((await seen(job)).now).toBe("รอปิดงาน");
    await advance(people.finance, job, "ปิดงานแล้ว");
    expect(await seen(job)).toMatchObject({ now: "เสร็จสิ้น", done: true });
  });
  it("is not shown for a free job, until the price changes or finance bills it anyway", () => {
    const walk = (...statuses: string[]) => customerProgress(statuses.map((status, i) => ({ status, at: `2026-12-${10 + i}T00:00:00Z`, free: status === noChargeStatus })));
    const free = ["รับเครื่องแล้ว", waitingStatus(1), noChargeStatus, waitingStatus(2)];
    expect(walk(...free).steps).not.toContain("ชำระเงิน");
    const billing = walk(...free, "กำลังซ่อม", waitingStatus(6));
    expect(billing.steps[billing.current]).toBe("รอปิดงาน");
    expect(walk(...free).steps.at(-1)).toBe("เสร็จสิ้น");
    expect(billing.times).toHaveLength(billing.steps.length);
    expect(billing.times[billing.current]).toBe("2026-12-15T00:00:00Z");
    expect(walk(...free, chargedStatus).steps).toContain("ชำระเงิน");
    expect(walk(...free, chargedStatus, approvedStatus, waitingStatus(2)).steps).toContain("ชำระเงิน");
    expect(walk(...free, waitingStatus(1)).steps).toContain("ชำระเงิน");
    const billed = walk(...free, waitingStatus(6), "ออกใบแจ้งหนี้แล้ว");
    expect(billed.steps[billed.current]).toBe("ชำระเงิน");
  });
});
