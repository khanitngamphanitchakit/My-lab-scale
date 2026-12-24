import { beforeAll, describe, expect, it } from "vitest";
import { approvedStatus, cancelledStatus, chargedStatus, deliveredStatus, deliveryNote, dispatchStatus, inspectingStatus, noChargeStatus } from "@/app/admin/repairs/model";
import sharp from "sharp";
import { readJob } from "@/app/admin/repairs/store";
import { analysisStatus } from "@/app/admin/repairs/findings";
import { waitingStatus } from "@/app/admin/repairs/permissions";
import { advance, history, intake, jobState, priceQuotation, record, refused, team } from "./helpers";

let people: Awaited<ReturnType<typeof team>>;
beforeAll(async () => { people = await team(); });

/** Takes a job from intake to the customer's approval of the quotation. */
async function approvedJob() {
  const { cs, tech, sales } = people;
  const job = await intake(cs);
  await advance(tech, job, analysisStatus);
  await advance(sales, job, chargedStatus);
  await priceQuotation(sales, job);
  await advance(sales, job, approvedStatus);
  return job;
}

/** Parts stage with parts in stock: issue them and hand the job to the technician. */
async function issueParts(job: number) {
  await advance(people.buyer, job, "ตรวจสต็อก");
  return advance(people.buyer, job, "เบิกอะไหล่แล้ว", { handoff: true });
}

/** From repair to the delivery being recorded. */
async function repairAndDeliver(job: number) {
  const { tech, cs } = people;
  await advance(tech, job, "กำลังซ่อม");
  await advance(tech, job, inspectingStatus);
  await advance(tech, job, "ผ่าน QC", { handoff: true });
  await advance(cs, job, "พร้อมส่งคืน");
  await advance(cs, job, "นัดส่งมอบแล้ว", { handoff: true });
  return advance(cs, job, "ส่งมอบแล้ว", { handoff: true });
}

/** Billing, then closing. */
async function billAndClose(job: number) {
  const { finance } = people;
  await advance(finance, job, "ออกใบแจ้งหนี้แล้ว");
  await advance(finance, job, "รอชำระเงิน");
  await advance(finance, job, "รับชำระแล้ว", { handoff: true });
  return advance(finance, job, "ปิดงานแล้ว");
}

