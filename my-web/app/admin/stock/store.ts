import "server-only";
import { refreshOperator } from "../accounts/staff";
import { hasAccess, operatorName, type Operator } from "../repairs/permissions";
import { repairDatabase } from "../repairs/store";
import type { AppTransaction } from "../../../lib/postgres.mjs";
import { returnJobWhenPartsIssued, storePartPhoto } from "../repairs/parts-store";

export type Part = {
  code: string; name: string; brand: string; model: string; shelf: string; unit: string;
  on_hand: number; min_stock: number; unit_cost_satang: number | null; updated_at: string | null; source: string;
};
export type Movement = {
  id: number; kind: "receive" | "issue" | "adjust"; quantity: number; serial: string; moved_on: string;
  handled_by: string; party: string; po_number: string; sales: string; job_id: number | null;
  order_id: number | null; note: string; recorded_by: string; recorded_at: string;
};
export type PartRequest = {
  request_key: string; job_id: number; customer: string; equipment: string; part_code: string; part_name: string;
  quantity: number; requested_by: string; requested_at: string; status: "pending" | "issued" | "rejected";
  handled_by: string | null; handled_at: string | null; on_hand: number | null; job_active: boolean;
};
export type PartOrder = {
  id: number; part_code: string | null; part_name: string; brand: string; model: string; quantity: number;
  supplier: string; po_number: string; job_id: number | null; note: string; status: "ordered" | "received" | "cancelled";
  ordered_by: string; ordered_at: string; closed_by: string | null; closed_at: string | null;
};

const partColumns = "code,name,brand,model,shelf,unit,on_hand,min_stock,unit_cost_satang,updated_at,source";
const str = (v: unknown) => v == null ? "" : String(v);
const num = (v: unknown) => v == null ? null : Number(v);
function toPart(row: Record<string, unknown>): Part {
  return {
    code: str(row.code), name: str(row.name), brand: str(row.brand), model: str(row.model), shelf: str(row.shelf),
    unit: str(row.unit) || "ชิ้น", on_hand: Number(row.on_hand), min_stock: Number(row.min_stock ?? 0),
    unit_cost_satang: num(row.unit_cost_satang), updated_at: row.updated_at == null ? null : str(row.updated_at), source: str(row.source),
  };
}

export const canViewStock = (actor: Operator) => hasAccess(actor, "stock");
export const canManageStock = (actor: Operator) => hasAccess(actor, "stock") && hasAccess(actor, "manageStock");
export const canOrderParts = (actor: Operator) => hasAccess(actor, "stock") && hasAccess(actor, "orderParts");
/** Purchasing sees technicians' part requests inside "หน้าที่ของฉัน". */
export const requestsInMine = (actor: Operator) => !actor.owner && actor.roles.includes("purchasing") && hasAccess(actor, "stock");

export async function countPendingRequests() {
  const {rows} = await (await repairDatabase()).execute("SELECT COUNT(*) AS n FROM part_requests WHERE status='pending' AND job_id IN (SELECT id FROM active_repair_jobs)");
  return Number(rows[0]?.n ?? 0);
}

export async function readStockOverview() {
  const db = await repairDatabase();
  const [parts, pending, open] = await db.batch([
    `SELECT ${partColumns} FROM part_stock ORDER BY name, brand, model, code`,
    "SELECT COUNT(*) AS n FROM part_requests WHERE status='pending' AND job_id IN (SELECT id FROM active_repair_jobs)",
    "SELECT part_code, SUM(quantity) AS n FROM part_orders WHERE status='ordered' GROUP BY part_code",
  ], "read");
  const ordered = new Map(open.rows.map(row => [str(row.part_code), Number(row.n)]));
  return {
    parts: parts.rows.map(row => ({...toPart(row), ordered: ordered.get(str(row.code)) ?? 0})),
    pendingRequests: Number(pending.rows[0]?.n ?? 0),
    openOrders: [...ordered.values()].length,
  };
}

