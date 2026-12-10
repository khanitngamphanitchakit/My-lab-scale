import Image from "next/image";
import { bahtWords, money, quotationCompany } from "../repairs/quotation";
import { addDays, poCompany, poTotals, thaiDate } from "./model";
import "./purchase.css";

export type PoPaperLine = { description: string; code: string; unit: string; quantity: string; price: string; discount: string };
export type PoPaperData = {
  number: string; issuedOn: string; supplier: string; attn: string; phone: string; fax: string; reference: string;
  deliveryDays: number; creditDays: number; orderedBy: string; note: string; discount: string; lines: PoPaperLine[];
};

const minRows = 10;
const show = (value: string) => {
  const n = Number(value);
  return value.trim() && Number.isFinite(n) ? money(Math.round(n * 100)) : "";
};

/** The company purchase-order form (A4), filled from a draft or a saved PO. */
export function PoPaper({ po }: { po: PoPaperData }) {
  const totals = poTotals(po.lines, po.discount);
  const filler = Math.max(0, minRows - po.lines.length);
  const lineAmount = (i: number) => totals ? money(totals.amounts[i]) : "";
  return <article className="po-paper" aria-label="เอกสารใบสั่งซื้อ">
    <header className="po-head">
      <Image src="/logo.png" alt="My Lab Scale" width={115} height={45} unoptimized loading="eager" />
      <div className="po-company">
        <strong>{quotationCompany.name}</strong>
        <p>{quotationCompany.details[0]}</p>
        <p>{quotationCompany.details[1].split(" · ")[0]}</p>
      </div>
    </header>
    <div className="po-title">
      <div><h1>ใบสั่งซื้อ</h1><b>PURCHASE ORDER</b></div>
      <dl className="po-tax"><div><dt>สาขาที่</dt><dd>{poCompany.branch}</dd></div>
        <div><dt>เลขประจำตัวผู้เสียภาษีอากร</dt><dd>{poCompany.taxId}</dd></div></dl>
    </div>
    <div className="po-boxes">
      <dl className="po-box po-supplier">
        <div><dt>ผู้ขาย :<small>Supplier</small></dt><dd>{po.supplier}</dd></div>
        <div className="po-pair">
          <div><dt>ถึง<small>Attn</small></dt><dd>{po.attn}</dd></div>
          <div><dt>อ้างถึง<small>Ref.</small></dt><dd>{po.reference}</dd></div>
        </div>
        <div className="po-pair">
          <div><dt>โทร.<small>Tel</small></dt><dd>{po.phone}</dd></div>
          <div><dt>แฟกซ์<small>Fax</small></dt><dd>{po.fax}</dd></div>
        </div>
      </dl>
      <dl className="po-box po-number">
        <div><dt>เลขที่ :<small>No.</small></dt><dd>{po.number}</dd></div>
        <div><dt>วันที่ :<small>Date</small></dt><dd>{thaiDate(po.issuedOn)}</dd></div>
      </dl>
    </div>
    <div className="po-terms">
      <div className="po-box"><b>กำหนดส่ง :<small>Delivery</small></b><span>{po.deliveryDays}</span><span>วัน</span>
        <span>{thaiDate(addDays(po.issuedOn, po.deliveryDays))}</span></div>
      <div className="po-box"><b>เงื่อนไขการชำระ :<small>Condition</small></b><span>{po.creditDays}</span><span>วัน</span></div>
      <div className="po-box"><b>ผู้สั่งซื้อ :<small>Ordrer By</small></b><span>{po.orderedBy}</span></div>
    </div>
    <table className="po-items">
      <thead><tr>
        <th>ลำดับ<small>No.</small></th><th>รายการ<small>Description</small></th><th colSpan={2}>จำนวน<small>Quantity</small></th>
        <th>ราคา<small>Unit Price</small></th><th>ส่วนลด<small>Discount</small></th><th>จำนวนเงิน<small>Amount</small></th>
      </tr></thead>
      <tbody>
        {po.lines.map((line, i) => <tr key={i}>
          <td className="po-center">{i + 1}</td>
          <td>{line.description}{line.code && <small>#{line.code}</small>}</td>
          <td className="po-num">{line.quantity}</td><td>{line.unit}</td>
          <td className="po-num">{show(line.price)}</td><td className="po-num">{show(line.discount)}</td>
          <td className="po-num">{lineAmount(i)}</td>
        </tr>)}
        {Array.from({length: filler}, (_, i) => <tr key={"f" + i} className="po-filler"><td/><td/><td/><td/><td/><td/><td/></tr>)}
      </tbody>
    </table>
    <div className="po-bottom">
      <div className="po-box po-remark">
        <b>หมายเหตุ :<small>Remark</small></b>
        <p>{po.note}</p>
        <p className="po-words"><b>ตัวอักษร</b> ({totals ? bahtWords(totals.total) : "—"})</p>
      </div>
      <dl className="po-box po-sums">
        <div><dt>รวม / Total</dt><dd>{totals ? money(totals.subtotal) : "—"}</dd></div>
        <div><dt>ส่วนลด / Discount</dt><dd>{totals?.discount ? money(totals.discount) : ""}</dd></div>
        <div><dt>มูลค่าสินค้า / Value Amount</dt><dd>{totals ? money(totals.base) : "—"}</dd></div>
        <div><dt>ภาษีมูลค่าเพิ่ม / Vat 7 %</dt><dd>{totals ? money(totals.vat) : "—"}</dd></div>
        <div><dt>สุทธิ / Net Amount</dt><dd>{totals ? money(totals.total) : "—"}</dd></div>
      </dl>
    </div>
    <footer className="po-box po-signatures">
      <div><span>{po.orderedBy}</span><b>ผู้จัดทำ<small>Order By</small></b></div>
      <div><span>{poCompany.approver}</span><b>ผู้จัดการ<small>Manager</small></b></div>
    </footer>
  </article>;
}