describe("full repair flow", () => {
  it("lets only the department in charge record each step", async () => {
    const { cs, tech, sales, buyer, delivery, finance } = people;
    /** Everyone else is refused this step, then the department in charge records it. */
    const onlyBy = async (inCharge: typeof cs, job: number, status: string, step: { handoff?: boolean; note?: string } = {}) => {
      for (const other of Object.values(people)) if (other !== inCharge) await refused(other, job, status, step);
      await advance(inCharge, job, status, step);
    };
    const job = await intake(cs);
    await onlyBy(tech, job, analysisStatus);
    await onlyBy(sales, job, chargedStatus);
    await priceQuotation(sales, job);
    await onlyBy(sales, job, approvedStatus);
    await onlyBy(buyer, job, "ตรวจสต็อก");
    await onlyBy(buyer, job, "เบิกอะไหล่แล้ว", { handoff: true });
    await onlyBy(tech, job, "กำลังซ่อม");
    await onlyBy(tech, job, inspectingStatus);
    await onlyBy(tech, job, "ผ่าน QC", { handoff: true });
    await onlyBy(cs, job, "พร้อมส่งคืน");
    await onlyBy(cs, job, "นัดส่งมอบแล้ว", { handoff: true });
    await onlyBy(cs, job, dispatchStatus);
    await onlyBy(delivery, job, deliveredStatus, { handoff: true, note: "" });
    await onlyBy(finance, job, "ออกใบแจ้งหนี้แล้ว");
    await onlyBy(finance, job, "รอชำระเงิน");
    await onlyBy(finance, job, "รับชำระแล้ว", { handoff: true });
    await onlyBy(finance, job, "ปิดงานแล้ว");
  });

  it("saves optional dispatch evidence on the delivery entry and records the signed-in sender", async () => {
    const { cs, delivery, tech, sales } = people;
    const job = await intake(cs);
    await advance(tech, job, analysisStatus);
    await advance(sales, job, chargedStatus);
    await advance(sales, job, cancelledStatus);
    const confirmation = { handoff: true, note: deliveryNote("ส่งคืนเครื่อง", "self", "สมชาย", "") };
    await refused(cs, job, deliveredStatus, confirmation);
    await refused(delivery, job, dispatchStatus);
    expect((await advance(cs, job, dispatchStatus)).status).toBe(dispatchStatus);
    await refused(cs, job, deliveredStatus, confirmation);
    await refused(delivery, job, deliveredStatus, { handoff: true });
    const photo = await sharp({create: {width: 1, height: 1, channels: 3, background: "white"}}).jpeg().toBuffer();
    const sender = { ...delivery, displayName: "สมชาย" };
    expect((await advance(sender, job, deliveredStatus, {handoff: true, note: "", photos: [photo]})).status).toBe(waitingStatus(6));
    const detail = await readJob(job);
    const entry = detail?.entries.find(update => update.status === deliveredStatus);
    expect(entry?.note).toBe(deliveryNote("ส่งคืนเครื่อง", "self", sender.displayName, ""));
    expect(detail?.photos.map(picture => picture.update_id)).toEqual([entry?.id]);
  });

  it("goes from intake to closed, each department in turn", async () => {
    const job = await approvedJob();
    expect((await jobState(job)).status).toBe(waitingStatus(2));
    expect((await issueParts(job)).status).toBe(waitingStatus(3));
    expect((await repairAndDeliver(job)).status).toBe(waitingStatus(6));
    expect((await billAndClose(job)).status).toBe("ปิดงานแล้ว");
    expect(await history(job)).toEqual([
      "รับเครื่องแล้ว", waitingStatus(1), analysisStatus, chargedStatus, approvedStatus, waitingStatus(2),
      "ตรวจสต็อก", "เบิกอะไหล่แล้ว", waitingStatus(3), "กำลังซ่อม", inspectingStatus, "ผ่าน QC", waitingStatus(4),
      "พร้อมส่งคืน", "นัดส่งมอบแล้ว", waitingStatus(5), "ส่งมอบแล้ว", waitingStatus(6),
      "ออกใบแจ้งหนี้แล้ว", "รอชำระเงิน", "รับชำระแล้ว", waitingStatus(7), "ปิดงานแล้ว",
    ]);
  });

  it("refuses a second save made from a page that was not reloaded", async () => {
    const job = await intake(people.cs);
    const { latest } = await jobState(job);
    await advance(people.tech, job, analysisStatus);
    const { saveRepair } = await import("@/app/admin/repairs/store");
    const stale = await saveRepair({ job, latest, customer: "", equipment: "", serial: "", status: chargedStatus,
      note: "x", key: crypto.randomUUID(), photos: [], kind: "", reference: "" }, people.sales, false, false);
    expect(stale).toBeNull();
  });

  it("saves a repeated request only once", async () => {
    const job = await intake(people.cs);
    const before = await history(job);
    const { saveRepair } = await import("@/app/admin/repairs/store");
    const { latest } = await jobState(job);
    const input = { job, latest, customer: "", equipment: "", serial: "", status: analysisStatus,
      note: "x", key: crypto.randomUUID(), photos: [], kind: "", reference: "" };
    expect(await saveRepair(input, people.tech, false, false)).toBe(job);
    expect(await saveRepair(input, people.tech, false, false)).toBe(job);
    expect(await history(job)).toEqual([...before, analysisStatus]);
  });
});

describe("permissions by role", () => {
  it("refuses a department recording another department's step", async () => {
    const { cs, tech, sales, buyer, delivery, finance } = people;
    const job = await intake(cs);
    await refused(cs, job, analysisStatus);
    await refused(finance, job, analysisStatus);
    await advance(tech, job, analysisStatus);
    await refused(tech, job, approvedStatus);
    await refused(buyer, job, chargedStatus);
    await advance(sales, job, chargedStatus);
    await priceQuotation(sales, job);
    await advance(sales, job, approvedStatus);
    await refused(tech, job, "เบิกอะไหล่แล้ว", { handoff: true });
    await refused(delivery, job, "ส่งมอบแล้ว", { handoff: true });
  });

  it("refuses skipping steps", async () => {
    const { cs, tech, sales, finance } = people;
    const job = await intake(cs);
    // Before the analysis nobody prices or repairs.
    await refused(sales, job, chargedStatus);
    await refused(tech, job, "กำลังซ่อม");
    await refused(tech, job, "ผ่าน QC", { handoff: true });
    await refused(cs, job, "ส่งมอบแล้ว", { handoff: true });
    await refused(finance, job, "ปิดงานแล้ว");
    await advance(tech, job, analysisStatus);
    // Repair waits for the customer's approval and the parts.
    await refused(tech, job, "กำลังซ่อม");
  });

  it("refuses a deactivated account", async () => {
    const job = await intake(people.cs);
    const { disableStaff } = await import("@/app/admin/accounts/staff");
    const { staff } = await import("./helpers");
    const leaver = await staff("leaver1", ["technician"]);
    await disableStaff("leaver1");
    await refused(leaver, job, analysisStatus);
  });

  it("closes only after billing", async () => {
    const job = await approvedJob();
    await issueParts(job);
    await repairAndDeliver(job);
    // At billing, before payment is recorded, the job cannot be closed yet.
    await refused(people.finance, job, "ปิดงานแล้ว");
    await advance(people.finance, job, "ออกใบแจ้งหนี้แล้ว");
    await refused(people.finance, job, "ปิดงานแล้ว");
  });

  it("lets nobody but the owner change a closed job", async () => {
    const job = await approvedJob();
    await issueParts(job);
    await repairAndDeliver(job);
    await billAndClose(job);
    for (const person of Object.values(people)) await refused(person, job, "รับชำระแล้ว");
  });
});

