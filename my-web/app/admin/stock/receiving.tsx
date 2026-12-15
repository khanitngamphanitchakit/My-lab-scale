import Image from "next/image";
import Link from "next/link";
import type { Operator } from "../repairs/permissions";
import { quotationCompany } from "../repairs/quotation";
import { OrderDecision, PrintPurchaseOrder } from "./forms";
import { SuggestionLists } from "./pickers";
import { canManageStock, readOrders, readSuggestions, type PartOrder } from "./store";
import { OpenPoLines, PoReceiveTable, poPaperData } from "../purchase/view";
import { PrintButtons } from "../purchase/po-controls";
import { PoPaper } from "../purchase/po-paper";
import { thaiDate } from "../purchase/model";
import { readOpenPoLines, readPurchaseOrder } from "../purchase/store";
import "../repairs/workspace.css";
import "./stock.css";

const queueUrl = "/admin?view=receiving";
const day = new Intl.DateTimeFormat("th-TH", {timeZone:"Asia/Bangkok", dateStyle:"medium"});
const inputDate = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Bangkok"});
const statuses = {ordered:"รอรับของ", received:"รับของแล้ว", cancelled:"ยกเลิกแล้ว"};
const tones = {ordered:"low", received:"ok", cancelled:"out"};

function PartName({ line }: { line: PartOrder }) {
  return <><strong>{line.part_name}</strong><small>{[line.part_code, line.brand, line.model].filter(Boolean).join(" · ")}</small></>;
}

