import "server-only";
import { refreshOperator } from "../accounts/staff";
import { canOpenJob, canRequestParts, type Operator } from "./permissions";
import { jobSummaryQuery, repairDatabase } from "./store";

export async function readJobParts(actor: Operator, job: number, status: string) {
  if (!canOpenJob(actor, status) || !(actor.owner || actor.roles.some(r => r === "technician" || r === "purchasing"))) return null;
  const db = await repairDatabase();
  const [stock, requests] = await db.batch([
    {sql:"SELECT code,name,brand,model,on_hand,updated_at FROM part_stock ORDER BY name,brand,model,code", args:[]},
    {sql:`SELECT request_key,part_code,part_name,quantity,requested_by,requested_at,status,handled_by FROM part_requests
      WHERE job_id=? ORDER BY requested_at DESC,request_key`, args:[job]},
  ], "read");
  return {
    stock: stock.rows.map(row => ({code:String(row.code), name:[row.name,row.brand,row.model].filter(Boolean).join(" · "), on_hand:Number(row.on_hand), updated_at:row.updated_at == null ? null : String(row.updated_at)})),
    requests: requests.rows.map(row => ({
      request_key:String(row.request_key), part_code:String(row.part_code), part_name:String(row.part_name),
      quantity:Number(row.quantity), requested_by:String(row.requested_by), requested_at:String(row.requested_at),
      status:String(row.status ?? "pending"), handled_by:row.handled_by == null ? null : String(row.handled_by),
    })),
  };
}

export async function requestPart(actor: Operator, job: number, code: string, quantity: number, shownStock: number, key: string) {
  if (!Number.isSafeInteger(job) || job < 1 || !code || !Number.isInteger(quantity) || quantity < 1 ||
      quantity > 2147483647 || !/^[a-f\d-]{36}$/i.test(key)) return "กรุณาเลือกอะไหล่และระบุจำนวนเต็มที่มากกว่า 0";
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx, actor);
    const current = (await tx.execute(jobSummaryQuery(job))).rows[0];
    if (!active || !current || !canRequestParts(active, String(current.status), typeof current.quotationStatus === "string" ? current.quotationStatus : null)) {
      return "ขอเบิกได้เฉพาะใบงานที่ลูกค้ายืนยันใบเสนอราคาแล้วและบัญชีมีสิทธิ์เบิก";
    }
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