describe("parts", () => {
  it("starts the repair straight away when the parts are in stock", async () => {
    const job = await approvedJob();
    await issueParts(job);
    expect((await advance(people.tech, job, "กำลังซ่อม")).status).toBe("กำลังซ่อม");
  });

  it("waits for ordered parts before the repair starts", async () => {
    const { buyer, tech } = people;
    const job = await approvedJob();
    await advance(buyer, job, "ขอจัดซื้ออะไหล่");
    await advance(buyer, job, "รออะไหล่");
    await refused(tech, job, "กำลังซ่อม");
    await advance(buyer, job, "ได้รับอะไหล่แล้ว");
    await refused(tech, job, "กำลังซ่อม");
    expect((await advance(buyer, job, "เบิกอะไหล่แล้ว", { handoff: true })).status).toBe(waitingStatus(3));
    expect((await advance(tech, job, "กำลังซ่อม")).status).toBe("กำลังซ่อม");
  });
});

describe("going back", () => {
  it("lets QC send the work back for another repair", async () => {
    const { tech } = people;
    const job = await approvedJob();
    await issueParts(job);
    await advance(tech, job, "กำลังซ่อม");
    await advance(tech, job, "ทดสอบหลังซ่อม");
    await advance(tech, job, "ส่งกลับแก้ไข");
    // The repair and the check are recorded one after the other, each time.
    await refused(tech, job, "ผ่าน QC", { handoff: true });
    await advance(tech, job, inspectingStatus);
    expect((await advance(tech, job, "ผ่าน QC", { handoff: true })).status).toBe(waitingStatus(4));
  });

  it("lets only the manager move a job back to an earlier step, with a reason, keeping the history", async () => {
    const { tech, manager, cs } = people;
    const job = await approvedJob();
    await issueParts(job);
    await advance(tech, job, "กำลังซ่อม");
    const before = await history(job);
    await refused(tech, job, waitingStatus(1), { correction: true });
    await refused(cs, job, waitingStatus(1), { correction: true });
    await refused(manager, job, waitingStatus(1), { correction: true, note: "  " });
    // Only to an earlier step.
    await refused(manager, job, waitingStatus(5), { correction: true, note: "ข้ามไปส่งมอบ" });
    const after = await advance(manager, job, waitingStatus(1), { correction: true, note: "ช่างวิเคราะห์อาการผิด" });
    expect(after.status).toBe(waitingStatus(1));
    expect(await history(job)).toEqual([...before, waitingStatus(1)]);
    const { repairDatabase } = await import("@/app/admin/repairs/store");
    const overrides = await (await repairDatabase()).execute({
      sql: "SELECT u.note FROM repair_overrides o JOIN repair_updates u ON u.id=o.update_id WHERE u.job_id=?", args: [job] });
    expect(overrides.rows.map(row => row.note)).toEqual(["ช่างวิเคราะห์อาการผิด"]);
  });
});

describe("free of charge", () => {
  it("skips the quotation but still goes through billing before closing", async () => {
    const { cs, tech, finance } = people;
    const job = await intake(cs);
    await advance(tech, job, analysisStatus);
    expect((await advance(tech, job, noChargeStatus)).status).toBe(waitingStatus(2));
    await issueParts(job);
    expect((await repairAndDeliver(job)).status).toBe(waitingStatus(6));
    await refused(finance, job, "ปิดงานแล้ว");
    expect((await billAndClose(job)).status).toBe("ปิดงานแล้ว");
    expect(await history(job)).not.toContain(chargedStatus);
  });

  it("sends a free job back for a quotation when a cost turns up", async () => {
    const { cs, tech, sales } = people;
    const job = await intake(cs);
    await advance(tech, job, analysisStatus);
    await advance(tech, job, noChargeStatus);
    await issueParts(job);
    await advance(tech, job, "กำลังซ่อม");
    // Paid work waits for the customer's approval of the new quotation.
    expect((await advance(sales, job, chargedStatus)).status).toBe(chargedStatus);
    await refused(tech, job, "ผ่าน QC", { handoff: true });
    await priceQuotation(sales, job);
    expect((await advance(sales, job, approvedStatus)).status).toBe(waitingStatus(2));
  });

  it("lets sales, not the technician, send a free job back", async () => {
    const job = await intake(people.cs);
    await advance(people.tech, job, analysisStatus);
    await advance(people.tech, job, noChargeStatus);
    await refused(people.tech, job, chargedStatus);
  });
});

