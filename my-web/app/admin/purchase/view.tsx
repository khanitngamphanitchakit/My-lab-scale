import Link from "next/link";
import type { ReactNode } from "react";
import { canViewReceiving, operatorName, type Operator } from "../repairs/permissions";
import { money } from "../repairs/quotation";
import { canOrderParts, readStockOverview } from "../stock/store";
import { thaiDate } from "./model";
import { PoForm } from "./po-form";
import { PoLineDecision, PrintButtons } from "./po-controls";
import { PoPaper } from "./po-paper";
import { purchaseTablesReady, readNextPoNumber, readPurchaseOrder, readPurchaseOrders, readShortParts, readSupplierContacts, type OpenPoLine, type PoLineStatus, type PurchaseOrder } from "./store";
import "./purchase.css";

const today = () => new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Bangkok"}).format(new Date());
const stamp = new Intl.DateTimeFormat("th-TH", {timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short"});
const lineLabels: Record<PoLineStatus, string> = {ordered: "รอรับของ", received: "รับของแล้ว", cancelled: "ยกเลิก"};
const lineTone: Record<PoLineStatus, string> = {ordered: "low", received: "ok", cancelled: "out"};
const amount = (satang: number) => (satang / 100).toFixed(2);

function Head({ title, lead, children }: { title: string; lead: string; children?: ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1><p>{lead}</p></div><div className="page-actions">{children}</div></header>;
}

/** The stock menu's "สั่งซื้ออะไหล่" tab: PO list, the new-PO form, or one PO. `legacy` is the old order history. */
export async function PurchaseView({ actor, po, preset, nav, legacy }: { actor: Operator; po?: string; preset?: string; nav: ReactNode; legacy?: ReactNode }) {
  const back = <Link className="ghost-button" href="/admin?view=stock&tab=orders">กลับไปรายการใบสั่งซื้อ</Link>;
  if (!await purchaseTablesReady()) return <section className="repair-work stock-page">
    <Head title="สั่งซื้ออะไหล่" lead="ระบบใบสั่งซื้อกำลังติดตั้ง" />{nav}
    <p className="info-note">ยังไม่ได้เปิดใช้ใบสั่งซื้อในฐานข้อมูลนี้ กรุณาแจ้งผู้ดูแลระบบ</p>
    {legacy}
  </section>;

  if (po === "new" && canOrderParts(actor)) {
    const [short, overview, contacts, nextNumber] = await Promise.all([readShortParts(), readStockOverview(), readSupplierContacts(), readNextPoNumber()]);
    const stock = overview.parts.map(p => ({code: p.code, name: p.name, brand: p.brand, model: p.model, unit: p.unit, on_hand: p.on_hand, unit_cost_satang: p.unit_cost_satang}));
    return <section className="repair-work stock-page">
      <Head title="ออกใบสั่งซื้อ" lead="ติ๊กอะไหล่ที่ขาดสต็อก หรือเพิ่มอะไหล่อื่น กรอกราคาแล้วบันทึก เลขที่ใบสั่งซื้อจะออกให้อัตโนมัติ">{back}</Head>{nav}
      <section className="surface"><PoForm key={preset ?? ""} short={short} stock={stock} contacts={contacts} preset={preset}
        orderedBy={operatorName(actor)} today={today()} nextNumber={nextNumber} /></section>
    </section>;
  }

  const id = Number(po);
  if (po && Number.isSafeInteger(id)) {
    const order = await readPurchaseOrder(id);
    if (!order) return <section className="repair-work stock-page"><Head title="ไม่พบใบสั่งซื้อ" lead="เลขที่ไม่ถูกต้องหรือถูกลบ">{back}</Head>{nav}</section>;
    const paper = poPaperData(order);
    const open = order.lines.filter(line => line.status === "ordered").length;
    return <section className="repair-work stock-page">
      <Head title={`ใบสั่งซื้อ ${order.number}`} lead={`${order.supplier} · ออกเมื่อ ${thaiDate(order.issued_on)} โดย ${order.ordered_by}`}>
        <PrintButtons number={order.number} />{back}
      </Head>{nav}
      <p className="info-note po-receive-note">{open
        ? <>รอรับของ {open} จาก {order.lines.length} รายการ · รับของเข้าสต็อกที่เมนู “อะไหล่ที่รอรับ”{" "}
          {canViewReceiving(actor) && <Link className="button" href={`/admin?view=receiving&po=${order.id}`}>ไปรับของ</Link>}</>
        : <>รับของหรือปิดครบทุกรายการแล้ว · ดูรายละเอียดที่เมนู “อะไหล่ที่รอรับ”{" "}
          {canViewReceiving(actor) && <Link className="ghost-button" href={`/admin?view=receiving&po=${order.id}`}>ดูการรับของ</Link>}</>}</p>
      <div className="po-preview"><PoPaper po={paper} /></div>
    </section>;
  }

  const [orders, short] = await Promise.all([readPurchaseOrders(), readShortParts()]);
  return <section className="repair-work stock-page">
    <Head title="สั่งซื้ออะไหล่" lead="ออกใบสั่งซื้อให้ผู้ขาย พิมพ์ส่ง แล้วรับของเข้าสต็อกทีละรายการเมื่อของมาถึง">
      {canOrderParts(actor) && <Link className="button" href="/admin?view=stock&tab=orders&po=new">+ ออกใบสั่งซื้อ</Link>}
    </Head>{nav}
    {short.length > 0 && <p className="info-note">มีอะไหล่ขาดสต็อก {short.length} รายการที่ยังไม่ได้สั่งซื้อ
      {canOrderParts(actor) && <> · <Link className="text-link" href="/admin?view=stock&tab=orders&po=new">ออกใบสั่งซื้อ</Link></>}</p>}
    <section className="surface"><h2>ใบสั่งซื้อ</h2><div className="queue-table"><table>
      <thead><tr><th>เลขที่</th><th>ผู้ขาย</th><th>วันที่</th><th className="num">ยอดสุทธิ</th><th>สถานะ</th></tr></thead>
      <tbody>{orders.map(o => <tr key={o.id}>
        <td><Link href={`/admin?view=stock&tab=orders&po=${o.id}`}><strong>{o.number}</strong></Link></td>
        <td data-label="ผู้ขาย">{o.supplier}<small>{o.ordered_by}</small></td>
        <td className="nowrap" data-label="วันที่">{thaiDate(o.issued_on)}</td>
        <td className="num" data-label="ยอดสุทธิ">{o.total == null ? "—" : money(o.total)}</td>
        <td data-label="สถานะ"><span className={`stock-pill ${o.open ? "low" : "ok"}`}>{o.open ? `รอรับ ${o.open}/${o.lineCount}` : "ปิดแล้ว"}</span></td>
      </tr>)}</tbody>
    </table>{!orders.length && <p className="queue-empty">ยังไม่มีใบสั่งซื้อ</p>}</div></section>
    {legacy}
  </section>;
}

/** The printable form of a saved PO. */
export function poPaperData(order: PurchaseOrder) {
  return {
    number: order.number, issuedOn: order.issued_on, supplier: order.supplier, attn: order.attn, phone: order.phone, fax: order.fax,
    reference: order.reference, deliveryDays: order.delivery_days, creditDays: order.credit_days, orderedBy: order.ordered_by, note: order.note,
    discount: order.discount_satang ? amount(order.discount_satang) : "",
    lines: order.lines.map(line => ({description: line.description, code: line.part_code, unit: line.unit, quantity: String(line.quantity),
      price: amount(line.unit_price_satang), discount: line.discount_satang ? amount(line.discount_satang) : ""})),
  };
}

/** One PO's lines with their receiving state; open lines get the receive / cancel form for purchasing. */
export function PoReceiveTable({ order, manage }: { order: PurchaseOrder; manage: boolean }) {
  return <section className="surface"><h2>รับของทีละรายการ</h2><div className="queue-table po-line-table"><table>
    <thead><tr><th>#</th><th>อะไหล่</th><th className="num">จำนวน</th><th>สถานะ</th></tr></thead>
    <tbody>{order.lines.map(line => <tr key={line.position}>
      <td data-label="ลำดับ">{line.position + 1}</td>
      <td><Link href={`/admin?view=stock&part=${encodeURIComponent(line.part_code)}`}><strong>{line.description}</strong><small>{line.part_code}</small></Link></td>
      <td className="num" data-label="จำนวน">{line.quantity} {line.unit}</td>
      <td><span className={`stock-pill ${lineTone[line.status]}`}>{lineLabels[line.status]}</span>
        {line.closed_by && <small>{line.closed_by} · {line.closed_at && stamp.format(new Date(line.closed_at))}</small>}
        {line.status === "ordered" && manage && <PoLineDecision po={order.id} position={line.position} quantity={line.quantity} unit={line.unit} today={today()} />}
      </td>
    </tr>)}</tbody>
  </table></div></section>;
}

/** All PO lines still waiting for goods, each with its receive / cancel form. */
export function OpenPoLines({ lines, manage }: { lines: OpenPoLine[]; manage: boolean }) {
  return <div className="queue-table po-line-table"><table>
    <thead><tr><th>ใบสั่งซื้อ</th><th>ผู้ขาย</th><th>อะไหล่</th><th className="num">จำนวน</th><th>วันที่สั่ง</th>{manage && <th>รับเข้าสต็อก</th>}</tr></thead>
    <tbody>{lines.map(line => <tr key={`${line.po_id}-${line.position}`}>
      <td className="nowrap"><Link className="repair-link" href={`/admin?view=receiving&po=${line.po_id}`}>{line.number}</Link></td>
      <td data-label="ผู้ขาย">{line.supplier || "—"}</td>
      <td><Link href={`/admin?view=stock&part=${encodeURIComponent(line.part_code)}`}><strong>{line.description}</strong><small>{line.part_code}</small></Link></td>
      <td className="num" data-label="จำนวน">{line.quantity} {line.unit}</td>
      <td data-label="วันที่สั่ง">{thaiDate(line.issued_on)}</td>
      {manage && <td><PoLineDecision po={line.po_id} position={line.position} quantity={line.quantity} unit={line.unit} today={today()} /></td>}
    </tr>)}</tbody>
  </table></div>;
}
