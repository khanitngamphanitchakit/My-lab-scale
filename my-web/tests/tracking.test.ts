import { beforeAll, describe, expect, it } from "vitest";
import { analysisStatus } from "@/app/admin/repairs/findings";
import { approvedStatus, cancelledStatus, chargedStatus, deliveryNote, jobNumber, senderFrom } from "@/app/admin/repairs/model";
import { repairDatabase, saveCustomerReview } from "@/app/admin/repairs/store";
import { readTrackingCode, regenerateTrackingCode, safeTrackingCode, trackedPhoto, trackJob } from "@/app/track/tracking-store";
import { waitingStatus } from "@/app/admin/repairs/permissions";
import { customerProgress } from "@/app/track/tracking";
import { advance, intake, jobState, team } from "./helpers";

let people: Awaited<ReturnType<typeof team>>;
beforeAll(async () => { people = await team(); });

let address = 0;
/** A different visitor for each test, so one test's failures never lock another. */
const visitor = () => `visitor-${++address}`;

/** Publishes an update to the customer, as staff do on the job page. */
async function publish(job: number, state: "draft" | "approved", message: string, photoIds: number[] = []) {
  const db = await repairDatabase();
  const version = Number((await db.execute({
    sql: "SELECT COALESCE(MAX(id),0) AS v FROM repair_customer_updates WHERE job_id=?", args: [job] })).rows[0].v);
  const { latest } = await jobState(job);
  expect(await saveCustomerReview(job, latest, version, {
    state, status: "กำลังตรวจอาการ", message, next_step: "", next_date: "", photoIds })).toBeNull();
}

describe("tracking code", () => {
  it("is issued once per job and stays the same", async () => {
    const job = await intake(people.cs);
    const code = await safeTrackingCode(job);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(await safeTrackingCode(job)).toBe(code);
    expect(await readTrackingCode(job)).toBe(code);
  });

  it("gives different jobs different codes", async () => {
    const codes = new Set<string>();
    for (let i = 0; i < 5; i++) codes.add((await safeTrackingCode(await intake(people.cs)))!);
    expect(codes.size).toBe(5);
  });

  it("stops the old code working once a new one is issued", async () => {
    const job = await intake(people.cs);
    const old = (await safeTrackingCode(job))!;
    const fresh = (await regenerateTrackingCode(job))!;
    expect(fresh).not.toBe(old);
    expect((await trackJob(jobNumber(job), old, visitor())).kind).toBe("notFound");
    expect((await trackJob(jobNumber(job), fresh, visitor())).kind).toBe("ok");
  });

  it("is not issued for a job that does not exist", async () => {
    expect(await regenerateTrackingCode(999_999)).toBeNull();
  });
});

describe("customer lookup", () => {
  it("finds the job with its number and code, typed in any common form", async () => {
    const job = await intake(people.cs);
    const code = (await safeTrackingCode(job))!;
    for (const [number, typed] of [[jobNumber(job), code], [String(job), code.toLowerCase()], [`mls${job}`, `${code.slice(0, 3)}-${code.slice(3)}`]]) {
      const result = await trackJob(number, typed, visitor());
      expect(result.kind, `${number} ${typed}`).toBe("ok");
    }
  });

  it("does not find the job with a wrong code or another job's code", async () => {
    const job = await intake(people.cs);
    const other = await intake(people.cs);
    const otherCode = (await safeTrackingCode(other))!;
    const code = (await safeTrackingCode(job))!;
    const wrong = code.slice(0, 5) + (code[5] === "A" ? "B" : "A");
    expect((await trackJob(jobNumber(job), wrong, visitor())).kind).toBe("notFound");
    expect((await trackJob(jobNumber(job), otherCode, visitor())).kind).toBe("notFound");
    expect((await trackJob(jobNumber(job), "", visitor())).kind).toBe("notFound");
  });

  it("does not find a deleted job", async () => {
    const job = await intake(people.cs);
    const code = (await safeTrackingCode(job))!;
    const { changeIntake } = await import("@/app/admin/repairs/store");
    const { latest } = await jobState(job);
    expect(await changeIntake(people.cs, job, latest, 0, null)).toBeNull();
    expect((await trackJob(jobNumber(job), code, visitor())).kind).toBe("notFound");
  });
});

