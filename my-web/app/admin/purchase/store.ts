import "server-only";
import { refreshOperator } from "../accounts/staff";
import { operatorName, type Operator } from "../repairs/permissions";
import { repairDatabase } from "../repairs/store";
import { markJobsWaitingForOrder } from "../repairs/parts-store";
import { canManageStock, canOrderParts } from "../stock/store";
import type { AppTransaction } from "../../../lib/postgres.mjs";
import { poNumber, poProblem, poTotals, type PoInput } from "./model";
import { shortPartsSql, toShortPart, type ShortPart } from "./sql";

export type { ShortPart };
export type PoLineStatus = "ordered" | "received" | "cancelled";
export type PoLine = {
  position: number; part_code: string; description: string; unit: string; quantity: number;
  unit_price_satang: number; discount_satang: number; status: PoLineStatus; closed_by: string | null; closed_at: string | null;
};
export type PurchaseOrder = {
  id: number; number: string; issued_on: string; supplier: string; attn: string; phone: string; fax: string; reference: string;
  delivery_days: number; credit_days: number; discount_satang: number; note: string; ordered_by: string; created_at: string;
  lines: PoLine[];
};
export type PoSummary = Omit<PurchaseOrder, "lines"> & { total: number | null; open: number; lineCount: number };

const str = (v: unknown) => v == null ? "" : String(v);
const satang = (value: string) => {
  const [whole, fraction = ""] = value.trim().split(".");
  return Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0") || "0");
};
const amount = (n: number) => (n / 100).toFixed(2);
const today = () => new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Bangkok"}).format(new Date());
const headerColumns = "id,number,issued_on,supplier,attn,phone,fax,reference,delivery_days,credit_days,discount_satang,note,ordered_by,created_at";

function toHeader(row: Record<string, unknown>): Omit<PurchaseOrder, "lines"> {
  return {
    id: Number(row.id), number: str(row.number), issued_on: str(row.issued_on), supplier: str(row.supplier), attn: str(row.attn),
    phone: str(row.phone), fax: str(row.fax), reference: str(row.reference), delivery_days: Number(row.delivery_days),
    credit_days: Number(row.credit_days), discount_satang: Number(row.discount_satang), note: str(row.note),
    ordered_by: str(row.ordered_by), created_at: str(row.created_at),
  };
}
function toLine(row: Record<string, unknown>): PoLine {
  return {
    position: Number(row.position), part_code: str(row.part_code), description: str(row.description), unit: str(row.unit),
    quantity: Number(row.quantity), unit_price_satang: Number(row.unit_price_satang), discount_satang: Number(row.discount_satang),
    status: str(row.status) as PoLineStatus, closed_by: row.closed_by == null ? null : str(row.closed_by),
    closed_at: row.closed_at == null ? null : str(row.closed_at),
  };
}
/** Totals of saved lines, using the same rounding as the form. */
export function savedTotals(po: Pick<PurchaseOrder, "discount_satang">, lines: PoLine[]) {
  return poTotals(lines.map(line => ({quantity: String(line.quantity), price: amount(line.unit_price_satang),
    discount: line.discount_satang ? amount(line.discount_satang) : ""})), po.discount_satang ? amount(po.discount_satang) : "");
}

export async function readShortParts(): Promise<ShortPart[]> {
  const {rows} = await (await repairDatabase()).execute(shortPartsSql);
  return rows.map(toShortPart);
}

/** The attn / phone / fax last used with each supplier. */
export async function readSupplierContacts(): Promise<Record<string, {attn: string; phone: string; fax: string}>> {
  const {rows} = await (await repairDatabase()).execute("SELECT supplier,attn,phone,fax FROM purchase_orders ORDER BY id");
  return Object.fromEntries(rows.map(row => [str(row.supplier), {attn: str(row.attn), phone: str(row.phone), fax: str(row.fax)}]));
}

