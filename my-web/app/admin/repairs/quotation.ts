import { cancelledStatus, noChargeStatus } from "./model";

export const quotationCompany = {
  name: "บริษัท มาย แล็บ สเกล จำกัด",
  details: [
    "999/71 หมู่ 1 ตำบลสุรนารี อำเภอเมืองนครราชสีมา จังหวัดนครราชสีมา 30000",
    "โทร. 0863243620, 0882553287 · ko0878718915@gmail.com · salesmylabscale@gmail.com",
    "เว็บไซต์: www.mylabscale.com · ไลน์: @mylab · เฟซบุ๊ก: มาย แล็บ สเกล · ยูทูป: MLS Official",
  ],
};
export const quotationColumns = ["ลำดับ","รายการ","จำนวน","หน่วย","ราคา/หน่วย","ส่วนลด %","ส่วนลดบาท","ราคาสุทธิ"];
export const quotationCondition = "บริษัทขอสงวนสิทธิ์ในการเปลี่ยนแปลงราคาอันเนื่องมาจากราคาต้นทุนของสินค้าเปลี่ยนโดยไม่จำเป็นต้องแจ้งให้ทราบล่วงหน้า";
export const contactFields = {
  recipient: "เรียน", department: "แผนก", company: "บริษัท / หน่วยงาน", address: "ที่อยู่", phone: "โทรศัพท์", email: "อีเมล / ช่องทางติดต่อ",
};
export const documentFields = {
  date: "วันที่", number: "เลขที่ใบเสนอราคา", author: "ผู้จัดทำใบเสนอราคา", seller: "ฝ่ายขาย", validity: "ยืนราคา", payment: "เงื่อนไขการชำระเงิน",
};
export const additionalFields = { delivery: "กำหนดส่งสินค้า / ส่งมอบ", promotion: "โปรโมชั่น", warranty: "การรับประกัน", notes: "หมายเหตุ" };
export const lineFields = { description: "รายการซ่อม / รายละเอียด", quantity: "จำนวน", unit: "หน่วย", price: "ราคา/หน่วย", percent: "ส่วนลด %", discount: "ส่วนลดบาท" };
export type QuoteLine = Record<keyof typeof lineFields, string> & { vatEnabled?: boolean };
export type QuoteTextField = keyof typeof contactFields | keyof typeof documentFields | keyof typeof additionalFields | "discount";
export type Quotation = Record<QuoteTextField, string> & { lines: QuoteLine[]; vatEnabled?: boolean; showDelivery?: boolean; showNotes?: boolean; revision?: number; deposit?: string; depositMethod?: string };
export type QuoteVersion = { version: number; quote: Quotation };
/** An earlier version of a job's quotation. `resume` is set on the approved version while the customer decides on a newer one. */
export type QuoteRevision = { revision: number; state: "approved" | "declined"; reason: string; resume: string | null; savedBy: string; savedAt: string; quote: Quotation };
/** The number on the document: the same for every version, followed by which revision it is. */
export const quoteLabel = (quote: Pick<Quotation, "number" | "revision">) => quote.number + (quote.revision ? ` แก้ไขครั้งที่ ${quote.revision}` : "");
/** A deposit on credit is agreed but not paid yet, so the bill does not deduct it. */
export const creditDeposit = "เครดิต";
export const depositMethods = ["เงินสด", creditDeposit];
export type Deposit = { amount_satang: number; method: string };
/** The deposit agreed in a quotation, or null when there is none. */
export function quoteDeposit(quote: Quotation): Deposit | null {
  const amount_satang = hundredths(quote.deposit?.trim() || "0");
  return amount_satang > 0 ? {amount_satang, method: quote.depositMethod ?? ""} : null;
}
/** What the bill deducts: money already received, so nothing for a deposit on credit. */
export const receivedDeposit = (deposit: Deposit | null) => deposit && deposit.method !== creditDeposit ? deposit.amount_satang : null;
/** Why the deposit cannot be saved, or null. `total` is the quotation's net total in satang. */
export function depositProblem(quote: Quotation, total: number): string | null {
  const amount = quote.deposit?.trim();
  if (!amount) return null;
  if (!Number.isFinite(hundredths(amount))) return "มัดจำต้องเป็นตัวเลข (ทศนิยมไม่เกิน 2 ตำแหน่ง)";
  const deposit = quoteDeposit(quote);
  if (!deposit) return null;
  if (!depositMethods.includes(deposit.method)) return "กรุณาเลือกมัดจำเป็นเงินสดหรือเครดิต";
  return deposit.amount_satang > total ? "มัดจำต้องไม่เกินยอดสุทธิของใบเสนอราคา" : null;
}
/** The invoice remark for a deposit already received. */
export function depositRemark(deposit: number, total: number) {
  return `หักเงินมัดจำที่รับแล้ว ${money(deposit)} บาท ` + (deposit > total
    ? `ต้องคืนเงินลูกค้า ${money(deposit - total)} บาท` : `คงเหลือชำระ ${money(total - deposit)} บาท`);
}
/** Shown when someone records the customer's confirmation of a quotation that has no items yet. */
export const emptyQuoteText = "ใบเสนอราคายังไม่มีรายการ กรุณาเพิ่มรายการและบันทึกใบเสนอราคาก่อนยืนยัน";
export const emptyLine = (): QuoteLine => ({description:"", quantity:"1", unit:"งาน", price:"", percent:"", discount:"", vatEnabled:true});
export function showsQuoteField(quote: Quotation, field: "delivery" | "notes") {
  const selected = field === "delivery" ? quote.showDelivery : quote.showNotes;
  return selected ?? Boolean(quote[field].trim());
}
export function lineHasVat(line: QuoteLine, quote: Quotation) {
  // Older documents recorded VAT once for the whole quotation (originally always on).
  return line.vatEnabled ?? quote.vatEnabled ?? true;
}
export function newQuotation(company: string, number: string, date: string): Quotation {
  return {company, number, date, recipient:"", department:"", address:"", phone:"", email:"", author:"", seller:"",
    validity:"", payment:"", delivery:"", promotion:"", warranty:"", notes:"", discount:"", lines:[]};
}