describe("what the customer sees", () => {
  it("shows the step and only updates staff approved, without internal notes", async () => {
    const job = await intake(people.cs);
    await advance(people.tech, job, analysisStatus, { note: "บันทึกภายใน: ลูกค้ารายนี้ต่อราคายาก" });
    await publish(job, "draft", "ร่างที่ยังไม่อนุมัติ");
    await publish(job, "approved", "ช่างตรวจอาการเรียบร้อย");
    const result = await trackJob(jobNumber(job), (await safeTrackingCode(job))!, visitor());
    if (result.kind !== "ok") throw new Error(result.kind);
    expect(result.job.progress.current).toBe(1);
    expect(result.job.updates.map(u => u.message)).toEqual(["ช่างตรวจอาการเรียบร้อย"]);
    const shown = JSON.stringify(result);
    expect(shown).not.toContain("บันทึกภายใน");
    expect(shown).not.toContain("ร่างที่ยังไม่อนุมัติ");
    expect(shown).not.toContain("บริษัททดสอบ");
  });

  it("serves only photos attached to an approved update of that job", async () => {
    const job = await intake(people.cs);
    const db = await repairDatabase();
    const { latest } = await jobState(job);
    const photo = async () => Number((await db.execute({
      sql: "INSERT INTO repair_photos(update_id,image) VALUES (?,?) RETURNING id", args: [latest, Buffer.from("jpeg")] })).rows[0].id);
    const shared = await photo(), hidden = await photo(), draftOnly = await photo();
    await publish(job, "draft", "ร่าง", [draftOnly]);
    await publish(job, "approved", "รูปเครื่อง", [shared]);
    const code = (await safeTrackingCode(job))!;
    expect(await trackedPhoto(jobNumber(job), code, visitor(), shared)).toEqual(Buffer.from("jpeg"));
    expect(await trackedPhoto(jobNumber(job), code, visitor(), hidden)).toBeNull();
    expect(await trackedPhoto(jobNumber(job), code, visitor(), draftOnly)).toBeNull();
    expect(await trackedPhoto(jobNumber(job), "AAAAAA", visitor(), shared)).toBeNull();
  });
});