export async function readPurchaseOrders(): Promise<PoSummary[]> {
  const db = await repairDatabase();
  const [heads, lines] = await db.batch([
    `SELECT ${headerColumns} FROM purchase_orders ORDER BY id DESC LIMIT 300`,
    "SELECT * FROM purchase_order_lines WHERE po_id IN (SELECT id FROM purchase_orders ORDER BY id DESC LIMIT 300) ORDER BY po_id, position",
  ], "read");
  const byPo = new Map<number, PoLine[]>();
  for (const row of lines.rows) byPo.set(Number(row.po_id), [...(byPo.get(Number(row.po_id)) ?? []), toLine(row)]);
  return heads.rows.map(row => {
    const head = toHeader(row), poLines = byPo.get(head.id) ?? [];
    const billed = poLines.filter(line => line.status !== "cancelled");
    return {...head, total: billed.length ? savedTotals(head, billed)?.total ?? null : 0,
      open: poLines.filter(line => line.status === "ordered").length, lineCount: poLines.length};
  }).sort((a, b) => Number(b.open > 0) - Number(a.open > 0) || b.id - a.id);
}

export async function readPurchaseOrder(id: number): Promise<PurchaseOrder | null> {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const db = await repairDatabase();
  const [head, lines] = await db.batch([
    {sql: `SELECT ${headerColumns} FROM purchase_orders WHERE id=?`, args: [id]},
    {sql: "SELECT * FROM purchase_order_lines WHERE po_id=? ORDER BY position", args: [id]},
  ], "read");
  return head.rows[0] ? {...toHeader(head.rows[0]), lines: lines.rows.map(toLine)} : null;
}

export type OpenPoLine = PoLine & { po_id: number; number: string; supplier: string; issued_on: string };

/** Every PO line still waiting for its goods, oldest PO first: the "อะไหล่ที่รอรับ" list. */
export async function readOpenPoLines(): Promise<OpenPoLine[]> {
  if (!await purchaseTablesReady()) return [];
  const {rows} = await (await repairDatabase()).execute(`SELECT l.*, o.id AS po_id, o.number, o.supplier, o.issued_on
    FROM purchase_order_lines l JOIN purchase_orders o ON o.id=l.po_id WHERE l.status='ordered' ORDER BY o.issued_on, o.number, l.position`);
  return rows.map(row => ({...toLine(row), po_id: Number(row.po_id), number: str(row.number), supplier: str(row.supplier), issued_on: str(row.issued_on)}));
}

// ---- writes ----

async function write<T>(actor: Operator, allowed: (actor: Operator) => boolean, denied: string,
  run: (tx: AppTransaction, name: string, active: Operator) => Promise<T | string>): Promise<T | string> {
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx, actor);
    if (!active || !allowed(active)) return denied;
    const result = await run(tx, operatorName(active), active);
    if (typeof result === "string") return result;
    await tx.commit();
    return result;
  } finally { await tx.close(); }
}

let keysFound = false;
/** False until migration 20261220090000_purchase_order_keys.sql has been applied; orders are then saved without a key. */
async function orderKeysReady() {
  if (keysFound) return true;
  try { await (await repairDatabase()).execute("SELECT request_key FROM purchase_orders WHERE 1=0"); return keysFound = true; }
  catch { return false; }
}

