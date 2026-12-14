import { beforeAll, describe, expect, it } from "vitest";
import { analysisStatus } from "@/app/admin/repairs/findings";
import { jobNumber } from "@/app/admin/repairs/model";
import { repairDatabase, saveCustomerReview } from "@/app/admin/repairs/store";
import { readTrackingCode, regenerateTrackingCode, safeTrackingCode, trackedPhoto, trackJob } from "@/app/track/tracking-store";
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
