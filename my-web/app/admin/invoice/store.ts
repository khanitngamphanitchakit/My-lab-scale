import "server-only";
import { refreshOperator } from "../accounts/staff";
import { approvedStatus, billingStage, cancelledStatus, noChargeStatus } from "../repairs/model";
import { billsNothing } from "../repairs/quotation";
import { canSet, invoicedStatus, operatorName, waitingStatus, type Operator } from "../repairs/permissions";
import { repairDatabase } from "../repairs/store";
import { invoiceNumber, invoicePrefix, invoiceProblem, invoiceTotals, type InvoiceInput } from "./model";

export type Invoice = InvoiceInput & { jobId: number; issuedOn: string; total: number; issuedBy: string };
export type TaxCustomer = { taxId: string; branch: string; address: string; customerCode: string };

const str = (v: unknown) => v == null ? "" : String(v);
export const bangkokToday = () => new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Bangkok"}).format(new Date());

let invoicesFound = false;
/** False until the repair_invoices migration is applied; the old "record the invoice number" form is used until then. */
export async function invoicesReady() {
  if (invoicesFound) return true;
  try { await (await repairDatabase()).execute("SELECT 1 FROM repair_invoices WHERE 1=0"); return invoicesFound = true; }
  catch { return false; }
}

export async function readInvoice(job: number): Promise<Invoice | null> {
  if (!await invoicesReady()) return null;
  const {rows} = await (await repairDatabase()).execute({sql: "SELECT * FROM repair_invoices WHERE job_id=?", args: [job]});
  const row = rows[0];
  if (!row) return null;
  return {...JSON.parse(str(row.contents)) as InvoiceInput, number: str(row.number), jobId: job, issuedOn: str(row.issued_on),
    total: Number(row.total_satang), issuedBy: str(row.issued_by)};
}

/** The suggested number for an invoice issued today: the month's last number + 1. */
export async function nextInvoiceNumber(issuedOn = bangkokToday()) {
  const {rows} = await (await repairDatabase()).execute({sql: "SELECT number FROM repair_invoices WHERE number LIKE ? ORDER BY number DESC LIMIT 1",
    args: [invoicePrefix(issuedOn) + "%"]});
  return invoiceNumber(issuedOn, rows[0] ? str(rows[0].number) : null);
}

export async function readTaxCustomer(customer: string): Promise<TaxCustomer | null> {
  const {rows} = await (await repairDatabase()).execute({sql: "SELECT * FROM repair_tax_customers WHERE customer=?", args: [customer.trim()]});
  const row = rows[0];
  return row ? {taxId: str(row.tax_id), branch: str(row.branch), address: str(row.address), customerCode: str(row.customer_code)} : null;
}

