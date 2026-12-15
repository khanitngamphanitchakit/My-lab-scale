import "server-only";
import { refreshOperator } from "../accounts/staff";
import type { AppTransaction } from "../../../lib/postgres.mjs";
import { canOpenJob, canRequestParts, hasAccess, operatorName, waitingStatus, type Operator } from "./permissions";
import { jobSummaryQuery, repairDatabase } from "./store";
import { approvedStatus, jobNumber, keptQuoteKind, noChargeStatus, partsStage, workflow } from "./model";
import { nextPartCode } from "../stock/store";

// Approvals and free assessments, each allowing one part request; keeping the earlier quotation allows none.
const roundsSql = `SELECT COUNT(*) FROM repair_updates u WHERE u.job_id=? AND u.status IN (?,?)
  AND NOT EXISTS (SELECT 1 FROM repair_references r WHERE r.update_id=u.id AND r.kind=?)`;
const roundsArgs = (job: number) => [job, approvedStatus, noChargeStatus, keptQuoteKind];

export async function readJobParts(actor: Operator, job: number, status: string) {
  if (!canOpenJob(actor, status) || !(actor.owner || actor.roles.some(r => r === "technician" || r === "purchasing"))) return null;
  const db = await repairDatabase();
  const [[stock, requests, orders, decisions], photos] = await Promise.all([db.batch([
    {sql:"SELECT code,name,brand,model,on_hand,updated_at FROM part_stock ORDER BY name,brand,model,code", args:[]},
    {sql:`SELECT request_key,part_code,part_name,quantity,requested_by,requested_at,status,handled_by FROM part_requests
      WHERE job_id=? ORDER BY requested_at DESC,request_key`, args:[job]},
    {sql:`SELECT l.part_code,o.number FROM purchase_order_lines l JOIN purchase_orders o ON o.id=l.po_id
      WHERE l.status='ordered' AND l.part_code IN (SELECT part_code FROM part_requests WHERE job_id=?) ORDER BY o.number`, args:[job]},
    {sql:`SELECT (${roundsSql}) AS n`, args:roundsArgs(job)},
  ], "read"), photographedParts()]);
  const ordered = new Map<string, string>();
  for (const row of orders.rows) if (!ordered.has(String(row.part_code))) ordered.set(String(row.part_code), String(row.number));
  return {
    photos,
    /** Requests staff may send: one per approval (or free assessment), so a later approved extra cost allows one more. */
    rounds: Number(decisions.rows[0]?.n ?? 0),
    stock: stock.rows.map(row => ({code:String(row.code), name:[row.name,row.brand,row.model].filter(Boolean).join(" · "), on_hand:Number(row.on_hand), updated_at:row.updated_at == null ? null : String(row.updated_at)})),
    requests: requests.rows.map(row => ({
      request_key:String(row.request_key), part_code:String(row.part_code), part_name:String(row.part_name),
      quantity:Number(row.quantity), requested_by:String(row.requested_by), requested_at:String(row.requested_at),
      status:String(row.status ?? "pending"), handled_by:row.handled_by == null ? null : String(row.handled_by),
      ordered_po:ordered.get(String(row.part_code)) ?? null,
    })),
  };
}

export type PartRequestLine = { code: string; quantity: number; shownStock: number; key: string };

