import "server-only";
import { refreshOperator } from "../accounts/staff";
import { canOpenJob, canRequestParts, type Operator } from "./permissions";
import { repairDatabase } from "./store";

export type StockPart = { code: string; name: string; on_hand: number; updated_at: string };
type PartRequest = { request_key: string; part_code: string; part_name: string; quantity: number; requested_by: string; requested_at: string };

export async function readJobParts(actor: Operator, job: number, status: string) {
  if (!canOpenJob(actor, status) || !(actor.owner || actor.roles.some(r => r === "technician" || r === "purchasing"))) return null;
  const db = await repairDatabase();
  const [stock, requests] = await db.batch([
    {sql:"SELECT code,name,on_hand,updated_at FROM part_stock ORDER BY name,code", args:[]},
    {sql:`SELECT request_key,part_code,part_name,quantity,requested_by,requested_at FROM part_requests
      WHERE job_id=? ORDER BY requested_at DESC,request_key`, args:[job]},
  ], "read");
  return {
    stock: stock.rows.map(row => ({...row})) as StockPart[],
    requests: requests.rows.map(row => ({...row})) as PartRequest[],
  };
}

export async function requestPart(actor: Operator, job: number, code: string, quantity: number, shownStock: number, key: string) {
  if (!Number.isSafeInteger(job) || job < 1 || !code || !Number.isInteger(quantity) || quantity < 1 ||
      quantity > 2147483647 || !/^[a-f\d-]{36}$/i.test(key)) return "กรุณาเลือกอะไหล่และระบุจำนวนเต็มที่มากกว่า 0";
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx, actor);
    const latest = await tx.execute({sql:`SELECT u.status FROM active_repair_jobs j JOIN repair_updates u ON u.job_id=j.id
      WHERE j.id=? ORDER BY u.id DESC LIMIT 1`, args:[job]});
    if (!active || !latest.rows.length || !canRequestParts(active, String(latest.rows[0].status))) return "ไม่มีสิทธิ์ขอเบิกอะไหล่สำหรับใบงานนี้";
    const previous = (await tx.execute({sql:"SELECT job_id,part_code,quantity,requested_by FROM part_requests WHERE request_key=?", args:[key]})).rows[0];
    if (previous) {
      return previous.job_id === job && previous.part_code === code && previous.quantity === quantity && previous.requested_by === active.username
        ? null : "กรุณาเปิดแบบฟอร์มใหม่";
    }
    const part = (await tx.execute({sql:"SELECT name,on_hand FROM part_stock WHERE code=?", args:[code]})).rows[0];
    if (!part || part.on_hand !== shownStock) return "สต๊อกมีการเปลี่ยนแปลง กรุณาตรวจยอดล่าสุดแล้วส่งคำขออีกครั้ง";
    await tx.execute({sql:`INSERT INTO part_requests(request_key,job_id,part_code,part_name,quantity,stock_at_request,requested_by,requested_at)
      VALUES (?,?,?,?,?,?,?,?)`, args:[key,job,code,part.name,quantity,part.on_hand,active.username,new Date().toISOString()]});
    await tx.commit();
    return null;
  } finally { await tx.close(); }
}
