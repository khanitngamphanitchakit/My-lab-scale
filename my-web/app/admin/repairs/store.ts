import "server-only";
import { database } from "../../../lib/admin-db.mjs";
import { allowedChange, awaitingQuoteDecision, canManageIntake, canRecordEstimate, correctionTargets, handoffAfter, inspectionNextStatuses, invoicedStatus, waitingStatus, type Operator } from "./permissions";
import { inspectionPending, jobNumber, workflow } from "./model";
import { calculateQuote, money, newQuotation, type Quotation, type QuoteVersion } from "./quotation";
import { canEditQuotation, canSet } from "./permissions";
import type { Transaction } from "@libsql/client";

let initialization: Promise<unknown> | undefined;
async function repairDatabase() {
  const db = database();
  initialization ??= db.batch([
    `CREATE TABLE IF NOT EXISTS repair_jobs (
      id INTEGER PRIMARY KEY, customer TEXT NOT NULL, equipment TEXT NOT NULL, serial TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_intake_changes (
      job_id INTEGER PRIMARY KEY REFERENCES repair_jobs(id), version INTEGER NOT NULL,
      deleted INTEGER NOT NULL, changed_by TEXT NOT NULL)`,
    `CREATE VIEW IF NOT EXISTS active_repair_jobs AS
      SELECT j.*, COALESCE(c.version,0) AS version FROM repair_jobs j
      LEFT JOIN repair_intake_changes c ON c.job_id=j.id WHERE COALESCE(c.deleted,0)=0`,
    `CREATE TABLE IF NOT EXISTS repair_updates (
      id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES repair_jobs(id),
      request_key TEXT NOT NULL UNIQUE, status TEXT NOT NULL, note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    "CREATE INDEX IF NOT EXISTS repair_updates_job ON repair_updates(job_id,id)",
    `CREATE TABLE IF NOT EXISTS repair_estimates (
      update_id INTEGER PRIMARY KEY REFERENCES repair_updates(id),
      amount_satang INTEGER NOT NULL CHECK (amount_satang >= 0))`,
    `CREATE TABLE IF NOT EXISTS repair_quotations (job_id INTEGER PRIMARY KEY REFERENCES repair_jobs(id),
      version INTEGER NOT NULL, contents TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_quote_decisions (
      job_id INTEGER NOT NULL REFERENCES repair_jobs(id), quote_version INTEGER NOT NULL,
      decision TEXT NOT NULL CHECK(decision IN ('accepted','declined')), inspection_satang INTEGER,
      PRIMARY KEY(job_id,quote_version),
      CHECK((decision='accepted' AND inspection_satang IS NULL) OR
            (decision='declined' AND inspection_satang IS NOT NULL AND inspection_satang > 0)))`,
    `CREATE TABLE IF NOT EXISTS repair_actors (
      update_id INTEGER PRIMARY KEY REFERENCES repair_updates(id), username TEXT NOT NULL, roles TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_overrides (update_id INTEGER PRIMARY KEY REFERENCES repair_updates(id))`,
    `CREATE TABLE IF NOT EXISTS repair_photos (
      id INTEGER PRIMARY KEY, update_id INTEGER NOT NULL REFERENCES repair_updates(id), image BLOB NOT NULL)`,
    "CREATE INDEX IF NOT EXISTS repair_photos_update ON repair_photos(update_id)",
    `CREATE TABLE IF NOT EXISTS repair_references (
      update_id INTEGER PRIMARY KEY REFERENCES repair_updates(id), kind TEXT NOT NULL, reference TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_customer_updates (
      id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES repair_jobs(id),
      source_update INTEGER NOT NULL REFERENCES repair_updates(id),
      state TEXT NOT NULL CHECK(state IN ('draft','approved')), status TEXT NOT NULL,
      message TEXT NOT NULL, next_step TEXT NOT NULL, next_date TEXT NOT NULL,
      admin_id INTEGER NOT NULL REFERENCES admins(id),
      recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    "CREATE INDEX IF NOT EXISTS repair_customer_job ON repair_customer_updates(job_id,id)",
    `CREATE TABLE IF NOT EXISTS repair_customer_pictures (
      revision INTEGER NOT NULL REFERENCES repair_customer_updates(id),
      photo_id INTEGER NOT NULL REFERENCES repair_photos(id), PRIMARY KEY(revision,photo_id))`,
  ], "write").catch(error => { initialization = undefined; throw error; });
  await initialization;
  return db;
}

export type RepairJob = { id: number; customer: string; equipment: string; serial: string; status: string; updated: string; latest: number; version: number;
  decision: "accepted" | "declined" | null; decision_version: number | null; inspection_satang: number | null };
type Entry = { id: number; is_override: number; status: string; note: string; created_at: string; kind: string | null; reference: string | null; username: string | null; amount_satang: number | null };
type Photo = { id: number; update_id: number };
export type CustomerUpdate = {
  id: number; state: "draft" | "approved"; status: string; message: string;
  next_step: string; next_date: string; admin_id: number; recorded_at: string; photoIds: number[];
};

const summary = `SELECT j.*, u.status, u.id AS latest, u.created_at AS updated,
  d.decision, d.quote_version AS decision_version, d.inspection_satang FROM active_repair_jobs j
  LEFT JOIN repair_quote_decisions d ON d.job_id=j.id AND d.quote_version=(
    SELECT MAX(quote_version) FROM repair_quote_decisions WHERE job_id=j.id)
  JOIN repair_updates u ON u.id = (SELECT MAX(id) FROM repair_updates WHERE job_id = j.id)`;

export async function listJobs() {
  const db = await repairDatabase();
  return (await db.execute(summary + " ORDER BY u.id DESC")).rows as unknown as RepairJob[];
}

export async function readJob(id: number) {
  const db = await repairDatabase();
  const [jobs, entries, photos, customerUpdates, quotations] = await db.batch([
    {sql: summary + " WHERE j.id = ?", args: [id]},
    {sql: `SELECT u.id,u.status,u.note,u.created_at,r.kind,r.reference,a.username,e.amount_satang,
           EXISTS (SELECT 1 FROM repair_overrides o WHERE o.update_id=u.id) AS is_override FROM repair_updates u
           LEFT JOIN repair_actors a ON a.update_id=u.id
           LEFT JOIN repair_estimates e ON e.update_id=u.id
           LEFT JOIN repair_references r ON r.update_id=u.id WHERE u.job_id=? ORDER BY u.id DESC`, args: [id]},
    {sql: `SELECT p.id,p.update_id FROM repair_photos p JOIN repair_updates u ON u.id=p.update_id
           WHERE u.job_id=? ORDER BY p.id`, args: [id]},
    {sql: `SELECT c.*, (SELECT json_group_array(photo_id) FROM repair_customer_pictures
           WHERE revision=c.id) AS pictures FROM repair_customer_updates c
           WHERE c.job_id=? ORDER BY c.id DESC`, args: [id]},
    {sql:"SELECT version,contents FROM repair_quotations WHERE job_id=?", args:[id]},
  ], "read");
  if (!jobs.rows.length) return null;
  const revisions = customerUpdates.rows.map(row => ({
    ...row, photoIds: JSON.parse(String(row.pictures))
  })) as unknown as CustomerUpdate[];
  const saved = quotations.rows[0];
  const quotation: QuoteVersion | null = saved ? {version:Number(saved.version), quote:JSON.parse(String(saved.contents))} : null;
  return { quotation, job: jobs.rows[0] as unknown as RepairJob, entries: entries.rows as unknown as Entry[],
    photos: photos.rows as unknown as Photo[], revisions };
}

type ReviewInput = Pick<CustomerUpdate, "state" | "status" | "message" | "next_step" | "next_date" | "photoIds">;

export async function saveCustomerReview(job: number, source: number, version: number, input: ReviewInput) {
  const db = await repairDatabase();
  const tx = await db.transaction("write");
  try {
    const check = await tx.execute({
      sql: `SELECT (SELECT MAX(id) FROM repair_updates WHERE job_id=?) AS source,
                   (SELECT COALESCE(MAX(id),0) FROM repair_customer_updates WHERE job_id=?) AS version
            FROM active_repair_jobs WHERE id=?`,
      args: [job, job, job],
    });
    if (check.rows[0]?.source !== source || check.rows[0].version !== version) {
      return "ข้อมูลใบงานเปลี่ยนแล้ว กรุณาโหลดหน้าล่าสุดก่อนบันทึกอีกครั้ง";
    }
    const revision = await tx.execute({
      sql: `INSERT INTO repair_customer_updates(job_id,source_update,state,status,message,next_step,next_date,admin_id)
            VALUES (?,?,?,?,?,?,?,1)`,
      args: [job,source,input.state,input.status,input.message,input.next_step,input.next_date],
    });
    for (const id of input.photoIds) {
      const attached = await tx.execute({
        sql: `INSERT INTO repair_customer_pictures(revision,photo_id) SELECT ?,p.id FROM repair_photos p
              JOIN repair_updates u ON u.id=p.update_id WHERE p.id=? AND u.job_id=?`,
        args: [Number(revision.lastInsertRowid),id,job],
      });
      if (!attached.rowsAffected) return "ไม่พบรูปที่เลือกในใบงานนี้";
    }
    await tx.commit();
    return null;
  } finally { tx.close(); }
}

export async function readPhoto(id: number) {
  const db = await repairDatabase();
  const result = await db.execute({sql: `SELECT p.image FROM repair_photos p JOIN repair_updates u ON u.id=p.update_id
    JOIN active_repair_jobs j ON j.id=u.job_id WHERE p.id=?`, args: [id]});
  return result.rows[0]?.image as ArrayBuffer | undefined;
}

type RepairInput = { job: number; latest: number; customer: string; equipment: string; serial: string;
  status: string; note: string; key: string; photos: Buffer[]; kind: string; reference: string; estimateSatang?: number | null;
  quotation?: QuoteVersion | null; contact?: Pick<Quotation,"recipient"|"department"|"address"|"phone"|"email"> };

async function writeQuote(tx: Transaction, job: number, {version, quote}: QuoteVersion) {
  const declined = await tx.execute({sql:"SELECT 1 FROM repair_quote_decisions WHERE job_id=? AND decision='declined'", args:[job]});
  if (declined.rows.length) return false;
  const args = [JSON.stringify(quote), job, version];
  const result = version === 0
    ? await tx.execute({sql:`INSERT INTO repair_quotations(contents,job_id,version)
        SELECT ?,id,1 FROM active_repair_jobs WHERE id=? ON CONFLICT(job_id) DO NOTHING`,args:args.slice(0,2)})
    : await tx.execute({sql:`UPDATE repair_quotations SET contents=?,version=version+1
        WHERE job_id=? AND version=? AND job_id IN (SELECT id FROM active_repair_jobs)`,args});
  return result.rowsAffected === 1;
}

export async function decideQuotation(actor: Operator, job: number, latest: number, version: number,
  decision: "accepted" | "declined", fee: number | null) {
  const tx = await (await repairDatabase()).transaction("write");
  try {
    if (!actor.owner) {
      const staff = await tx.execute({sql:"SELECT roles FROM staff_accounts WHERE username=? AND active=1",args:[actor.username]});
      actor = {...actor, roles:JSON.parse(String(staff.rows[0]?.roles ?? "[]"))};
    }
    if (!canEditQuotation(actor)) return "บัญชีนี้ไม่มีสิทธิ์บันทึกคำตอบลูกค้า";
    const {rows} = await tx.execute({sql:summary + " WHERE j.id=?", args:[job]});
    const current = rows[0];
    if (current?.decision_version === version && current.decision === decision && current.inspection_satang === fee) return null;
    if (!current || current.latest !== latest || current.decision === "declined" || current.decision_version === version ||
        !awaitingQuoteDecision(String(current.status))) return "ใบงานเปลี่ยนแปลงแล้ว กรุณาเปิดข้อมูลล่าสุด";
    const document = await tx.execute({sql:"SELECT contents FROM repair_quotations WHERE job_id=? AND version=?",args:[job,version]});
    if (!document.rows.length) return "กรุณาเปิดใบเสนอราคาฉบับล่าสุดก่อนบันทึกคำตอบ";
    const quote: Quotation = JSON.parse(String(document.rows[0].contents));
    if (!quote.lines.length) return "กรุณาบันทึกใบเสนอราคาที่มีรายการก่อน";
    await tx.execute({sql:"INSERT INTO repair_quote_decisions(job_id,quote_version,decision,inspection_satang) VALUES (?,?,?,?)",
      args:[job,version,decision,fee]});
    const updates = fee === null
      ? [["อนุมัติราคาแล้ว", "ลูกค้ายืนยันใบเสนอราคา " + quote.number], [waitingStatus(2), "ส่งงานจัดการอะไหล่เพื่อดำเนินการซ่อม"]]
      : [[inspectionPending, `ลูกค้าไม่ยืนยันใบเสนอราคา ${quote.number} ยกเลิกซ่อม คิดเฉพาะค่าตรวจเช็ค ${money(fee)} บาท`]];
    for (const [status,note] of updates) {
      const entry = await tx.execute({sql:"INSERT INTO repair_updates(job_id,request_key,status,note) VALUES (?,?,?,?)",
        args:[job,`quote:${job}:${version}:${status}`,status,note]});
      await tx.execute({sql:"INSERT INTO repair_actors(update_id,username,roles) VALUES (?,?,?)",
        args:[Number(entry.lastInsertRowid),actor.username,JSON.stringify(actor.owner ? ["admin"] : actor.roles)]});
    }
    await tx.commit();
    return null;
  } finally { tx.close(); }
}

export async function saveQuotation(actor: Operator, job: number, data: QuoteVersion) {
  const tx = await (await repairDatabase()).transaction("write");
  try {
    if (!actor.owner) {
      const staff = await tx.execute({sql:"SELECT roles FROM staff_accounts WHERE username=? AND active=1",args:[actor.username]});
      actor = {...actor,roles:JSON.parse(String(staff.rows[0]?.roles ?? "[]"))};
    }
    if (!canEditQuotation(actor)) return "บัญชีนี้ไม่มีสิทธิ์แก้ไขใบเสนอราคา";
    if (!await writeQuote(tx,job,data)) return "ใบเสนอราคามีการเปลี่ยนแปลง กรุณาโหลดข้อมูลล่าสุด";
    await tx.commit();
    return null;
  } finally { tx.close(); }
}

type IntakeFields = Pick<RepairInput, "customer" | "equipment" | "serial" | "note" | "reference">;

export async function changeIntake(actor: Operator, job: number, latest: number, version: number, edit: IntakeFields | null) {
  const db = await repairDatabase();
  const tx = await db.transaction("write");
  try {
    const {rows} = await tx.execute({sql: `SELECT j.version, u.id AS first_id,
        (SELECT MAX(id) FROM repair_updates WHERE job_id=j.id) AS latest
      FROM active_repair_jobs j JOIN repair_updates u ON u.job_id=j.id
      WHERE j.id=? ORDER BY u.id LIMIT 1`, args:[job]});
    const row = rows[0];
    if (!row) return "ไม่พบใบงานนี้";
    if (!actor.owner) {
      const account = await tx.execute({sql:"SELECT roles FROM staff_accounts WHERE username=? AND active=1", args:[actor.username]});
      actor = {...actor, roles: JSON.parse(String(account.rows[0]?.roles ?? "[]"))};
    }
    if (!canManageIntake(actor)) return "บัญชีนี้ไม่มีสิทธิ์แก้ไขหรือลบใบงานนี้";
    if (row.version !== version || row.latest !== latest) return "ใบงานมีการเปลี่ยนแปลง กรุณาโหลดข้อมูลล่าสุดก่อนลองอีกครั้ง";
    if (edit) {
      await tx.execute({sql:"UPDATE repair_jobs SET customer=?,equipment=?,serial=? WHERE id=?", args:[edit.customer,edit.equipment,edit.serial,job]});
      await tx.execute({sql:"UPDATE repair_updates SET note=? WHERE id=?", args:[edit.note,row.first_id]});
      if (edit.reference) {
        await tx.execute({sql:`INSERT INTO repair_references(update_id,kind,reference) VALUES (?,?,?)
          ON CONFLICT(update_id) DO UPDATE SET reference=excluded.reference`, args:[row.first_id,workflow[0].records[0],edit.reference]});
      } else {
        await tx.execute({sql:"DELETE FROM repair_references WHERE update_id=?", args:[row.first_id]});
      }
    }
    await tx.execute({sql:`INSERT INTO repair_intake_changes(job_id,version,deleted,changed_by) VALUES (?,?,?,?)
      ON CONFLICT(job_id) DO UPDATE SET version=excluded.version,deleted=excluded.deleted,changed_by=excluded.changed_by`,
      args:[job,version+1,edit ? 0 : 1,actor.username]});
    await tx.commit();
    return null;
  } finally { tx.close(); }
}

export async function saveRepair(input: RepairInput, actor: Operator, handoff: boolean, correction: boolean) {
  const db = await repairDatabase();
  const tx = await db.transaction("write");
  try {
    const seen = await tx.execute({sql: `SELECT j.id FROM repair_updates u LEFT JOIN active_repair_jobs j ON j.id=u.job_id
      WHERE u.request_key=?`, args: [input.key]});
    if (seen.rows.length) return seen.rows[0].id === null ? null : Number(seen.rows[0].id);
    let jobId = input.job;
    let current: string | null = null;
    let inspectionFee: number | null = null;
    if (jobId) {
      const result = await tx.execute({sql: summary + " WHERE j.id=?", args: [jobId]});
      if (result.rows[0]?.latest !== input.latest) return null;
      current = String(result.rows[0].status);
      if (result.rows[0].inspection_satang != null) {
        inspectionFee = Number(result.rows[0].inspection_satang);
        if (correction || !inspectionNextStatuses(current).includes(input.status) || input.quotation || input.estimateSatang != null) return "forbidden";
      }
    }
    if (!actor.owner) {
      const account = await tx.execute({sql:"SELECT roles FROM staff_accounts WHERE username=? AND active=1",args:[actor.username]});
      if (!account.rows.length) return "forbidden";
      actor = {...actor,roles:JSON.parse(String(account.rows[0].roles))};
    }
    const nextStage = handoffAfter.indexOf(input.status) + 1;
    if (input.estimateSatang != null && (correction || !current || !canRecordEstimate(actor,current,input.status))) return "forbidden";
    if (correction) {
      if (!actor.roles.includes("manager") || !current || handoff || !input.note.trim() ||
          !correctionTargets(current).includes(input.status)) return "forbidden";
    } else {
      const permitted = inspectionFee === null ? allowedChange(actor,current,input.status) : canSet(actor,input.status);
      if (!permitted || (handoff && !nextStage)) return "forbidden";
    }
    if (!jobId) {
      const result = await tx.execute({sql: "INSERT INTO repair_jobs(customer,equipment,serial) VALUES (?,?,?)",
        args: [input.customer, input.equipment, input.serial]});
      jobId = Number(result.lastInsertRowid);
      if (input.contact && Object.values(input.contact).some(Boolean)) {
        const date = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Bangkok"}).format(new Date());
        const quote = {...newQuotation(input.customer,"QT-"+jobNumber(jobId),date), ...input.contact};
        await writeQuote(tx,jobId,{version:0,quote});
      }
    }
    if (input.quotation) {
      if (!current || correction || !canEditQuotation(actor)) return "forbidden";
      if (!await writeQuote(tx,jobId,input.quotation)) return null;
    }
    const inspectionBill = inspectionFee !== null && input.status === invoicedStatus;
    const note = inspectionBill ? `ออกบิลค่าตรวจเช็ค ${money(inspectionFee)} บาท\n${input.note}` : input.note;
    const entry = await tx.execute({sql: "INSERT INTO repair_updates(job_id,request_key,status,note) VALUES (?,?,?,?)",
      args: [jobId, input.key, input.status, note]});
    let estimateSatang = input.estimateSatang;
    if (estimateSatang == null && current && !correction && canRecordEstimate(actor,current,input.status)) {
      let quote = input.quotation?.quote;
      if (!quote) {
        const result = await tx.execute({sql:"SELECT contents FROM repair_quotations WHERE job_id=?", args:[jobId]});
        if (result.rows.length) quote = JSON.parse(String(result.rows[0].contents)) as Quotation;
      }
      if (quote?.lines.length) estimateSatang = calculateQuote(quote)?.base;
    }
    if (estimateSatang != null) {
      await tx.execute({sql: "INSERT INTO repair_estimates(update_id,amount_satang) VALUES (?,?)",
        args: [Number(entry.lastInsertRowid), estimateSatang]});
    }
    if (correction) await tx.execute({sql: "INSERT INTO repair_overrides(update_id) VALUES (?)", args: [Number(entry.lastInsertRowid)]});
    const auditSql = "INSERT INTO repair_actors(update_id,username,roles) VALUES (?,?,?)";
    const roles = JSON.stringify(actor.owner ? ["admin"] : actor.roles);
    await tx.execute({sql:auditSql,args:[Number(entry.lastInsertRowid),actor.username,roles]});
    const reference = input.reference || (inspectionBill ? "INS-" + jobNumber(jobId) : "");
    if (reference) {
      await tx.execute({sql: "INSERT INTO repair_references(update_id,kind,reference) VALUES (?,?,?)",
        args: [Number(entry.lastInsertRowid), inspectionBill ? "ใบแจ้งหนี้ค่าตรวจเช็ค" : input.kind, reference]});
    }
    for (const image of input.photos) {
      await tx.execute({sql: "INSERT INTO repair_photos(update_id,image) VALUES (?,?)", args: [Number(entry.lastInsertRowid),image]});
    }
    if (handoff || nextStage === 1) {
      const next = await tx.execute({sql:"INSERT INTO repair_updates(job_id,request_key,status,note) VALUES (?,?,?,?)",
        args:[jobId,input.key + ":next",waitingStatus(nextStage),nextStage === 1 ? "ส่งงานให้ช่างเทคนิคตรวจอาการ" : "ส่งงานให้ " + workflow[nextStage].role]});
      await tx.execute({sql:auditSql,args:[Number(next.lastInsertRowid),actor.username,roles]});
    }
    await tx.commit();
    return jobId;
  } finally {
    tx.close();
  }
}