// All lines of one form are saved together, or none of them. Each line has its own key so a resend is not saved twice.
export async function requestParts(actor: Operator, job: number, lines: PartRequestLine[]) {
  if (!Number.isSafeInteger(job) || job < 1 || !lines.length || lines.length > 50) return "กรุณาเลือกอะไหล่อย่างน้อย 1 รายการ";
  for (const line of lines) {
    if (!line.code || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 2147483647 || !/^[a-f\d-]{36}$/i.test(line.key)) {
      return "กรุณาเลือกอะไหล่และระบุจำนวนเต็มที่มากกว่า 0 ทุกรายการ";
    }
  }
  if (new Set(lines.map(line => line.code)).size !== lines.length) return "มีอะไหล่ซ้ำกันในรายการ กรุณารวมเป็นบรรทัดเดียว";
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx, actor);
    const current = (await tx.execute(jobSummaryQuery(job))).rows[0];
    if (!active || !current || !canRequestParts(active, String(current.status), typeof current.quotationStatus === "string" ? current.quotationStatus : null)) {
      return "ขอเบิกได้เฉพาะใบงานที่ลูกค้ายืนยันใบเสนอราคาแล้วหรือไม่มีค่าใช้จ่าย และบัญชีมีสิทธิ์เบิก";
    }
    // One request per approval of the job (the first approval or free assessment, then each approved extra cost), for everyone.
    // A request purchasing rejected in full does not count.
    // A resend of this same form (same keys) is still accepted. One form shares one requested_at.
    const used = await tx.execute({sql:`SELECT
        (SELECT COUNT(DISTINCT requested_at) FROM part_requests WHERE job_id=? AND status<>'rejected'
          AND request_key NOT IN (${lines.map(() => "?").join(",")})) AS sent,
        (${roundsSql}) AS rounds`,
      args:[job, ...lines.map(line => line.key), ...roundsArgs(job)]});
    if (Number(used.rows[0].sent) >= Number(used.rows[0].rounds)) return "ใบงานนี้ส่งคำขอเบิกอะไหล่ไปแล้ว ส่งซ้ำไม่ได้";
    const now = new Date().toISOString();
    let saved = 0;
    for (const {code, quantity, shownStock, key} of lines) {
      const previous = (await tx.execute({sql:"SELECT job_id,part_code,quantity,requested_by FROM part_requests WHERE request_key=?", args:[key]})).rows[0];
      if (previous) {
        if (previous.job_id === job && previous.part_code === code && previous.quantity === quantity && previous.requested_by === active.username) continue;
        return "กรุณาเปิดแบบฟอร์มใหม่";
      }
      const part = (await tx.execute({sql:"SELECT name,brand,model,on_hand FROM part_stock WHERE code=?", args:[code]})).rows[0];
      if (!part) return `ไม่พบอะไหล่รหัส ${code}`;
      if (part.on_hand !== shownStock) return `สต๊อกของ ${code} เปลี่ยนเป็น ${part.on_hand} แล้ว กรุณาตรวจยอดล่าสุดแล้วส่งคำขออีกครั้ง`;
      const name = [part.name, part.brand, part.model].filter(Boolean).join(" · ");
      await tx.execute({sql:`INSERT INTO part_requests(request_key,job_id,part_code,part_name,quantity,stock_at_request,requested_by,requested_at)
        VALUES (?,?,?,?,?,?,?,?)`, args:[key,job,code,name,quantity,part.on_hand,active.username,now]});
      saved++;
    }
    if (saved) await tx.commit();
    return null;
  } finally { await tx.close(); }
}

// Statuses of a job that purchasing is still working on.
const partsStatuses = [...workflow[partsStage].options, waitingStatus(partsStage)];

async function currentStatus(tx: AppTransaction, job: number) {
  const row = (await tx.execute({sql:"SELECT id,status FROM repair_updates WHERE job_id=? ORDER BY id DESC LIMIT 1", args:[job]})).rows[0];
  return row ? {id:Number(row.id), status:String(row.status)} : null;
}

async function addStatus(tx: AppTransaction, actor: Operator, job: number, key: string, status: string, note: string) {
  const entry = await tx.execute({sql:"INSERT INTO repair_updates(job_id,request_key,status,note) VALUES (?,?,?,?) RETURNING id",
    args:[job, key, status, note]});
  await tx.execute({sql:"INSERT INTO repair_actors(update_id,username,roles) VALUES (?,?,?)",
    args:[Number(entry.rows[0].id), actor.username, JSON.stringify(actor.owner ? ["admin"] : actor.roles)]});
}

/** A new purchase order covers parts a job asked for: the job now waits for them, and the technician sees why. */
export async function markJobsWaitingForOrder(tx: AppTransaction, actor: Operator, codes: string[], poNumber: string) {
  if (!codes.length) return;
  const {rows} = await tx.execute({sql:`SELECT DISTINCT job_id FROM part_requests
    WHERE COALESCE(status,'pending')='pending' AND job_id IN (SELECT id FROM active_repair_jobs) AND part_code IN (${codes.map(() => "?").join(",")}) ORDER BY job_id`, args:codes});
  for (const row of rows) {
    const job = Number(row.job_id);
    const current = await currentStatus(tx, job);
    if (!current || !partsStatuses.includes(current.status) || current.status === "รออะไหล่") continue;
    await addStatus(tx, actor, job, `po:${poNumber}:${job}`, "รออะไหล่", `สั่งซื้ออะไหล่ที่ขาดแล้ว ใบสั่งซื้อ ${poNumber} รอของเข้าแล้วฝ่ายจัดซื้อจะเบิกให้`);
  }
}

/**
 * Once purchasing has dealt with every request of a job and issued at least one part,
 * the job goes back to the technician, who presses "เริ่มซ่อม".
 */