export async function readPart(code: string) {
  const db = await repairDatabase();
  const [part, moves, serials, orders] = await db.batch([
    {sql:`SELECT ${partColumns} FROM part_stock WHERE code=?`, args:[code]},
    {sql:`SELECT id,kind,quantity,serial,moved_on,handled_by,party,po_number,sales,job_id,order_id,note,recorded_by,recorded_at
      FROM part_movements WHERE part_code=? ORDER BY moved_on DESC, id DESC LIMIT 500`, args:[code]},
    {sql:`SELECT serial, SUM(quantity) AS n FROM part_movements WHERE part_code=? AND serial<>''
      GROUP BY serial HAVING SUM(quantity)>0 ORDER BY serial`, args:[code]},
    {sql:`SELECT id,quantity,supplier,po_number,ordered_by,ordered_at FROM part_orders WHERE part_code=? AND status='ordered' ORDER BY id`, args:[code]},
  ], "read");
  if (!part.rows[0]) return null;
  return {
    part: toPart(part.rows[0]),
    movements: moves.rows.map(row => ({
      id: Number(row.id), kind: str(row.kind) as Movement["kind"], quantity: Number(row.quantity), serial: str(row.serial),
      moved_on: str(row.moved_on), handled_by: str(row.handled_by), party: str(row.party), po_number: str(row.po_number),
      sales: str(row.sales), job_id: num(row.job_id), order_id: num(row.order_id), note: str(row.note),
      recorded_by: str(row.recorded_by), recorded_at: str(row.recorded_at),
    })),
    serials: serials.rows.map(row => ({serial: str(row.serial), quantity: Number(row.n)})),
    orders: orders.rows.map(row => ({id: Number(row.id), quantity: Number(row.quantity), supplier: str(row.supplier),
      po_number: str(row.po_number), ordered_by: str(row.ordered_by), ordered_at: str(row.ordered_at)})),
  };
}

export async function readRequests() {
  const db = await repairDatabase();
  const {rows} = await db.execute(`SELECT r.request_key,r.job_id,j.customer,j.equipment,r.part_code,r.part_name,r.quantity,
      r.requested_by,r.requested_at,r.status,r.handled_by,r.handled_at,s.on_hand,
      CASE WHEN EXISTS (SELECT 1 FROM active_repair_jobs a WHERE a.id=r.job_id) THEN 1 ELSE 0 END AS job_active
    FROM part_requests r JOIN repair_jobs j ON j.id=r.job_id LEFT JOIN part_stock s ON s.code=r.part_code
    ORDER BY CASE WHEN r.status='pending' THEN 0 ELSE 1 END, r.requested_at DESC LIMIT 300`);
  return rows.map(row => ({
    request_key: str(row.request_key), job_id: Number(row.job_id), customer: str(row.customer), equipment: str(row.equipment),
    part_code: str(row.part_code), part_name: str(row.part_name), quantity: Number(row.quantity), requested_by: str(row.requested_by),
    requested_at: str(row.requested_at), status: (str(row.status) || "pending") as PartRequest["status"],
    handled_by: row.handled_by == null ? null : str(row.handled_by), handled_at: row.handled_at == null ? null : str(row.handled_at),
    on_hand: num(row.on_hand), job_active: Number(row.job_active) === 1,
  }));
}

export async function readSerials(codes: string[]) {
  if (!codes.length) return {};
  const db = await repairDatabase();
  const {rows} = await db.execute({sql:`SELECT part_code, serial FROM part_movements WHERE serial<>'' AND part_code IN (${codes.map(() => "?").join(",")})
    GROUP BY part_code, serial HAVING SUM(quantity)>0 ORDER BY serial`, args:codes});
  const result: Record<string, string[]> = {};
  for (const row of rows) (result[str(row.part_code)] ??= []).push(str(row.serial));
  return result;
}

