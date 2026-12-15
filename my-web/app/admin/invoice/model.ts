import { calculateQuote, lineHasVat, newQuotation, type Quotation } from "../repairs/quotation";

/** The company block printed on the tax invoice (head office). */
export const invoiceCompany = {
  name: "บริษัท มาย แล็บ สเกล จำกัด (สำนักงานใหญ่)",
  nameEn: "MY LAB SCALE CO., LTD. (HEAD OFFICE)",
  address: "999/71 หมู่ที่ 1 ตำบลสุรนารี อำเภอเมืองนครราชสีมา จังหวัดนครราชสีมา 30000",
  contact: "TEL : 08-6324-3620, 08-5104-7430, 08-8255-3287 · FAX : 0-4446-5825",
  email: "E-mail : ko0878718915@gmail.com",
  taxId: "0105553095327",
};
export const defaultCreditDays = 30;
export const maxInvoiceLines = 40;
export const headOffice = "สำนักงานใหญ่";

/** `vat` is missing on invoices issued before the choice existed; those charged VAT on every line. */
export type InvoiceLine = { description: string; quantity: string; unit: string; price: string; discount: string; vat?: boolean };
export type InvoiceInput = {
  number: string; customer: string; taxId: string; branch: string; address: string; customerCode: string;
  creditDays: string; reference: string; salesman: string; remark: string; discount: string; lines: InvoiceLine[];
};

const buddhistYear = (iso: string) => Number(iso.slice(0, 4)) + 543;
/** IV69-12 for an invoice issued in December 2026. */
export const invoicePrefix = (issuedOn: string) => `IV${String(buddhistYear(issuedOn) % 100).padStart(2, "0")}-${issuedOn.slice(5, 7)}`;
/** Next number for the month, e.g. IV69-120059 after IV69-120058; numbering starts again each month. */
export function invoiceNumber(issuedOn: string, last: string | null): string {
  const prefix = invoicePrefix(issuedOn);
  const previous = last?.startsWith(prefix) ? Number(last.slice(prefix.length)) || 0 : 0;
  return prefix + String(previous + 1).padStart(4, "0");
}
export const invoiceNumberPattern = /^IV\d{2}-(0[1-9]|1[0-2])\d{4}$/;

/** Totals with the quotation formulas: VAT 7% on the lines that carry it, document discount before VAT. */
export function invoiceTotals(lines: InvoiceLine[], discount: string) {
  const quote: Quotation = newQuotation("x", "x", "2000-01-01");
  quote.discount = discount.trim();
  quote.lines = lines.map(line => ({description: line.description || "x", unit: line.unit || "x", quantity: line.quantity.trim(),
    price: line.price.trim(), percent: "", discount: line.discount.trim(), vatEnabled: line.vat !== false}));
  return calculateQuote(quote);
}

const money = /^\d{1,12}(?:\.\d{1,2})?$/;

/** The first thing to fix in an invoice, in Thai, or null when it can be issued. */
export function invoiceProblem(input: InvoiceInput, issuedOn: string): string | null {
  const number = input.number.trim();
  if (!invoiceNumberPattern.test(number)) return "เลขที่ต้องเป็นรูปแบบ IV69-120001 (ปี เดือน และลำดับ 4 หลัก)";
  if (!number.startsWith(invoicePrefix(issuedOn))) return `เลขที่ต้องขึ้นต้นด้วย ${invoicePrefix(issuedOn)} ตามเดือนที่ออก`;
  if (!input.customer.trim()) return "กรุณากรอกชื่อลูกค้า";
  if (!input.address.trim()) return "กรุณากรอกที่อยู่ลูกค้า";
  const taxId = input.taxId.replace(/[\s-]/g, "");
  if (taxId && !/^\d{13}$/.test(taxId)) return "เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก";
  if (taxId && !input.branch.trim()) return "กรุณากรอกสาขาของลูกค้า (เช่น สำนักงานใหญ่)";
  for (const [value, max, label] of [[input.customer, 300, "ชื่อลูกค้า"], [input.address, 500, "ที่อยู่"], [input.branch, 100, "สาขา"],
    [input.customerCode, 50, "รหัสลูกค้า"], [input.reference, 200, "อ้างถึง"], [input.salesman, 200, "พนักงานขาย"],
    [input.remark, 1000, "หมายเหตุ"]] as const) if (value.length > max) return `${label}ยาวเกินไป`;
  if (!/^\d{1,3}$/.test(input.creditDays.trim())) return "กรุณากรอกเงื่อนไขการชำระเป็นจำนวนวัน";
  if (!input.lines.length) return "กรุณาเพิ่มรายการอย่างน้อย 1 รายการ";
  if (input.lines.length > maxInvoiceLines) return `ใบกำกับภาษีมีได้ไม่เกิน ${maxInvoiceLines} รายการ`;
  for (const [i, line] of input.lines.entries()) {
    const at = `รายการที่ ${i + 1}`;
    if (!line.description.trim()) return `${at}: กรุณากรอกรายการ`;
    if (line.description.length > 500 || line.unit.length > 30) return `${at}: ข้อความยาวเกินไป`;
    if (!money.test(line.quantity.trim()) || Number(line.quantity) <= 0) return `${at}: กรุณากรอกจำนวนมากกว่า 0`;
    if (!line.unit.trim()) return `${at}: กรุณากรอกหน่วย`;
    if (!money.test(line.price.trim())) return `${at}: กรุณากรอกราคาต่อหน่วยเป็นตัวเลข`;
    if (line.discount.trim() && !money.test(line.discount.trim())) return `${at}: กรุณากรอกส่วนลดเป็นตัวเลข`;
    if (!invoiceTotals([line], "")) return `${at}: ส่วนลดมากกว่าจำนวนเงิน กรุณาตรวจส่วนลด`;
  }
  if (input.discount.trim() && !money.test(input.discount.trim())) return "กรุณากรอกส่วนลดท้ายใบเป็นตัวเลข";
  if (!invoiceTotals(input.lines, input.discount)) return "ส่วนลดท้ายใบมากกว่าราคารวม กรุณาตรวจส่วนลด";
  return null;
}

/** Invoice lines from an approved quotation: percentage discounts become baht, a flat fee becomes 1 unit, and VAT follows each line. */
export function linesFromQuotation(quote: Quotation): InvoiceLine[] {
  return quote.lines.map(line => {
    const flat = Number(line.quantity) === 0;
    const quantity = flat ? "1" : line.quantity;
    const unit = line.unit || "งาน";
    const gross = invoiceTotals([{description: "x", quantity, unit, price: line.price, discount: ""}], "")?.base ?? 0;
    const net = calculateQuote({...quote, discount: "", lines: [line]})?.base ?? gross;
    const discount = gross - net;
    return {description: line.description, quantity, unit, price: line.price, discount: discount > 0 ? (discount / 100).toFixed(2) : "",
      vat: lineHasVat(line, quote)};
  });
}