export function parseQuotation(raw: string): QuoteVersion | null {
  try {
    const {version, quote} = JSON.parse(raw);
    if (!Number.isSafeInteger(version) || version < 0 || !quote || !Array.isArray(quote.lines)) return null;
    const base = newQuotation("", "", "");
    if (quote.vatEnabled !== undefined && typeof quote.vatEnabled !== "boolean") return null;
    const textKeys = [...Object.keys(contactFields), ...Object.keys(documentFields), ...Object.keys(additionalFields), "discount"] as QuoteTextField[];
    for (const key of textKeys) {
      if (typeof quote[key] !== "string" || quote[key].length > 3000) return null;
      base[key] = quote[key].trim();
    }
    if (quote.revision !== undefined) {
      if (!Number.isSafeInteger(quote.revision) || quote.revision < 0) return null;
      if (quote.revision) base.revision = quote.revision;
    }
    for (const flag of ["showDelivery", "showNotes"] as const) {
      if (quote[flag] === undefined) continue;
      if (typeof quote[flag] !== "boolean") return null;
      base[flag] = quote[flag];
    }
    for (const key of ["deposit", "depositMethod"] as const) {
      if (quote[key] === undefined) continue;
      if (typeof quote[key] !== "string" || quote[key].length > 100) return null;
      base[key] = quote[key].trim();
    }
    for (const row of quote.lines) {
      const line = emptyLine();
      if (!row || (row.vatEnabled !== undefined && typeof row.vatEnabled !== "boolean")) return null;
      line.vatEnabled = lineHasVat(row, quote);
      for (const key of Object.keys(lineFields) as (keyof typeof lineFields)[]) {
        if (typeof row?.[key] !== "string" || row[key].length > 3000) return null;
        line[key] = row[key].trim();
      }
      base.lines.push(line);
    }
    if (!base.company || !base.number || !/^\d{4}-\d{2}-\d{2}$/.test(base.date) ||
        !Number.isFinite(Date.parse(base.date)) || new Date(base.date).toISOString().slice(0,10) !== base.date ||
        base.lines.some(row => !row.description || (!row.unit && !isFlatFee(row)))) return null;
    const totals = calculateQuote(base);
    if (!totals || depositProblem(base, totals.total)) return null;
    if (!quoteDeposit(base)) { delete base.deposit; delete base.depositMethod; }
    return {version, quote:base};
  } catch { return null; }
}

