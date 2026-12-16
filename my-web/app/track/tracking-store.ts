import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { repairDatabase } from "../admin/repairs/store";
import { billingStage, cancelledStatus, deliveredStatus, jobNumber, noChargeStatus, returnStage, senderFrom, stageOf, workflow } from "../admin/repairs/model";
import { billsNothing } from "../admin/repairs/quotation";
import type { AppTransaction } from "../../lib/postgres.mjs";
import { customerProgress, generateCode, normalizeCode, parseJobNumber, type Progress } from "./tracking";

const maxFailures = 10;
/** Site-wide ceiling: guesses spread over many addresses stop here, and so do the writes they cause. */
const maxSiteFailures = 100;
const lockMinutes = 15;
const keepAttemptsMs = 24 * 60 * 60 * 1000;

type Executor = Pick<AppTransaction, "execute">;

async function insertCode(db: Executor, jobId: number): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    const result = await db.execute({
      sql: "INSERT INTO repair_tracking_codes(job_id,code,created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING RETURNING code",
      args: [jobId, code, new Date().toISOString()],
    });
    if (result.rows.length) return code;
  }
  throw new Error("Could not issue a unique tracking code");
}


/** The job's code; jobs created before tracking existed get one now. */
export async function readTrackingCode(jobId: number): Promise<string> {
  const db = await repairDatabase();
  const read = async () => (await db.execute({ sql: "SELECT code FROM repair_tracking_codes WHERE job_id=?", args: [jobId] })).rows[0];
  const row = await read();
  if (row) return String(row.code);
  try {
    return await insertCode(db, jobId);
  } catch (error) {
    const raced = await read(); // Another request issued it first.
    if (raced) return String(raced.code);
    throw error;
  }
}

/** The job's code, or null when tracking is unavailable (e.g. its migration is not applied yet). Never throws. */
export async function safeTrackingCode(jobId: number): Promise<string | null> {
  try {
    return await readTrackingCode(jobId);
  } catch (error) {
    console.error("Customer tracking unavailable:", error);
    return null;
  }
}

/** Replaces a leaked code; the old one stops working at once. Null when the job does not exist or was deleted. */
export async function regenerateTrackingCode(jobId: number): Promise<string | null> {
  const db = await repairDatabase();
  const tx = await db.transaction("write");
  try {
    const job = await tx.execute({ sql: "SELECT id FROM active_repair_jobs WHERE id=?", args: [jobId] });
    if (!job.rows.length) return null;
    await tx.execute({ sql: "DELETE FROM repair_tracking_codes WHERE job_id=?", args: [jobId] });
    const code = await insertCode(tx, jobId);
    await tx.commit();
    return code;
  } finally {
    await tx.close();
  }
}

export function hashIp(ip: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Configure SESSION_SECRET for customer tracking.");
  return createHmac("sha256", secret).update(ip).digest("hex");
}

export type TrackedUpdate = { status: string; message: string; next_step: string; next_date: string; recorded_at: string; photoIds: number[] };
export type TrackedJob = { jobNo: string; equipment: string; serial: string; progress: Progress; /** Our staff member who delivered it; null when picked up, sent by carrier, or not delivered. */ sender: string | null; updates: TrackedUpdate[] };
export type TrackResult = { kind: "ok"; job: TrackedJob } | { kind: "notFound" } | { kind: "locked" };

type Verified = { kind: "ok"; id: number; equipment: string; serial: string } | { kind: "notFound" } | { kind: "locked" };

