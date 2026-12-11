import { calculateQuote, newQuotation } from "../repairs/quotation";

/** Fixed values printed on every purchase order. */
export const poCompany = { taxId: "0105553095327", branch: "00000", approver: "สมภพ" };
export const maxPoLines = 50;
export const defaultDeliveryDays = 7;
export const defaultCreditDays = 30;

export type PoLineInput = { code: string; quantity: string; price: string; discount: string };
export type PoInput = {
  supplier: string; attn: string; phone: string; fax: string; reference: string;
  deliveryDays: string; creditDays: string; discount: string; note: string; lines: PoLineInput[];
};

const buddhistYear = (iso: string) => Number(iso.slice(0, 4)) + 543;

/** Next number, e.g. PO69-00042; numbering starts again each Buddhist year. */
export function poNumber(issuedOn: string, last: string | null): string {
  const prefix = `PO${String(buddhistYear(issuedOn) % 100).padStart(2, "0")}-`;
  const previous = last?.startsWith(prefix) ? Number(last.slice(prefix.length)) || 0 : 0;
  return prefix + String(previous + 1).padStart(5, "0");
}

export function addDays(issuedOn: string, days: number): string {
  const date = new Date(issuedOn + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 2026-12-16 → 16/12/2569 */
export function thaiDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${Number(y) + 543}`;
}

export function poTotals(lines: { quantity: string; price: string; discount: string }[], discount: string) {
  const quote = newQuotation("", "", "");
  quote.vatEnabled = true;
  quote.discount = discount.trim();
  quote.lines = lines.map(line => ({description: "x", unit: "x", quantity: line.quantity.trim(), price: line.price.trim(),
    percent: "", discount: line.discount.trim(), vatEnabled: true}));
  return calculateQuote(quote);
}

const money = /^\d{1,12}(?:\.\d{1,2})?$/;
const whole = (value: string, max: number) => /^\d+$/.test(value.trim()) && Number(value) <= max;

/** The first thing to fix in a purchase order, in Thai, or null when it can be saved. */
export function poProblem(input: PoInput): string | null {
  if (!input.supplier.trim()) return "กรุณากรอกชื่อผู้ขาย";
  for (const value of [input.supplier, input.attn, input.phone, input.fax, input.reference]) if (value.length > 300) return "ข้อมูลผู้ขายยาวเกินไป";
  if (input.note.length > 1000) return "หมายเหตุยาวเกินไป";
  if (!whole(input.deliveryDays, 365) || !whole(input.creditDays, 365)) return "กรุณากรอกจำนวนวันเป็นตัวเลข";
  if (!input.lines.length) return "กรุณาเลือกอะไหล่อย่างน้อย 1 รายการ";
  if (input.lines.length > maxPoLines) return `ใบสั่งซื้อมีได้ไม่เกิน ${maxPoLines} รายการ`;
  if (new Set(input.lines.map(line => line.code)).size !== input.lines.length) return "มีอะไหล่ซ้ำกันในรายการ";
  for (const [i, line] of input.lines.entries()) {
    const at = `รายการที่ ${i + 1}`;
    if (!line.code) return `${at}: กรุณาเลือกอะไหล่จากสต็อก`;
    if (!whole(line.quantity, 100000) || Number(line.quantity) < 1) return `${at}: กรุณากรอกจำนวนเป็นจำนวนเต็ม`;
    if (!money.test(line.price.trim())) return `${at}: กรุณากรอกราคาต่อหน่วยเป็นตัวเลข`;
    if (line.discount.trim() && !money.test(line.discount.trim())) return `${at}: กรุณากรอกส่วนลดเป็นตัวเลข`;
    if (!poTotals([line], "")) return `${at}: ส่วนลดมากกว่าจำนวนเงิน กรุณาตรวจส่วนลด`;
  }
  if (input.discount.trim() && !money.test(input.discount.trim())) return "กรุณากรอกส่วนลดท้ายใบเป็นตัวเลข";
  if (!poTotals(input.lines, input.discount)) return "ส่วนลดท้ายใบมากกว่าราคารวม กรุณาตรวจส่วนลด";
  return null;
}