describe("times on the steps", () => {
  const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T03:00:00.000Z`;
  const walk = (...statuses: string[]) => customerProgress(statuses.map((status, i) => ({ status, at: day(i + 1) })));

  it("shows when passed steps finished and when the current one began", () => {
    const { current, times } = walk("รับเครื่องแล้ว", waitingStatus(1), analysisStatus, "รออนุมัติราคา", approvedStatus, waitingStatus(2));
    expect(current).toBe(2);
    expect(times).toEqual([day(2), day(6), day(6), null, null, null, null, null, null]);
  });
  it("dates the hand-over by its completion, not by when delivery got the job", () => {
    const { times } = walk("รับเครื่องแล้ว", waitingStatus(1), waitingStatus(5), "ส่งมอบแล้ว", waitingStatus(6));
    expect(times[6]).toBe(day(5));
    expect(times.slice(2, 6)).toEqual([null, null, null, null]); // Skipped steps have no time.
  });
  it("forgets the later steps when a job goes back", () => {
    const { current, times } = walk("รับเครื่องแล้ว", waitingStatus(3), "ผ่าน QC", waitingStatus(4), "กำลังซ่อม");
    expect(current).toBe(3);
    expect(times.slice(3, 6)).toEqual([day(5), null, null]);
  });
  it("times the repair and the quality check separately", () => {
    const { steps, current, times } = walk("รับเครื่องแล้ว", waitingStatus(3), "กำลังซ่อม", "ทดสอบหลังซ่อม", "ผ่าน QC", waitingStatus(4));
    expect(steps.slice(3, 5)).toEqual(["ซ่อม", "ตรวจสอบคุณภาพ"]);
    expect(current).toBe(5);
    // Parts end when the technician starts, not when the job reaches them.
    expect(times.slice(2, 6)).toEqual([day(3), day(4), day(6), day(6)]);
  });
  it("goes back to the repair when the check fails", () => {
    const { current, times } = walk("รับเครื่องแล้ว", "กำลังซ่อม", "ทดสอบหลังซ่อม", "ส่งกลับแก้ไข");
    expect(current).toBe(3);
    expect(times.slice(3, 5)).toEqual([day(2), null]);
  });
  it("explains a price that changed after the approval, and times the assessment from then", () => {
    const approved = ["รับเครื่องแล้ว", waitingStatus(1), chargedStatus, approvedStatus, waitingStatus(2), "กำลังซ่อม"];
    expect(walk(...approved.slice(0, 3)).priceChanged).toBe(false); // The first quotation is nothing new.
    const changed = walk(...approved, chargedStatus);
    expect(changed).toMatchObject({ current: 1, priceChanged: true });
    expect(changed.times[1]).toBe(day(7));
    const answered = walk(...approved, chargedStatus, approvedStatus, waitingStatus(2));
    expect(answered).toMatchObject({ current: 2, priceChanged: false });
    expect(answered.times[1]).toBe(day(9));
    expect(walk(...approved, chargedStatus, cancelledStatus, waitingStatus(5)).priceChanged).toBe(false);
    // A manager undoing a wrong press is not a new price.
    expect(walk(...approved, waitingStatus(1), chargedStatus).priceChanged).toBe(false);
  });
  it("follows the cancelled path to the end", () => {
    const { steps, times, done } = walk("รับเครื่องแล้ว", waitingStatus(1), "รออนุมัติราคา", cancelledStatus, waitingStatus(5), "ส่งมอบแล้ว", waitingStatus(6), "ปิดงานแล้ว");
    expect(done).toBe(true);
    expect(steps).toHaveLength(6);
    expect(times).toEqual([day(2), day(4), day(5), day(7), day(8), day(8)]);
  });
});

describe("who delivered it", () => {
  it("reads the sender back, never the staff remark", () => {
    expect(senderFrom(deliveryNote("ส่งมอบเครื่อง", "self", "  สมชาย   ใจดี ", "ลูกค้าบ่นเรื่องราคา"))).toBe("สมชาย ใจดี");
    expect(senderFrom(deliveryNote("ส่งคืนเครื่อง", "self", "สมชาย", ""))).toBe("สมชาย");
    expect(senderFrom("ส่งมอบเครื่องแล้ว · ส่งเอง · ผู้ส่ง สมชาย")).toBe("สมชาย");
    for (const method of ["pickup", "carrier"] as const) expect(senderFrom(deliveryNote("ส่งมอบเครื่อง", method, "", "ผู้ส่ง สมชาย"))).toBeNull();
    expect(senderFrom("ส่งมอบเครื่องแล้ว · ส่งเอง")).toBeNull(); // Hand-overs recorded before the name was asked for.
  });
  it("shows the customer the sender and the times, not the rest of the note", async () => {
    const job = await intake(people.cs);
    const db = await repairDatabase();
    const add = (status: string, note: string) => db.execute({ sql: "INSERT INTO repair_updates(job_id,request_key,status,note) VALUES (?,?,?,?)", args: [job, `t-${job}-${status}`, status, note] });
    const look = async () => {
      const result = await trackJob(jobNumber(job), (await safeTrackingCode(job))!, visitor());
      if (result.kind !== "ok") throw new Error(result.kind);
      return result.job;
    };
    await add(waitingStatus(5), "บันทึกภายใน");
    expect((await look()).sender).toBeNull();
    await add("ส่งมอบแล้ว", deliveryNote("ส่งมอบเครื่อง", "self", "สมชาย", "หมายเหตุลับ"));
    await add(waitingStatus(6), "บันทึกภายใน");
    const shown = await look();
    expect(shown.sender).toBe("สมชาย");
    expect(shown.progress.times[6]).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(JSON.stringify(shown)).not.toContain("หมายเหตุลับ");
    expect(JSON.stringify(shown)).not.toContain("บันทึกภายใน");
    // Sent back for repair: the old hand-over no longer counts.
    await add("ส่งกลับแก้ไข", "");
    expect((await look()).sender).toBeNull();
  });
});

describe("guessing protection", () => {
  it("locks a visitor out after more than 10 wrong tries, even with the right code", async () => {
    const job = await intake(people.cs);
    const code = (await safeTrackingCode(job))!;
    const wrong = code[0] === "A" ? "BBBBBB" : "AAAAAA";
    const guesser = visitor();
    for (let i = 0; i < 11; i++) expect((await trackJob(jobNumber(job), wrong, guesser)).kind).toBe("notFound");
    expect((await trackJob(jobNumber(job), code, guesser)).kind).toBe("locked");
    expect(await trackedPhoto(jobNumber(job), code, guesser, 1)).toBe("locked");
    // Someone else still gets in.
    expect((await trackJob(jobNumber(job), code, visitor())).kind).toBe("ok");
  });

  it("lets the visitor in again after 15 minutes", async () => {
    const job = await intake(people.cs);
    const code = (await safeTrackingCode(job))!;
    const guesser = visitor();
    for (let i = 0; i < 11; i++) await trackJob(jobNumber(job), "AAAAAA" === code ? "BBBBBB" : "AAAAAA", guesser);
    expect((await trackJob(jobNumber(job), code, guesser)).kind).toBe("locked");
    const db = await repairDatabase();
    await db.execute({ sql: "UPDATE repair_tracking_attempts SET created_at=? WHERE ip_hash=?",
      args: [new Date(Date.now() - 16 * 60_000).toISOString(), guesser] });
    expect((await trackJob(jobNumber(job), code, guesser)).kind).toBe("ok");
  });
});