async function verify(jobInput: string, codeInput: string, ipHash: string): Promise<Verified> {
  const db = await repairDatabase();
  const now = Date.now();
  const since = new Date(now - lockMinutes * 60 * 1000).toISOString();
  const failures = (await db.execute({
    sql: `SELECT COUNT(*) AS site, COUNT(CASE WHEN ip_hash=? THEN 1 END) AS mine
      FROM repair_tracking_attempts WHERE created_at>?`, args: [ipHash, since],
  })).rows[0];
  if (Number(failures.mine) > maxFailures || Number(failures.site) >= maxSiteFailures) return { kind: "locked" };

  const id = parseJobNumber(jobInput);
  const code = normalizeCode(codeInput);
  const row = id && code ? (await db.execute({
    sql: `SELECT j.id,j.equipment,j.serial,t.code FROM active_repair_jobs j
      JOIN repair_tracking_codes t ON t.job_id=j.id WHERE j.id=?`, args: [id],
  })).rows[0] : undefined;
  const expected = Buffer.from(row ? String(row.code) : "------");
  const given = Buffer.from((code ?? "").padEnd(expected.length, "-").slice(0, expected.length));
  if (row && code && timingSafeEqual(expected, given)) {
    return { kind: "ok", id: Number(row.id), equipment: String(row.equipment), serial: String(row.serial) };
  }
  // One short write per failure; old rows are pruned only on an address's first failure in the window.
  const record = { sql: "INSERT INTO repair_tracking_attempts(ip_hash,created_at) VALUES (?,?)", args: [ipHash, new Date(now).toISOString()] };
  if (Number(failures.mine) === 0) {
    await db.batch([record, { sql: "DELETE FROM repair_tracking_attempts WHERE created_at<?", args: [new Date(now - keepAttemptsMs).toISOString()] }], "write");
  } else {
    await db.execute(record);
  }
  return { kind: "notFound" };
}

/** What the customer may see: progress and staff-approved updates only. */
export async function trackJob(jobInput: string, codeInput: string, ipHash: string): Promise<TrackResult> {
  const found = await verify(jobInput, codeInput, ipHash);
  if (found.kind !== "ok") return found;
  const db = await repairDatabase();
  // Notes are internal: only a hand-over's note is read, and only the sender's name is taken from it;
  // from a decision on the price, only whether there is anything to pay.
  const history = (await db.execute({
    sql: "SELECT status,created_at,CASE WHEN status=? THEN note END AS handover, CASE WHEN status IN (?,?) THEN note END AS decision FROM repair_updates WHERE job_id=? ORDER BY id", args: [deliveredStatus, cancelledStatus, noChargeStatus, found.id],
  })).rows.map(r => ({ status: String(r.status), free: r.decision != null && billsNothing({ status: String(r.status), note: String(r.decision) }), at: new Date(String(r.created_at)).toISOString(), handover: r.handover == null ? null : String(r.handover) }));
  const stage = workflow.indexOf(stageOf(history.at(-1)?.status ?? "")!);
  const handover = history.findLast(entry => entry.handover !== null)?.handover;
  // Sent back to an earlier stage: the old hand-over no longer counts.
  const sender = handover && (stage >= billingStage || (stage === returnStage && history.at(-1)?.status === deliveredStatus)) ? senderFrom(handover) : null;
  const revisions = await db.execute({
    sql: `SELECT id,status,message,next_step,next_date,recorded_at FROM repair_customer_updates
      WHERE job_id=? AND state='approved' ORDER BY id DESC`, args: [found.id],
  });
  const pictures = await db.execute({
    sql: `SELECT cp.revision,cp.photo_id FROM repair_customer_pictures cp
      JOIN repair_customer_updates r ON r.id=cp.revision WHERE r.job_id=? AND r.state='approved' ORDER BY cp.photo_id`,
    args: [found.id],
  });
  const updates = revisions.rows.map(r => ({
    status: String(r.status), message: String(r.message), next_step: String(r.next_step), next_date: String(r.next_date),
    recorded_at: new Date(String(r.recorded_at)).toISOString(),
    photoIds: pictures.rows.filter(p => Number(p.revision) === Number(r.id)).map(p => Number(p.photo_id)),
  }));
  return {
    kind: "ok",
    job: {
      jobNo: jobNumber(found.id), equipment: found.equipment, serial: found.serial,
      progress: customerProgress(history), sender, updates,
    },
  };
}

/** A photo the customer may see: only one attached to an approved update of this job. */
export async function trackedPhoto(jobInput: string, codeInput: string, ipHash: string, photoId: number): Promise<Buffer | "locked" | null> {
  const found = await verify(jobInput, codeInput, ipHash);
  if (found.kind === "locked") return "locked";
  if (found.kind !== "ok") return null;
  const db = await repairDatabase();
  const result = await db.execute({
    sql: `SELECT p.image FROM repair_customer_pictures cp JOIN repair_customer_updates r ON r.id=cp.revision
      JOIN repair_photos p ON p.id=cp.photo_id WHERE r.job_id=? AND r.state='approved' AND cp.photo_id=? LIMIT 1`,
    args: [found.id, photoId],
  });
  const image = result.rows[0]?.image;
  return image ? Buffer.from(image as ArrayBuffer) : null;
}