export async function readOrders(scope: "all" | "pending" | number = "all") {
  const db = await repairDatabase();
  const columns = `SELECT id,part_code,part_name,brand,model,quantity,supplier,po_number,job_id,note,status,
      ordered_by,ordered_at,closed_by,closed_at FROM part_orders`;
  let sql = columns + " ORDER BY CASE WHEN status='ordered' THEN 0 ELSE 1 END, id DESC LIMIT 300";
  const args: number[] = [];
  if (scope === "pending") sql = columns + " WHERE status='ordered' ORDER BY id DESC";
  if (typeof scope === "number") {
    sql = columns + ` WHERE id=? OR EXISTS (SELECT 1 FROM part_orders selected
      WHERE selected.id=? AND selected.po_number<>'' AND selected.po_number=part_orders.po_number
        AND selected.supplier=part_orders.supplier) ORDER BY id`;
    args.push(scope, scope);
  }
  const {rows} = await db.execute({sql, args});
  return rows.map(row => ({
    id: Number(row.id), part_code: row.part_code == null ? null : str(row.part_code), part_name: str(row.part_name),
    brand: str(row.brand), model: str(row.model), quantity: Number(row.quantity), supplier: str(row.supplier),
    po_number: str(row.po_number), job_id: num(row.job_id), note: str(row.note), status: str(row.status) as PartOrder["status"],
    ordered_by: str(row.ordered_by), ordered_at: str(row.ordered_at),
    closed_by: row.closed_by == null ? null : str(row.closed_by), closed_at: row.closed_at == null ? null : str(row.closed_at),
  }));
}

// ---- writes ----

type Write<T> = (tx: AppTransaction, actor: Operator, name: string) => Promise<T>;
async function write<T>(actor: Operator, allowed: (actor: Operator) => boolean, run: Write<T | string>): Promise<T | string> {
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx, actor);
    if (!active || !allowed(active)) return "บัญชีนี้ไม่มีสิทธิ์จัดการสต็อกอะไหล่";
    const result = await run(tx, active, operatorName(active));
    if (typeof result === "string") return result;
    await tx.commit();
    return result;
  } finally { await tx.close(); }
}

async function lockPart(tx: AppTransaction, code: string) {
  const row = (await tx.execute({sql:"SELECT code,name,on_hand FROM part_stock WHERE code=?", args:[code]})).rows[0];
  return row ? {code: str(row.code), name: str(row.name), on_hand: Number(row.on_hand)} : null;
}

async function serialBalance(tx: AppTransaction, code: string, serial: string) {
  const row = (await tx.execute({sql:"SELECT COALESCE(SUM(quantity),0) AS n FROM part_movements WHERE part_code=? AND serial=?", args:[code, serial]})).rows[0];
  return Number(row?.n ?? 0);
}

export type MoveInput = {
  code: string; quantity: number; serials: string[]; movedOn: string; handledBy: string; party: string;
  poNumber: string; sales: string; jobId: number | null; note: string; shownStock: number;
};

