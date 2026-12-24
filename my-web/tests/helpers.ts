import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { writeStaff } from "@/app/admin/accounts/staff";
import type { Operator, Role } from "@/app/admin/repairs/permissions";
import { emptyLine, newQuotation } from "@/app/admin/repairs/quotation";
import { jobSummaryQuery, repairDatabase, saveQuotation, saveRepair } from "@/app/admin/repairs/store";

export const owner: Operator = { username: "owner", owner: true, roles: [] };

/** Creates an active staff account with these roles and returns it as the signed-in operator. */
export async function staff(username: string, roles: Role[]): Promise<Operator> {
  expect(await writeStaff(username, username, roles, "test-password-123", "")).toBe(true);
  return { username, owner: false, roles };
}

/** Every department, one account each, as the real company sets them up, plus the owner's account. */
export async function team() {
  const { setAdminPassword } = await import("@/lib/admin-db.mjs");
  await setAdminPassword("owner-password-123");
  return {
    cs: await staff("cs1", ["cs"]),
    tech: await staff("tech1", ["technician"]),
    sales: await staff("sales1", ["sales"]),
    buyer: await staff("buyer1", ["purchasing"]),
    delivery: await staff("delivery1", ["delivery"]),
    finance: await staff("finance1", ["finance"]),
    manager: await staff("manager1", ["manager"]),
  };
}

export async function jobState(job: number) {
  const db = await repairDatabase();
  const row = (await db.execute(jobSummaryQuery(job))).rows[0];
  return { status: String(row.status), latest: Number(row.latest) };
}

/** Every status recorded on the job, oldest first. */
export async function history(job: number) {
  const db = await repairDatabase();
  const { rows } = await db.execute({ sql: "SELECT status FROM repair_updates WHERE job_id=? ORDER BY id", args: [job] });
  return rows.map(row => String(row.status));
}

type Step = { handoff?: boolean; correction?: boolean; note?: string; photos?: Buffer[] };

/** Records a status on the job the way the job page does, and returns what saveRepair returned. */
export async function record(actor: Operator, job: number, status: string, step: Step = {}) {
  const { latest } = await jobState(job);
  return saveRepair({
    job, latest, customer: "", equipment: "", serial: "", status, note: step.note ?? "บันทึกทดสอบ",
    key: randomUUID(), photos: step.photos ?? [], kind: "", reference: "",
  }, actor, step.handoff ?? false, step.correction ?? false);
}

/** Records a status and checks it was accepted. */
export async function advance(actor: Operator, job: number, status: string, step: Step = {}) {
  const result = await record(actor, job, status, step);
  expect(result, `${actor.username} → ${status}`).toBe(job);
  return jobState(job);
}

/** Checks the status is refused and nothing was written. */
export async function refused(actor: Operator, job: number, status: string, step: Step = {}) {
  const before = await history(job);
  expect(await record(actor, job, status, step), `${actor.username} → ${status} should be refused`).toBe("forbidden");
  expect(await history(job)).toEqual(before);
}

/** Takes in an instrument the way the intake form does and returns the new job id. */
export async function intake(actor: Operator, customer = "บริษัททดสอบ จำกัด") {
  const id = await saveRepair({
    job: 0, latest: 0, customer, equipment: "เครื่องชั่ง AX-200", serial: "SN-001", status: "รับเครื่องแล้ว",
    note: "อาการ: ค่าไม่นิ่ง", key: randomUUID(), photos: [], kind: "", reference: "",
  }, actor, false, false);
  expect(typeof id).toBe("number");
  return id as number;
}

/** Saves a quotation with one priced line, which a job needs before the customer can confirm it. */
export async function priceQuotation(actor: Operator, job: number) {
  const quote = newQuotation("บริษัททดสอบ จำกัด", `QT-${job}`, "2026-12-15");
  quote.lines = [{ ...emptyLine(), description: "ค่าซ่อม", price: "1000.00" }];
  expect(await saveQuotation(actor, job, { version: 0, quote })).toBe(null);
}
