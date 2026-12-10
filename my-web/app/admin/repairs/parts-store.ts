import "server-only";
import { refreshOperator } from "../accounts/staff";
import type { AppTransaction } from "../../../lib/postgres.mjs";
import { canOpenJob, canRequestParts, waitingStatus, type Operator } from "./permissions";
import { jobSummaryQuery, repairDatabase } from "./store";
import { partsStage, workflow } from "./model";

export async function readJobParts(actor: Operator, job: number, status: string) {
  if (!canOpenJob(actor, status) || !(actor.owner || actor.roles.some(r => r === "technician" || r === "purchasing"))) return null;
  const db = await repairDatabase();
  const [stock, requests, orders] = await db.batch([
    {sql:"SELECT code,name,brand,model,on_hand,updated_at FROM part_stock ORDER BY name,brand,model,code", args:[]},
    {sql:`SELECT request_key,part_code,part_name,quantity,requested_by,requested_at,status,handled_by FROM part_requests
      WHERE job_id=? ORDER BY requested_at DESC,request_key`, args:[job]},
    {sql:`SELECT l.part_code,o.number FROM purchase_order_lines l JOIN purchase_orders o ON o.id=l.po_id
      WHERE l.status='ordered' AND l.part_code IN (SELECT part_code FROM part_requests WHERE job_id=?) ORDER BY o.number`, args:[job]},
  ], "read");
  const ordered = new Map<string, string>();
  for (const row of orders.rows) if (!ordered.has(String(row.part_code))) ordered.set(String(row.part_code), String(row.number));
  return {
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
      return "ขอเบิกได้เฉพาะใบงานที่ลูกค้ายืนยันใบเสนอราคาแล้วและบัญชีมีสิทธิ์เบิก";
    }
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
export const repairStartStatus = "กำลังซ่อม";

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
    WHERE COALESCE(status,'pending')='pending' AND part_code IN (${codes.map(() => "?").join(",")}) ORDER BY job_id`, args:codes});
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
  const count = (await tx.execute({sql:`SELECT
      SUM(CASE WHEN COALESCE(status,'pending')='pending' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status='issued' THEN 1 ELSE 0 END) AS issued
    FROM part_requests WHERE job_id=?`, args:[job]})).rows[0];
  const pending = Number(count?.pending ?? 0), issued = Number(count?.issued ?? 0);
  if (pending > 0 || issued < 1) return;
  await addStatus(tx, actor, job, `parts-issued:${current.id}`, "เบิกอะไหล่แล้ว", `ฝ่ายจัดซื้อเบิกอะไหล่ครบตามคำขอแล้ว (${issued} รายการ)`);
  await addStatus(tx, actor, job, `parts-issued:${current.id}:next`, waitingStatus(partsStage + 1), "ส่งงานให้ช่างเทคนิค กด “เริ่มซ่อม” เมื่อเริ่มงาน");
}
