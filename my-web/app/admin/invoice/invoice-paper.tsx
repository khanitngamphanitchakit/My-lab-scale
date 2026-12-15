import Image from "next/image";
import { bahtWords, money } from "../repairs/quotation";
import { addDays, thaiDate } from "../purchase/model";
import { headOffice, invoiceCompany, invoiceTotals, type InvoiceInput } from "./model";
import "../purchase/purchase.css";
import "./invoice.css";

export type InvoicePaperData = InvoiceInput & { issuedOn: string; deposit?: number | null };

const show = (value: string) => {
  const n = Number(value);
  return value.trim() && Number.isFinite(n) ? money(Math.round(n * 100)) : "";
};

/**
 * The company delivery order / invoice / tax invoice (A4). Green is the fixed form; black is what was filled in.
 */
export function InvoicePaper({ invoice }: { invoice: InvoicePaperData }) {
  const totals = invoiceTotals(invoice.lines, invoice.discount);
  const credit = Number(invoice.creditDays) || 0;
  const branch = invoice.branch.trim();
  return <article className="po-paper iv-paper" aria-label="ใบส่งสินค้า ใบแจ้งหนี้ ใบกำกับภาษี">
    <header className="iv-head">
      <Image src="/logo.png" alt="My Lab Scale" width={115} height={45} unoptimized loading="eager" />
      <div className="iv-company">
        <strong>{invoiceCompany.name}</strong>
        <b>{invoiceCompany.nameEn}</b>
        <p>{invoiceCompany.address}</p>
        <p>{invoiceCompany.contact}</p>
        <p>{invoiceCompany.email}</p>
      </div>
      <span className="iv-original">ต้นฉบับ<small>ORIGINAL</small></span>
    </header>
    <div className="iv-title">
      <p>เลขประจำตัวผู้เสียภาษี<span>{invoiceCompany.taxId}</span></p>
      <h1>ใบส่งสินค้า / ใบแจ้งหนี้ / ใบกำกับภาษี<small>DELIVERY ORDER / INVOICE / TAX INVOICE</small></h1>
      <p className="iv-set">เอกสารออกเป็นชุด</p>
    </div>
    <div className="po-boxes">
      <dl className="po-box iv-customer">
        <div><dt>เลขประจำตัวผู้เสียภาษี :</dt><dd>{invoice.taxId}</dd><dd className="iv-branch">{invoice.taxId ? branch || headOffice : ""}</dd></div>
        <div><dt>ลูกค้า :<small>Customer</small></dt><dd><span>{invoice.customer}</span><span className="iv-address">{invoice.address}</span></dd></div>
      </dl>
      <dl className="po-box po-number">
        <div><dt>เลขที่ :<small>No.</small></dt><dd>{invoice.number}</dd></div>
        <div><dt>วันที่ :<small>Date</small></dt><dd>{thaiDate(invoice.issuedOn)}</dd></div>
        <div><dt>รหัสลูกค้า :<small>Customer Code</small></dt><dd>{invoice.customerCode}</dd></div>
      </dl>
    </div>
    <div className="iv-terms">
      <div className="po-box"><b>เงื่อนไข :<small>Condition</small></b><span>{invoice.creditDays}</span><b>วัน</b></div>
      <div className="po-box"><b>วันครบกำหนด :<small>Due Date</small></b><span>{thaiDate(addDays(invoice.issuedOn, credit))}</span></div>
      <div className="po-box"><b>อ้างถึง :<small>Ref.</small></b><span>{invoice.reference}</span></div>
      <div className="po-box"><b>พนักงานขาย :<small>Salesman</small></b><span>{invoice.salesman}</span></div>
    </div>
    <table className="po-items">
      <thead><tr>
        <th>ลำดับ<small>Item</small></th><th>รายการ<small>Description</small></th><th colSpan={2}>จำนวน<small>Quantity</small></th>
        <th>ราคา<small>Unit Price</small></th><th>ส่วนลด<small>Discount</small></th><th>จำนวนเงิน<small>Amount</small></th>
      </tr></thead>
      <tbody>
        {invoice.lines.map((line, i) => <tr key={i}>
          <td className="po-center">{i + 1}</td><td>{line.description}{line.vat === false && <small>ไม่คิด VAT</small>}</td>
          <td className="po-num">{line.quantity}</td><td>{line.unit}</td>
          <td className="po-num">{show(line.price)}</td><td className="po-num">{show(line.discount)}</td>
          <td className="po-num">{totals ? money(totals.amounts[i]) : ""}</td>
        </tr>)}
        {/* Takes up the rest of the sheet so the paper always fills a whole A4 page. */}
        <tr className="iv-spacer" aria-hidden="true"><td/><td/><td/><td/><td/><td/><td/></tr>
      </tbody>
    </table>
    <div className="po-bottom">
      <div className="iv-left">
        <div className="po-box iv-remark"><b>หมายเหตุ :<small>Remark</small></b>
          <p>{invoice.remark}{invoice.deposit && totals ? `${invoice.remark ? "\n" : ""}หักเงินมัดจำที่รับแล้ว ${money(invoice.deposit)} บาท คงเหลือชำระ ${money(Math.max(0, totals.total - invoice.deposit))} บาท` : ""}</p></div>
        <div className="po-box iv-words"><b>ตัวอักษร</b><span>({totals ? bahtWords(totals.total) : "—"})</span></div>
      </div>
      <dl className="po-box po-sums">
        <div><dt>รวม / Total</dt><dd>{totals ? money(totals.subtotal) : "—"}</dd></div>
        <div><dt>ส่วนลด / Discount</dt><dd>{totals?.discount ? money(totals.discount) : ""}</dd></div>
        <div><dt>มูลค่าสินค้า / Value Amount</dt><dd>{totals ? money(totals.base) : "—"}</dd></div>
        <div><dt>ภาษีมูลค่าเพิ่ม / Vat 7 %</dt><dd>{totals ? money(totals.vat) : "—"}</dd></div>
        <div><dt>ยอดรวมสุทธิ / Total Net Amount</dt><dd>{totals ? money(totals.total) : "—"}</dd></div>
      </dl>
    </div>
    <footer className="iv-signatures">
      <div className="po-box"><p>ได้รับสินค้ารายการข้างบนไว้ถูกต้องในสภาพเรียบร้อยแล้ว<small>Received goods stated above in order &amp; conditions</small></p>
        <span>ลงชื่อ</span><b>ผู้รับสินค้า<small>Received By</small></b><span>วันที่</span></div>
      <div className="po-box"><p>&nbsp;</p><span>ลงชื่อ</span><b>ผู้ส่งสินค้า<small>Sent By</small></b><span>วันที่</span></div>
      <div className="po-box"><p>ในนาม บริษัท มาย แล็บ สเกล จำกัด<small>For MY LAB SCALE CO., LTD.</small></p>
        <span>ลงชื่อ</span><b>ผู้มีอำนาจอนุมัติ<small>Authorized Signature</small></b><span>วันที่</span></div>
    </footer>
  </article>;
}