/** Says, in Thai, which part of a rejected quotation to fix (falls back to a general message). */
export function quotationProblem(raw: string): string {
  const general = "กรุณาตรวจข้อมูลในใบเสนอราคาก่อนบันทึก";
  try {
    const quote = JSON.parse(raw)?.quote;
    if (!quote || !Array.isArray(quote.lines)) return general;
    const amount = (value: unknown) => typeof value === "string" && Number.isFinite(hundredths(value.trim() || "x"));
    const optional = (value: unknown) => typeof value === "string" && (!value.trim() || amount(value));
    for (const [i, row] of (quote.lines as Record<string, unknown>[]).entries()) {
      const at = `รายการที่ ${i + 1}`;
      if (typeof row?.description !== "string" || !row.description.trim()) return `${at}: กรุณากรอกรายละเอียด`;
      if (!amount(row.quantity)) return `${at}: กรุณากรอกจำนวนเป็นตัวเลข (ทศนิยมไม่เกิน 2 ตำแหน่ง)`;
      if ((typeof row.unit !== "string" || !row.unit.trim()) && hundredths(String(row.quantity).trim()) !== 0) return `${at}: กรุณากรอกหน่วย`;
      if (!amount(row.price)) return `${at}: กรุณากรอกราคา/หน่วย เป็นตัวเลข (ใส่ 0 ได้ถ้าไม่คิดเงิน)`;
      if (!optional(row.percent) || hundredths(String(row.percent).trim() || "0") > 10000) return `${at}: ส่วนลด % ต้องเป็นตัวเลข 0–100`;
      if (!optional(row.discount)) return `${at}: ส่วนลดบาทต้องเป็นตัวเลข`;
    }
    if (!optional(quote.discount)) return "ส่วนลดท้ายเอกสารต้องเป็นตัวเลข";
    const lines = (quote.lines as QuoteLine[]).map(row => ({...row, percent: row.percent || "0", discount: row.discount || "0"}));
    const totals = calculateQuote({...quote, lines, discount: quote.discount || "0"});
    if (!totals) return "ส่วนลดมากกว่าราคา หรือยอดเงินสูงเกินไป กรุณาตรวจส่วนลดในใบเสนอราคา";
    const deposit = depositProblem(quote, totals.total);
    if (deposit) return deposit;
    if (typeof quote.number !== "string" || !quote.number.trim()) return "กรุณากรอกเลขที่ใบเสนอราคา";
    if (typeof quote.company !== "string" || !quote.company.trim()) return "กรุณากรอกชื่อบริษัท / หน่วยงาน";
    if (typeof quote.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(quote.date)) return "กรุณาเลือกวันที่ในใบเสนอราคา";
  } catch { /* fall through */ }
  return general;
}

/** An amount as typed or pasted into a text box: "1,200" means 1200. */
export const withoutCommas = (value: string) => value.replace(/,/g, "");