export async function returnJobWhenPartsIssued(tx: AppTransaction, actor: Operator, job: number) {
  const current = await currentStatus(tx, job);
  if (!current || !partsStatuses.includes(current.status)) return;
  if (!(await tx.execute({sql:"SELECT id FROM active_repair_jobs WHERE id=?", args:[job]})).rows[0]) return;
  const count = (await tx.execute({sql:`SELECT
      SUM(CASE WHEN COALESCE(status,'pending')='pending' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status='issued' THEN 1 ELSE 0 END) AS issued
    FROM part_requests WHERE job_id=?`, args:[job]})).rows[0];
  const pending = Number(count?.pending ?? 0), issued = Number(count?.issued ?? 0);
  if (pending > 0 || issued < 1) return;
  await addStatus(tx, actor, job, `parts-issued:${current.id}`, "เบิกอะไหล่แล้ว", `ฝ่ายจัดซื้อเบิกอะไหล่ครบตามคำขอแล้ว (${issued} รายการ)`);
  await addStatus(tx, actor, job, `parts-issued:${current.id}:next`, waitingStatus(partsStage + 1), "ส่งงานให้ช่างเทคนิค กด “เริ่มซ่อม” เมื่อเริ่มงาน");
}

/** Codes of parts that have a photo; empty until the part_photos table exists. */
export async function photographedParts(): Promise<string[]> {
  try {
    const {rows} = await (await repairDatabase()).execute("SELECT part_code FROM part_photos");
    return rows.map(row => String(row.part_code));
  } catch { return []; }
}

export type NewPartFields = { name: string; brand: string; model: string };

/**
 * A technician asks for a part the stock list does not have yet: it is added with no stock and its photo,
 * so purchasing can see what to buy. The request itself is sent with the rest of the form.
 */
export async function addRequestedPart(actor: Operator, job: number, fields: NewPartFields, image: Buffer) {
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx, actor);
    const current = (await tx.execute(jobSummaryQuery(job))).rows[0];
    if (!active || !current || !canRequestParts(active, String(current.status), typeof current.quotationStatus === "string" ? current.quotationStatus : null)) {
      return "เพิ่มอะไหล่ได้เฉพาะใบงานที่ขอเบิกได้และบัญชีมีสิทธิ์เบิก";
    }
    const same = (await tx.execute({sql:"SELECT code FROM part_stock WHERE lower(name)=lower(?) AND lower(brand)=lower(?) AND lower(model)=lower(?)",
      args:[fields.name, fields.brand, fields.model]})).rows[0];
    if (same) return `มีอะไหล่นี้ในระบบแล้ว รหัส ${String(same.code)} กรุณาเลือกจากรายการ`;
    const code = await nextPartCode(tx);
    const now = new Date().toISOString();
    await tx.execute({sql:`INSERT INTO part_stock(code,name,brand,model,shelf,unit,min_stock,unit_cost_satang,on_hand,updated_at,source)
      VALUES (?,?,?,?,'','ชิ้น',0,NULL,0,?,?)`, args:[code, fields.name, fields.brand, fields.model, now, `ช่างเพิ่มจากใบงาน ${jobNumber(job)}`]});
    try {
      await storePartPhoto(tx, code, image, operatorName(active));
    } catch { return "ระบบยังไม่พร้อมเก็บรูปอะไหล่ กรุณาแจ้งผู้ดูแลระบบ"; }
    await tx.commit();
    return {code, name:[fields.name, fields.brand, fields.model].filter(Boolean).join(" · "), on_hand:0, updated_at:now};
  } finally { await tx.close(); }
}

export async function readPartPhoto(actor: Operator, code: string) {
  if (!actor.owner && !hasAccess(actor, "stock") && !actor.roles.includes("technician")) return undefined;
  try {
    const row = (await (await repairDatabase()).execute({sql:"SELECT image,taken_at FROM part_photos WHERE part_code=?", args:[code]})).rows[0];
    return row ? {image: row.image as ArrayBuffer, stamp: String(row.taken_at)} : undefined;
  } catch { return undefined; }
}

/** Adds or replaces the photo of a part, inside the caller's transaction. */
export async function storePartPhoto(tx: AppTransaction, code: string, image: Buffer, takenBy: string) {
  await tx.execute({sql:`INSERT INTO part_photos(part_code,image,taken_by,taken_at) VALUES (?,?,?,?)
    ON CONFLICT(part_code) DO UPDATE SET image=excluded.image, taken_by=excluded.taken_by, taken_at=excluded.taken_at`,
    args:[code, image, takenBy, new Date().toISOString()]});
}