async function insertMove(tx: AppTransaction, code: string, kind: Movement["kind"], quantity: number, serial: string, input: Partial<MoveInput>,
  recordedBy: string, extra: {requestKey?: string; orderId?: number} = {}) {
  await tx.execute({sql:`INSERT INTO part_movements(part_code,kind,quantity,serial,moved_on,handled_by,party,po_number,sales,job_id,request_key,order_id,note,recorded_by,recorded_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, args:[code, kind, quantity, serial, input.movedOn ?? "", input.handledBy ?? "", input.party ?? "",
    input.poNumber ?? "", input.sales ?? "", input.jobId ?? null, extra.requestKey ?? null, extra.orderId ?? null, input.note ?? "",
    recordedBy, new Date().toISOString()]});
}

async function changeOnHand(tx: AppTransaction, code: string, delta: number) {
  await tx.execute({sql:"UPDATE part_stock SET on_hand=on_hand+?, updated_at=? WHERE code=?", args:[delta, new Date().toISOString(), code]});
}

async function jobExists(tx: AppTransaction, job: number | null) {
  if (job == null) return true;
  return !!(await tx.execute({sql:"SELECT id FROM active_repair_jobs WHERE id=?", args:[job]})).rows[0];
}

export function receiveStock(actor: Operator, input: MoveInput) {
  return write<null>(actor, canManageStock, async (tx, _active, name) => {
    const part = await lockPart(tx, input.code);
    if (!part) return "ไม่พบอะไหล่รายการนี้";
    if (input.serials.length && input.serials.length !== input.quantity) return `ใส่ S/N ให้ครบ ${input.quantity} หมายเลข หรือเว้นว่างไว้`;
    for (const serial of input.serials) {
      if (await serialBalance(tx, part.code, serial) > 0) return `S/N ${serial} มีอยู่ในสต็อกแล้ว`;
    }
    if (!await jobExists(tx, input.jobId)) return "ไม่พบเลข Job ที่ระบุ";
    if (input.serials.length) for (const serial of input.serials) await insertMove(tx, part.code, "receive", 1, serial, input, name);
    else await insertMove(tx, part.code, "receive", input.quantity, "", input, name);
    await changeOnHand(tx, part.code, input.quantity);
    return null;
  });
}

async function issue(tx: AppTransaction, name: string, input: MoveInput, extra: {requestKey?: string} = {}) {
  const part = await lockPart(tx, input.code);
  if (!part) return "ไม่พบอะไหล่รายการนี้";
  if (part.on_hand !== input.shownStock) return `ยอดคงเหลือเปลี่ยนเป็น ${part.on_hand} แล้ว กรุณาตรวจอีกครั้ง`;
  if (input.quantity > part.on_hand) return `สต็อกไม่พอ คงเหลือ ${part.on_hand}`;
  if (input.serials.length && input.serials.length !== input.quantity) return `เลือก S/N ให้ครบ ${input.quantity} หมายเลข หรือไม่เลือกเลย`;
  if (new Set(input.serials).size !== input.serials.length) return "เลือก S/N ซ้ำกัน";
  for (const serial of input.serials) {
    if (await serialBalance(tx, part.code, serial) < 1) return `S/N ${serial} ไม่อยู่ในสต็อกแล้ว`;
  }
  if (!await jobExists(tx, input.jobId)) return "ไม่พบเลข Job ที่ระบุ";
  if (input.serials.length) for (const serial of input.serials) await insertMove(tx, part.code, "issue", -1, serial, input, name, extra);
  else await insertMove(tx, part.code, "issue", -input.quantity, "", input, name, extra);
  await changeOnHand(tx, part.code, -input.quantity);
  return null;
}

export function issueStock(actor: Operator, input: MoveInput) {
  return write<null>(actor, canManageStock, (tx, _active, name) => issue(tx, name, input));
}

export function adjustStock(actor: Operator, code: string, counted: number, shownStock: number, note: string) {
  return write<null>(actor, canManageStock, async (tx, _active, name) => {
    const part = await lockPart(tx, code);
    if (!part) return "ไม่พบอะไหล่รายการนี้";
    if (part.on_hand !== shownStock) return `ยอดคงเหลือเปลี่ยนเป็น ${part.on_hand} แล้ว กรุณาตรวจอีกครั้ง`;
    const delta = counted - part.on_hand;
    if (delta === 0) return "ยอดที่นับได้เท่ากับยอดในระบบอยู่แล้ว";
    await insertMove(tx, code, "adjust", delta, "", {note, movedOn: new Date().toISOString().slice(0, 10), handledBy: name}, name);
    await changeOnHand(tx, code, delta);
    return null;
  });
}

export type PartFields = { name: string; brand: string; model: string; shelf: string; unit: string; minStock: number; unitCostSatang: number | null };

/** The next free SP-0000 code. Writers are serialized, so two new parts never get the same one. */
export async function nextPartCode(tx: AppTransaction) {
  const {rows} = await tx.execute("SELECT code FROM part_stock WHERE code LIKE 'SP-%'");
  const next = rows.reduce((max, row) => Math.max(max, Number(str(row.code).slice(3)) || 0), 0) + 1;
  return `SP-${String(next).padStart(4, "0")}`;
}

/**
 * A new part, with how many are on the shelf right now. A count above zero is recorded as the part's opening count
 * in its history (an adjustment), so the balance and the history agree.
 */
export function createPart(actor: Operator, fields: PartFields, photo?: Buffer, onHand = 0) {
  return write<{code: string}>(actor, canManageStock, async (tx, _active, name) => {
    const code = await nextPartCode(tx);
    await tx.execute({sql:`INSERT INTO part_stock(code,name,brand,model,shelf,unit,min_stock,unit_cost_satang,on_hand,updated_at,source)
      VALUES (?,?,?,?,?,?,?,?,0,?,?)`, args:[code, fields.name, fields.brand, fields.model, fields.shelf, fields.unit, fields.minStock,
      fields.unitCostSatang, new Date().toISOString(), "เพิ่มในระบบ"]});
    if (onHand > 0) {
      await insertMove(tx, code, "adjust", onHand, "", {note: "ยอดตั้งต้นตอนเพิ่มอะไหล่ใหม่", movedOn: new Date().toISOString().slice(0, 10), handledBy: name}, name);
      await changeOnHand(tx, code, onHand);
    }
    if (photo) await storePartPhoto(tx, code, photo, name);
    return {code};
  });
}

export function updatePart(actor: Operator, code: string, fields: PartFields, photo?: Buffer) {
  return write<null>(actor, canManageStock, async (tx, _active, name) => {
    const result = await tx.execute({sql:`UPDATE part_stock SET name=?,brand=?,model=?,shelf=?,unit=?,min_stock=?,unit_cost_satang=? WHERE code=?`,
      args:[fields.name, fields.brand, fields.model, fields.shelf, fields.unit, fields.minStock, fields.unitCostSatang, code]});
    if (!result.rowsAffected) return "ไม่พบอะไหล่รายการนี้";
    await tx.execute({sql:"UPDATE part_requests SET part_name=? WHERE part_code=? AND status='pending'", args:[fields.name, code]});
    if (photo) await storePartPhoto(tx, code, photo, name);
    return null;
  });
}

// Purchasing cuts stock for a technician's request, or turns it down.
export function handleRequest(actor: Operator, key: string, decision: "issue" | "reject", serials: string[], shownStock: number, note: string) {
  return write<null>(actor, canManageStock, async (tx, active, name) => {
    const request = (await tx.execute({sql:`SELECT r.job_id,r.part_code,r.quantity,r.status,r.requested_by,j.customer FROM part_requests r
      JOIN repair_jobs j ON j.id=r.job_id WHERE r.request_key=?`, args:[key]})).rows[0];
    if (!request) return "ไม่พบคำขอเบิกนี้";
    if (str(request.status || "pending") !== "pending") return "คำขอนี้ดำเนินการไปแล้ว";
    if (decision === "issue") {
      const error = await issue(tx, name, {
        code: str(request.part_code), quantity: Number(request.quantity), serials, shownStock,
        movedOn: new Date().toISOString().slice(0, 10), handledBy: name, party: str(request.customer), poNumber: "",
        sales: str(request.requested_by), jobId: Number(request.job_id), note,
      }, {requestKey: key});
      if (error) return error;
    }
    await tx.execute({sql:"UPDATE part_requests SET status=?, handled_by=?, handled_at=? WHERE request_key=?",
      args:[decision === "issue" ? "issued" : "rejected", name, new Date().toISOString(), key]});
    await returnJobWhenPartsIssued(tx, active, Number(request.job_id));
    return null;
  });
}

export type OrderInput = {
  code: string | null; name: string; brand: string; model: string; quantity: number;
  supplier: string; poNumber: string; jobId: number | null; note: string;
};

export function createOrder(actor: Operator, input: OrderInput) {
  return write<null>(actor, canOrderParts, async (tx, _active, name) => {
    let {name: partName, brand, model} = input;
    if (input.code) {
      const part = (await tx.execute({sql:"SELECT name,brand,model FROM part_stock WHERE code=?", args:[input.code]})).rows[0];
      if (!part) return "ไม่พบอะไหล่รายการนี้";
      partName = str(part.name); brand = str(part.brand); model = str(part.model);
    }
    if (!await jobExists(tx, input.jobId)) return "ไม่พบเลข Job ที่ระบุ";
    await tx.execute({sql:`INSERT INTO part_orders(part_code,part_name,brand,model,quantity,supplier,po_number,job_id,note,status,ordered_by,ordered_at)
      VALUES (?,?,?,?,?,?,?,?,?,'ordered',?,?)`, args:[input.code, partName, brand, model, input.quantity, input.supplier, input.poNumber,
      input.jobId, input.note, name, new Date().toISOString()]});
    return null;
  });
}

// Receiving an order adds the stock (creating the part first when it was ordered as a new item).
export function receiveOrder(actor: Operator, id: number, serials: string[], movedOn: string, handledBy: string, poNumber: string) {
  return write<{code: string}>(actor, canManageStock, async (tx, _active, name) => {
    const order = (await tx.execute({sql:"SELECT * FROM part_orders WHERE id=?", args:[id]})).rows[0];
    if (!order || str(order.status) !== "ordered") return "ใบสั่งซื้อนี้ปิดไปแล้ว";
    let code = order.part_code == null ? "" : str(order.part_code);
    if (!code) {
      const {rows} = await tx.execute("SELECT code FROM part_stock WHERE code LIKE 'SP-%'");
      code = `SP-${String(rows.reduce((max, row) => Math.max(max, Number(str(row.code).slice(3)) || 0), 0) + 1).padStart(4, "0")}`;
      await tx.execute({sql:`INSERT INTO part_stock(code,name,brand,model,shelf,unit,min_stock,on_hand,updated_at,source)
        VALUES (?,?,?,?,'','ชิ้น',0,0,?,?)`, args:[code, str(order.part_name), str(order.brand), str(order.model), new Date().toISOString(), `ใบสั่งซื้อ #${id}`]});
    }
    const quantity = Number(order.quantity);
    if (serials.length && serials.length !== quantity) return `ใส่ S/N ให้ครบ ${quantity} หมายเลข หรือเว้นว่างไว้`;
    for (const serial of serials) if (await serialBalance(tx, code, serial) > 0) return `S/N ${serial} มีอยู่ในสต็อกแล้ว`;
    const input = {movedOn, handledBy: handledBy || name, party: str(order.supplier), poNumber: poNumber || str(order.po_number),
      jobId: order.job_id == null ? null : Number(order.job_id), note: str(order.note)};
    if (serials.length) for (const serial of serials) await insertMove(tx, code, "receive", 1, serial, input, name, {orderId: id});
    else await insertMove(tx, code, "receive", quantity, "", input, name, {orderId: id});
    await changeOnHand(tx, code, quantity);
    await tx.execute({sql:"UPDATE part_orders SET status='received', part_code=?, po_number=?, closed_by=?, closed_at=? WHERE id=?",
      args:[code, input.poNumber, name, new Date().toISOString(), id]});
    return {code};
  });
}

