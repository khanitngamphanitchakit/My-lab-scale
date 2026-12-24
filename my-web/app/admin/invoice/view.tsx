import type { ReactNode } from "react";
import { InvoiceButtons } from "./invoice-buttons";
import { quoteLabel, type Quotation } from "../repairs/quotation";
import { defaultCreditDays, headOffice, linesFromQuotation, type InvoiceInput } from "./model";
import { InvoiceForm } from "./invoice-form";
import { InvoicePaper } from "./invoice-paper";
import { bangkokToday, invoicesReady, nextInvoiceNumber, readInvoice, readTaxCustomer } from "./store";

/**
 * The billing step: the tax-invoice form, or `fallback` (record a number only) until the invoice tables exist.
 * `inspectionFee` is set on a cancelled job: the fee sales recorded, or "" when the note does not say.
 */
export async function InvoiceBilling({ job, latest, customer, quote, inspectionFee, deposit, fallback }: {
  job: number; latest: number; customer: string; quote: Quotation; inspectionFee: string | null; deposit: number | null; fallback: ReactNode;
}) {
  if (!await invoicesReady()) return fallback;
  const today = bangkokToday();
  const name = (quote.company || customer).trim();
  const [known, number] = await Promise.all([readTaxCustomer(name), nextInvoiceNumber(today)]);
  const preset: InvoiceInput = {
    number, customer: name, taxId: known?.taxId ?? "", branch: known?.branch || headOffice,
    address: quote.address || known?.address || "", customerCode: known?.customerCode ?? "", creditDays: String(defaultCreditDays),
    reference: quoteLabel(quote), salesman: quote.seller, remark: "", discount: inspectionFee !== null ? "" : quote.discount,
    lines: inspectionFee !== null || !quote.lines.length ? [{description: "ค่าตรวจเช็ค", quantity: "1", unit: "งาน", price: inspectionFee ?? "", discount: "", vat: true}]
      : linesFromQuotation(quote),
  };
  return <InvoiceForm job={job} latest={latest} today={today} preset={preset} deposit={deposit} />;
}

/** Finance, right after issuing: print or save the tax invoice without opening the folded paper below. */
export async function InvoiceIssued({ job }: { job: number }) {
  const invoice = await readInvoice(job);
  if (!invoice) return null;
  return <section className="surface form-card iv-issued" id="invoice-issued">
    <h2>ออกใบกำกับภาษี {invoice.number} แล้ว</h2>
    <p className="surface-lead">พิมพ์หรือดาวน์โหลดเอกสารส่งให้ลูกค้าได้เลย</p>
    <div className="page-actions"><InvoiceButtons number={invoice.number} card="invoice-issued" /></div>
  </section>;
}

/** The issued tax invoice with print buttons, for anyone who can open the job. */
export async function InvoiceDocument({ job, deposit }: { job: number; deposit: number | null }) {
  const invoice = await readInvoice(job);
  if (!invoice) return null;
  // Folded like the quotation; the print buttons are inside, so the paper is open whenever it is printed.
  return <details className="surface quote-fold iv-fold" id="invoice">
    <summary>ใบส่งสินค้า / ใบแจ้งหนี้ / ใบกำกับภาษี {invoice.number} <small>กดเพื่อดู</small></summary>
    <div className="iv-document">
      <div className="surface-head"><div><p>ออกเมื่อ {invoice.issuedOn} โดย {invoice.issuedBy}</p></div>
        <div className="page-actions"><InvoiceButtons number={invoice.number} /></div></div>
      <div className="po-preview"><InvoicePaper invoice={{...invoice, deposit}} /></div>
    </div>
  </details>;
}