describe("customer confirming a quotation", () => {
  it("is refused while the quotation has no items, and accepted once it has", async () => {
    const { cs, tech, sales } = people;
    const job = await intake(cs);
    await advance(tech, job, analysisStatus);
    await advance(sales, job, chargedStatus);
    const before = await history(job);
    expect(await record(sales, job, approvedStatus)).toBe("emptyQuote");
    expect(await history(job)).toEqual(before);
    await priceQuotation(sales, job);
    expect((await advance(sales, job, approvedStatus)).status).toBe(waitingStatus(2));
  });

  it("can still be cancelled without items", async () => {
    const { cs, tech, sales } = people;
    const job = await intake(cs);
    await advance(tech, job, analysisStatus);
    await advance(sales, job, chargedStatus);
    expect((await advance(sales, job, cancelledStatus)).status).toBe(waitingStatus(5));
  });

  it("accepts an older job priced by an estimate instead of a quotation", async () => {
    const { cs, tech, sales } = people;
    const job = await intake(cs);
    await advance(tech, job, analysisStatus);
    await advance(sales, job, chargedStatus);
    const { repairDatabase } = await import("@/app/admin/repairs/store");
    const { latest } = await jobState(job);
    await (await repairDatabase()).execute({ sql: "INSERT INTO repair_estimates(update_id,amount_satang) VALUES (?,?)", args: [latest, 150000] });
    expect((await advance(sales, job, approvedStatus)).status).toBe(waitingStatus(2));
  });
});

describe("cancelled repair", () => {
  it("returns the instrument, bills the inspection fee, then closes", async () => {
    const { cs, tech, sales, finance } = people;
    const job = await intake(cs);
    await advance(tech, job, analysisStatus);
    await advance(sales, job, chargedStatus);
    // The customer declines: no parts and no repair, straight to returning the instrument.
    expect((await advance(sales, job, cancelledStatus)).status).toBe(waitingStatus(5));
    await refused(people.buyer, job, "เบิกอะไหล่แล้ว", { handoff: true });
    await refused(tech, job, "กำลังซ่อม");
    await refused(finance, job, "ออกใบแจ้งหนี้แล้ว");
    expect((await advance(cs, job, "ส่งมอบแล้ว", { handoff: true })).status).toBe(waitingStatus(6));
    expect((await billAndClose(job)).status).toBe("ปิดงานแล้ว");
    const statuses = await history(job);
    expect(statuses).not.toContain("กำลังซ่อม");
    expect(statuses).not.toContain(waitingStatus(2));
  });

  it("does not let the technician record the customer's decision", async () => {
    const job = await intake(people.cs);
    await advance(people.tech, job, analysisStatus);
    await advance(people.sales, job, chargedStatus);
    await refused(people.tech, job, cancelledStatus);
    await refused(people.tech, job, approvedStatus);
    expect(await record(people.sales, job, cancelledStatus)).toBe(job);
  });
});

describe("stage timings for the work pages", () => {
  it("reads a timing for every open job", async () => {
    const { readTimings, listJobs } = await import("@/app/admin/repairs/store");
    const job = await intake(people.cs);
    const timings = await readTimings(await listJobs());
    // Intake hands the job straight to the assessment stage (index 1).
    expect(timings[job]).toMatchObject({ stage: 1, state: "onTime" });
  });
});

describe("stage history for timings", () => {
  it("leaves out closed jobs", async () => {
    const { readStageHistory, repairDatabase } = await import("@/app/admin/repairs/store");
    const { randomUUID } = await import("node:crypto");
    const open = await intake(people.cs), closed = await intake(people.cs);
    const db = await repairDatabase();
    await db.execute({ sql: "INSERT INTO repair_updates (job_id,request_key,status,note) VALUES (?,?,?,?)", args: [closed, randomUUID(), "ปิดงานแล้ว", "ปิดงาน"] });
    const ids = new Set((await readStageHistory()).history.map(row => Number(row.job_id)));
    expect(ids.has(open)).toBe(true);
    expect(ids.has(closed)).toBe(false);
  });
});