/** Issues the invoice and moves the job to "ออกใบแจ้งหนี้แล้ว" in one transaction. Returns null, or the Thai reason it was refused. */
export async function issueInvoice(actor: Operator, job: number, latest: number, key: string, raw: InvoiceInput): Promise<string | null> {
  const issuedOn = bangkokToday();
  const input: InvoiceInput = {...raw, number: raw.number.trim(), customer: raw.customer.trim(), taxId: raw.taxId.replace(/[\s-]/g, ""),
    branch: raw.branch.trim(), address: raw.address.trim(), customerCode: raw.customerCode.trim(), creditDays: raw.creditDays.trim(),
    reference: raw.reference.trim(), salesman: raw.salesman.trim(), remark: raw.remark.trim(), discount: raw.discount.trim(),
    lines: raw.lines.map(line => ({description: line.description.trim(), quantity: line.quantity.trim(), unit: line.unit.trim(),
      price: line.price.trim(), discount: line.discount.trim(), vat: line.vat !== false}))};
  const problem = invoiceProblem(input, issuedOn);
  if (problem) return problem;
  const totals = invoiceTotals(input.lines, input.discount)!;
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx, actor);
    if (!active || !canSet(active, invoicedStatus)) return "บัญชีนี้ไม่มีสิทธิ์ออกใบกำกับภาษี";
    const seen = await tx.execute({sql: "SELECT 1 FROM repair_updates WHERE request_key=?", args: [key]});
    if (seen.rows.length) return null;
    const head = await tx.execute({sql: `SELECT u.id,u.status FROM repair_updates u JOIN active_repair_jobs j ON j.id=u.job_id
      WHERE j.id=? ORDER BY u.id DESC LIMIT 1`, args: [job]});
    if (!head.rows[0] || Number(head.rows[0].id) !== latest) return "ใบงานมีการเปลี่ยนแปลง กรุณาโหลดหน้าใหม่ก่อนลองอีกครั้ง";
    if (str(head.rows[0].status) !== waitingStatus(billingStage)) return "ใบงานนี้ไม่ได้อยู่ในขั้นออกบิล";
    if ((await tx.execute({sql: "SELECT 1 FROM repair_invoices WHERE job_id=?", args: [job]})).rows.length) return "ใบงานนี้ออกใบกำกับภาษีไปแล้ว";
    if ((await tx.execute({sql: "SELECT 1 FROM repair_invoices WHERE number=?", args: [input.number]})).rows.length)
      return `เลขที่ ${input.number} ถูกใช้ไปแล้ว กรุณาใช้เลขถัดไป`;
    const name = operatorName(active);
    const entry = await tx.execute({sql: "INSERT INTO repair_updates(job_id,request_key,status,note) VALUES (?,?,?,?) RETURNING id",
      args: [job, key, invoicedStatus, `ออกใบส่งสินค้า/ใบแจ้งหนี้/ใบกำกับภาษี เลขที่ ${input.number}`]});
    const entryId = Number(entry.rows[0].id);
    await tx.execute({sql: "INSERT INTO repair_actors(update_id,username,roles) VALUES (?,?,?)",
      args: [entryId, active.username, JSON.stringify(active.owner ? ["admin"] : active.roles)]});
    await tx.execute({sql: "INSERT INTO repair_references(update_id,kind,reference) VALUES (?,?,?)", args: [entryId, "ใบแจ้งหนี้", input.number]});
    const {number, ...contents} = input;
    await tx.execute({sql: `INSERT INTO repair_invoices(job_id,update_id,number,issued_on,contents,total_satang,issued_by,created_at)
      VALUES (?,?,?,?,?,?,?,?)`, args: [job, entryId, number, issuedOn, JSON.stringify(contents), totals.total, name, new Date().toISOString()]});
    await tx.execute({sql: `INSERT INTO repair_tax_customers(customer,tax_id,branch,address,customer_code,updated_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT(customer) DO UPDATE SET tax_id=excluded.tax_id, branch=excluded.branch, address=excluded.address,
        customer_code=excluded.customer_code, updated_at=excluded.updated_at`,
      args: [input.customer, input.taxId, input.branch, input.address, input.customerCode, new Date().toISOString()]});
    await tx.commit();
    return null;
  } finally { await tx.close(); }
}

export const noBillNote = "ไม่มีค่าใช้จ่าย ไม่ต้องออกใบกำกับภาษี ส่งไปขั้นปิดงาน";

/** Sends a job with nothing to charge from billing straight to closing, without using up a tax-invoice number. */
export async function skipInvoice(actor: Operator, job: number, latest: number, key: string): Promise<string | null> {
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx, actor);
    if (!active || !canSet(active, invoicedStatus)) return "บัญชีนี้ไม่มีสิทธิ์บันทึกขั้นวางบิล";
    if ((await tx.execute({sql: "SELECT 1 FROM repair_updates WHERE request_key=?", args: [key]})).rows.length) return null;
    const head = (await tx.execute({sql: `SELECT u.id,u.status FROM repair_updates u JOIN active_repair_jobs j ON j.id=u.job_id
      WHERE j.id=? ORDER BY u.id DESC LIMIT 1`, args: [job]})).rows[0];
    if (!head || Number(head.id) !== latest) return "ใบงานมีการเปลี่ยนแปลง กรุณาโหลดหน้าใหม่ก่อนลองอีกครั้ง";
    if (str(head.status) !== waitingStatus(billingStage)) return "ใบงานนี้ไม่ได้อยู่ในขั้นออกบิล";
    const decision = (await tx.execute({sql: "SELECT status,note FROM repair_updates WHERE job_id=? AND status IN (?,?,?) ORDER BY id DESC LIMIT 1",
      args: [job, approvedStatus, cancelledStatus, noChargeStatus]})).rows[0];
    if (!billsNothing(decision && {status: str(decision.status), note: str(decision.note)})) return "ใบงานนี้มีค่าใช้จ่าย ต้องออกใบกำกับภาษีก่อน";
    const entry = await tx.execute({sql: "INSERT INTO repair_updates(job_id,request_key,status,note) VALUES (?,?,?,?) RETURNING id",
      args: [job, key, waitingStatus(billingStage + 1), noBillNote]});
    await tx.execute({sql: "INSERT INTO repair_actors(update_id,username,roles) VALUES (?,?,?)",
      args: [Number(entry.rows[0].id), active.username, JSON.stringify(active.owner ? ["admin"] : active.roles)]});
    await tx.commit();
    return null;
  } finally { await tx.close(); }
}