/** key: random, made by the form. Sending the same order again with the same key returns the order already saved. */
export async function createPurchaseOrder(actor: Operator, input: PoInput, key = ""): Promise<{id: number} | string> {
  const keyed = key !== "" && await orderKeysReady();
  return write(actor, canOrderParts, "บัญชีนี้ไม่มีสิทธิ์ออกใบสั่งซื้อ", async (tx, name, active) => {
    const problem = poProblem(input);
    if (problem) return problem;
    if (keyed) {
      const saved = (await tx.execute({sql: "SELECT id FROM purchase_orders WHERE request_key=?", args: [key]})).rows[0];
      if (saved) return {id: Number(saved.id)};
    }
    const parts = [];
    for (const line of input.lines) {
      const part = (await tx.execute({sql: "SELECT code,name,brand,model,unit FROM part_stock WHERE code=?", args: [line.code]})).rows[0];
      if (!part) return `ไม่พบอะไหล่ ${line.code}`;
      parts.push(part);
    }
    const issuedOn = today();
    const prefix = poNumber(issuedOn, null).slice(0, 5);
    const last = (await tx.execute({sql: "SELECT number FROM purchase_orders WHERE number LIKE ? ORDER BY number DESC LIMIT 1",
      args: [prefix + "%"]})).rows[0];
    const number = poNumber(issuedOn, last ? str(last.number) : null);
    const head = await tx.execute({sql: `INSERT INTO purchase_orders(number,issued_on,supplier,attn,phone,fax,reference,delivery_days,credit_days,
        discount_satang,note,ordered_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
      args: [number, issuedOn, input.supplier.trim(), input.attn.trim(), input.phone.trim(), input.fax.trim(), input.reference.trim(),
        Number(input.deliveryDays), Number(input.creditDays), satang(input.discount), input.note.trim(), name, new Date().toISOString()]});
    const id = Number(head.rows[0].id);
    if (keyed) await tx.execute({sql: "UPDATE purchase_orders SET request_key=? WHERE id=?", args: [key, id]});
    for (const [i, line] of input.lines.entries()) {
      const part = parts[i];
      const description = [str(part.name), str(part.brand), str(part.model)].filter(Boolean).join(" · ");
      await tx.execute({sql: `INSERT INTO purchase_order_lines(po_id,position,part_code,description,unit,quantity,unit_price_satang,discount_satang,status)
          VALUES (?,?,?,?,?,?,?,?,'ordered')`,
        args: [id, i, line.code, description, str(part.unit) || "ชิ้น", Number(line.quantity), satang(line.price), satang(line.discount)]});
    }
    await markJobsWaitingForOrder(tx, active, input.lines.map(line => line.code), number);
    return {id};
  });
}

/** Closes one open line; returns the line and its PO, or null when it was already closed. */
async function closeLine(tx: AppTransaction, po: number, position: number, status: PoLineStatus, name: string) {
  const result = await tx.execute({sql: `UPDATE purchase_order_lines SET status=?, closed_by=?, closed_at=?
      WHERE po_id=? AND position=? AND status='ordered'`, args: [status, name, new Date().toISOString(), po, position]});
  if (!result.rowsAffected) return null;
  const row = (await tx.execute({sql: `SELECT l.part_code, l.quantity, o.number, o.supplier FROM purchase_order_lines l
      JOIN purchase_orders o ON o.id=l.po_id WHERE l.po_id=? AND l.position=?`, args: [po, position]})).rows[0];
  return {code: str(row.part_code), quantity: Number(row.quantity), number: str(row.number), supplier: str(row.supplier)};
}

export function receivePoLine(actor: Operator, po: number, position: number, movedOn: string, handledBy: string): Promise<null | string> {
  return write(actor, canManageStock, "บัญชีนี้ไม่มีสิทธิ์รับของเข้าสต็อก", async (tx, name) => {
    const line = await closeLine(tx, po, position, "received", name);
    if (!line) return "รายการนี้ปิดไปแล้ว";
    const now = new Date().toISOString();
    await tx.execute({sql: `INSERT INTO part_movements(part_code,kind,quantity,serial,moved_on,handled_by,party,po_number,sales,job_id,request_key,order_id,note,recorded_by,recorded_at)
        VALUES (?,'receive',?,'',?,?,?,?,'',NULL,NULL,NULL,?,?,?)`,
      args: [line.code, line.quantity, movedOn || today(), handledBy || name, line.supplier, line.number,
        `ใบสั่งซื้อ ${line.number} รายการที่ ${position + 1}`, name, now]});
    await tx.execute({sql: "UPDATE part_stock SET on_hand=on_hand+?, updated_at=? WHERE code=?", args: [line.quantity, now, line.code]});
    return null;
  });
}

export function cancelPoLine(actor: Operator, po: number, position: number): Promise<null | string> {
  return write(actor, canManageStock, "บัญชีนี้ไม่มีสิทธิ์ยกเลิกรายการสั่งซื้อ", async (tx, name) =>
    await closeLine(tx, po, position, "cancelled", name) ? null : "รายการนี้ปิดไปแล้ว");
}

/** The number the next purchase order will get (shown on the draft; the saved number is assigned on save). */
export async function readNextPoNumber(): Promise<string> {
  const issuedOn = today();
  const {rows} = await (await repairDatabase()).execute({sql: "SELECT number FROM purchase_orders WHERE number LIKE ? ORDER BY number DESC LIMIT 1",
    args: [poNumber(issuedOn, null).slice(0, 5) + "%"]});
  return poNumber(issuedOn, rows[0] ? str(rows[0].number) : null);
}

/** False until the purchase-order migration has been applied to this database. */
export async function purchaseTablesReady(): Promise<boolean> {
  try {
    await (await repairDatabase()).execute("SELECT 1 FROM purchase_order_lines LIMIT 1");
    return true;
  } catch { return false; }
}