export function cancelOrder(actor: Operator, id: number) {
  return write<null>(actor, active => canManageStock(active) || canOrderParts(active), async (tx, active, name) => {
    const order = (await tx.execute({sql:"SELECT status,ordered_by FROM part_orders WHERE id=?", args:[id]})).rows[0];
    if (!order || str(order.status) !== "ordered") return "ใบสั่งซื้อนี้ปิดไปแล้ว";
    if (!canManageStock(active) && str(order.ordered_by) !== name) return "ยกเลิกได้เฉพาะใบสั่งซื้อที่ตนเองสร้าง";
    await tx.execute({sql:"UPDATE part_orders SET status='cancelled', closed_by=?, closed_at=? WHERE id=?", args:[name, new Date().toISOString(), id]});
    return null;
  });
}

// Names already used in the stock records, offered as suggestions so the same person or company is typed the same way.
export async function readSuggestions() {
  const db = await repairDatabase();
  const lists = await db.batch([
    `SELECT DISTINCT v FROM (SELECT handled_by AS v FROM part_movements UNION SELECT sales FROM part_movements
      UNION SELECT ordered_by FROM part_orders UNION SELECT closed_by FROM part_orders UNION SELECT handled_by FROM part_requests
      UNION SELECT requested_by FROM part_requests) x ORDER BY v`,
    `SELECT DISTINCT v FROM (SELECT party AS v FROM part_movements WHERE kind='issue' UNION SELECT customer FROM repair_jobs) x ORDER BY v`,
    `SELECT DISTINCT v FROM (SELECT party AS v FROM part_movements WHERE kind='receive' UNION SELECT supplier FROM part_orders) x ORDER BY v`,
    "SELECT DISTINCT name AS v FROM part_stock ORDER BY v",
    "SELECT DISTINCT brand AS v FROM part_stock ORDER BY v",
    "SELECT DISTINCT model AS v FROM part_stock ORDER BY v",
    "SELECT DISTINCT shelf AS v FROM part_stock ORDER BY v",
    "SELECT DISTINCT unit AS v FROM part_stock ORDER BY v",
  ], "read");
  const values = (i: number) => [...new Set(lists[i].rows.map(row => str(row.v).trim()))]
    .filter(v => v && !/^[-–.]+$/.test(v) && !/^(สต็อก|stock|สต๊อก)$/i.test(v)).slice(0, 1000);
  return {people: values(0), customers: values(1), vendors: values(2), names: values(3), brands: values(4), models: values(5), shelves: values(6), units: values(7)};
}