function hundredths(value: string) {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) return NaN;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
const maxSatang = 99999999999999;
export function isFlatFee(line: QuoteLine) {
  return hundredths(line.quantity) === 0;
}
export function calculateQuote(quote: Quotation) {
  const amounts: number[] = [];
  let subtotal = 0;
  let taxableSubtotal = 0;
  for (const line of quote.lines) {
    const quantity = hundredths(line.quantity), price = hundredths(line.price);
    const percent = hundredths(line.percent || "0"), discount = hundredths(line.discount || "0");
    if (![quantity,price,percent,discount].every(Number.isFinite) || percent > 10000) return null;
    // Keep fractional quantities and percentage discounts exact until rounding the line to satang.
    const billableQuantity = quantity === 0 ? 100 : quantity; // A zero quantity charges the entered flat fee once.
    const numerator = BigInt(billableQuantity) * BigInt(price) * BigInt(10000 - percent);
    const net = Number((numerator + BigInt(500000)) / BigInt(1000000)) - discount;
    if (net < 0 || net > maxSatang - subtotal) return null;
    amounts.push(net);
    subtotal += net;
    if (lineHasVat(line, quote)) taxableSubtotal += net;
  }
  const discount = hundredths(quote.discount || "0");
  if (!Number.isFinite(discount) || discount > subtotal) return null;
  const base = subtotal - discount;
  // Allocate the document discount proportionally to the taxable lines, rounded to a satang.
  const taxableDiscount = subtotal === 0 ? 0 : Number(
    (BigInt(discount) * BigInt(taxableSubtotal) + BigInt(Math.floor(subtotal / 2))) / BigInt(subtotal)
  );
  const taxableBase = taxableSubtotal - taxableDiscount;
  const vat = Math.floor((taxableBase * 7 + 50) / 100);
  return { amounts, subtotal, discount, base, taxableBase, vat, total: base + vat };
}
const currency = new Intl.NumberFormat("th-TH", {minimumFractionDigits:2, maximumFractionDigits:2});
export const money = (satang: number) => currency.format(satang / 100);

/** First line of the note recorded when the customer cancels; billing reads the inspection fee back from it. */
export function cancelNote(number: string, feeSatang: number | null) {
  return `ลูกค้ายกเลิกใบเสนอราคา ${number} · ` + (feeSatang === null ? "ไม่มีค่าใช้จ่าย" : `คิดค่าตรวจเช็ค ${money(feeSatang)} บาท`);
}
/** What the customer pays for an inspection fee entered before VAT, worked out the way the invoice does; null when it is not an amount. */
export function feeWithVat(fee: string): number | null {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(fee.trim())) return null;
  return calculateQuote({...newQuotation("", "", ""), lines: [{...emptyLine(), price: fee.trim(), vatEnabled: true}]})?.total ?? null;
}
/** The fee in a cancel note as a price field value ("0.00" when free), or "" when the note does not say. */
export function inspectionFeeFrom(note: string): string {
  const line = note.split("\n")[0].trim();
  if (line.endsWith(" · ไม่มีค่าใช้จ่าย")) return "0.00";
  return / · คิดค่าตรวจเช็ค ([\d,]+\.\d{2}) บาท$/.exec(line)?.[1].replaceAll(",", "") ?? "";
}

/** Whether a job ends without a bill, from the latest cost decision: free, under warranty, or cancelled without an inspection fee. */
export function billsNothing(decision: { status: string; note: string } | undefined): boolean {
  if (!decision) return false;
  const fee = decision.status === cancelledStatus ? inspectionFeeFrom(decision.note) : "";
  return decision.status === noChargeStatus || (fee !== "" && Number(fee) === 0);
}

export function bahtWords(satang: number) {
  const digits = ["", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
  const places = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];
  function words(n: number, followingMillion = false): string {
    if (n >= 1000000) return words(Math.floor(n / 1000000)) + "ล้าน" + words(n % 1000000, true);
    return String(n).split("").map((digit, i, all) => {
      const d = Number(digit), place = all.length - i - 1;
      if (!d) return "";
      if (place === 0 && d === 1 && (i > 0 || followingMillion)) return "เอ็ด";
      if (place === 1 && d <= 2) return d === 1 ? "สิบ" : "ยี่สิบ";
      return digits[d] + places[place];
    }).join("");
  }
  return (words(Math.floor(satang / 100)) || "ศูนย์") + "บาท" + (satang % 100 ? words(satang % 100) + "สตางค์" : "ถ้วน");
}