// po: a purchase order from the PO system (purchase_orders); orderId: an order from the older single-line list.
export async function ReceivingView({ actor, orderId, po }: { actor: Operator; orderId?: number; po?: number }) {
  const canReceive = canManageStock(actor);
  const today = inputDate.format(new Date());
  if (po !== undefined) return <PoReceiving po={po} canReceive={canReceive} />;
  if (orderId === undefined) {
    const [pending, poLines] = await Promise.all([readOrders("pending"), readOpenPoLines()]);
    const suggestions = canReceive && (pending.length || poLines.length) ? await readSuggestions() : null;
    return <section className="repair-work stock-page">
      {suggestions && <SuggestionLists data={suggestions} />}
      <header className="page-head"><div><h1>อะไหล่ที่รอรับ</h1><p>{canReceive ? "กดรับของในแถวของอะไหล่ที่ได้รับ เพื่อบันทึกเข้าสต็อก" : "เลือกเลขใบสั่งซื้อเพื่อดูรายละเอียด"}</p></div></header>
      {poLines.length > 0 && <section className="surface"><h2>ใบสั่งซื้อ (PO) ที่รอรับของ</h2><OpenPoLines lines={poLines} manage={canReceive} /></section>}
      {(pending.length > 0 || !poLines.length) && <section className="surface">{poLines.length > 0 && <h2>รายการสั่งซื้อเดิม</h2>}{pending.length ? <div className="queue-table"><table>
        <thead><tr><th>ใบสั่งซื้อ</th><th>ผู้ขาย</th><th>อะไหล่</th><th className="num">จำนวน</th><th>วันที่สั่ง</th>{canReceive && <th>รับเข้าสต็อก</th>}</tr></thead>
        <tbody>{pending.map(line => <tr key={line.id}>
          <td><Link className="repair-link" href={`${queueUrl}&order=${line.id}`}>{line.po_number || `ใบสั่งซื้อ #${line.id}`}</Link></td>
          <td data-label="ผู้ขาย">{line.supplier || "—"}</td><td><PartName line={line} /></td><td className="num" data-label="จำนวน">{line.quantity}</td>
          <td data-label="วันที่สั่ง">{day.format(new Date(line.ordered_at))}</td>
          {canReceive && <td><OrderDecision id={line.id} quantity={line.quantity} poNumber={line.po_number} today={today} mode="receive" /></td>}
        </tr>)}</tbody>
      </table></div> : <p className="queue-empty">ไม่มีอะไหล่ที่รอรับ</p>}</section>}
    </section>;
  }

  const lines = Number.isSafeInteger(orderId) && orderId > 0 ? await readOrders(orderId) : [];
  const order = lines[0];
  const back = <Link className="ghost-button" href={queueUrl}>กลับไปยังอะไหล่ที่รอรับ</Link>;
  if (!order) return <section className="repair-work"><header className="page-head"><h1>ไม่พบใบสั่งซื้อ</h1>{back}</header></section>;
  const title = `ใบสั่งซื้อ ${order.po_number || "#" + order.id}`;
  const suggestions = canReceive && lines.some(line => line.status === "ordered") ? await readSuggestions() : null;
  return <section className="repair-work stock-page receiving-detail">
    {suggestions && <SuggestionLists data={suggestions} />}
    <header className="page-head">
      <div><h1>{title}</h1><p>{order.supplier} · ออกเมื่อ {day.format(new Date(order.ordered_at))} โดย {order.ordered_by}</p></div>
      <div className="page-actions"><PrintPurchaseOrder />{back}</div>
    </header>
    <section className="surface"><h2>รับของทีละรายการ</h2><div className="queue-table"><table>
      <thead><tr><th>#</th><th>อะไหล่</th><th className="num">จำนวน</th><th>สถานะ</th></tr></thead>
      <tbody>{lines.map((line, i) => <tr key={line.id}>
        <td data-label="ลำดับ">{i + 1}</td><td><PartName line={line} /></td><td className="num" data-label="จำนวน">{line.quantity}</td>
        <td><span className={`stock-pill ${tones[line.status]}`}>{statuses[line.status]}</span>
          {line.closed_by && <small>{line.closed_by}{line.closed_at && ` · ${day.format(new Date(line.closed_at))}`}</small>}
          {canReceive && line.status === "ordered" && <OrderDecision id={line.id} quantity={line.quantity} poNumber={line.po_number} today={today} mode="both" />}
        </td>
      </tr>)}</tbody>
    </table></div></section>
    <article className="surface po-paper" aria-label="เอกสารใบสั่งซื้อ">
      <header><Image src="/logo.png" alt="MLS" width={104} height={40} unoptimized />
        <div><strong>{quotationCompany.name}</strong><p>{quotationCompany.details[0]}</p></div></header>
      <h2>{title}</h2>
      <p>ผู้ขาย {order.supplier || "—"} · วันที่ {day.format(new Date(order.ordered_at))} · ผู้สั่งซื้อ {order.ordered_by}</p>
      <table><thead><tr><th>ลำดับ</th><th>รหัสอะไหล่</th><th>รายการ</th><th>จำนวน</th></tr></thead>
        <tbody>{lines.map((line, i) => <tr key={line.id}><td>{i + 1}</td><td>{line.part_code || "—"}</td>
          <td>{[line.part_name, line.brand, line.model].filter(Boolean).join(" · ")}{line.note && <p>{line.note}</p>}</td><td>{line.quantity}</td></tr>)}</tbody>
      </table>
    </article>
  </section>;
}

/** One purchase order: receive its lines one by one, with the printable document below. */
async function PoReceiving({ po, canReceive }: { po: number; canReceive: boolean }) {
  const back = <Link className="ghost-button" href={queueUrl}>กลับไปยังอะไหล่ที่รอรับ</Link>;
  const order = await readPurchaseOrder(po);
  if (!order) return <section className="repair-work"><header className="page-head"><h1>ไม่พบใบสั่งซื้อ</h1>{back}</header></section>;
  const suggestions = canReceive && order.lines.some(line => line.status === "ordered") ? await readSuggestions() : null;
  return <section className="repair-work stock-page receiving-detail">
    {suggestions && <SuggestionLists data={suggestions} />}
    <header className="page-head">
      <div><h1>ใบสั่งซื้อ {order.number}</h1><p>{order.supplier} · ออกเมื่อ {thaiDate(order.issued_on)} โดย {order.ordered_by}</p></div>
      <div className="page-actions"><PrintButtons number={order.number} />{back}</div>
    </header>
    <PoReceiveTable order={order} manage={canReceive} />
    <div className="po-preview"><PoPaper po={poPaperData(order)} /></div>
  </section>;
}
