import Image from "next/image";
import Link from "next/link";
import type { Operator } from "../repairs/permissions";
import { quotationCompany } from "../repairs/quotation";
import { OrderDecision, PrintPurchaseOrder } from "./forms";
import { SuggestionLists } from "./pickers";
import { canManageStock, readOrders, readSuggestions, type PartOrder } from "./store";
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

export async function ReceivingView({ actor, orderId }: { actor: Operator; orderId?: number }) {
  if (orderId === undefined) {
    const pending = await readOrders("pending");
    return <section className="repair-work stock-page">
      <header className="page-head"><div><h1>อะไหล่ที่รอรับ</h1><p>เลือกใบสั่งซื้อเพื่อรับอะไหล่เข้าสต็อกทีละรายการ</p></div></header>
      <section className="surface">{pending.length ? <div className="queue-table"><table>
        <thead><tr><th>ใบสั่งซื้อ</th><th>ผู้ขาย</th><th>อะไหล่</th><th className="num">จำนวน</th><th>วันที่สั่ง</th></tr></thead>
        <tbody>{pending.map(line => <tr key={line.id}>
          <td><Link className="repair-link" href={`${queueUrl}&order=${line.id}`}>{line.po_number || `ใบสั่งซื้อ #${line.id}`}</Link></td>
          <td>{line.supplier || "—"}</td><td><PartName line={line} /></td><td className="num">{line.quantity}</td>
          <td>{day.format(new Date(line.ordered_at))}</td>
        </tr>)}</tbody>
      </table></div> : <p className="queue-empty">ไม่มีอะไหล่ที่รอรับ</p>}</section>
    </section>;
  }

  const lines = Number.isSafeInteger(orderId) && orderId > 0 ? await readOrders(orderId) : [];
  const order = lines[0];
  const back = <Link className="ghost-button" href={queueUrl}>กลับไปยังอะไหล่ที่รอรับ</Link>;
  if (!order) return <section className="repair-work"><header className="page-head"><h1>ไม่พบใบสั่งซื้อ</h1>{back}</header></section>;
  const title = `ใบสั่งซื้อ ${order.po_number || "#" + order.id}`;
  const canReceive = canManageStock(actor);
  const suggestions = canReceive && lines.some(line => line.status === "ordered") ? await readSuggestions() : null;
  const today = inputDate.format(new Date());
  return <section className="repair-work stock-page receiving-detail">
    {suggestions && <SuggestionLists data={suggestions} />}
    <header className="page-head">
      <div><h1>{title}</h1><p>{order.supplier} · ออกเมื่อ {day.format(new Date(order.ordered_at))} โดย {order.ordered_by}</p></div>
      <div className="page-actions"><PrintPurchaseOrder />{back}</div>
    </header>
    <section className="surface"><h2>รับของทีละรายการ</h2><div className="queue-table"><table>
      <thead><tr><th>#</th><th>อะไหล่</th><th className="num">จำนวน</th><th>สถานะ</th></tr></thead>
      <tbody>{lines.map((line, i) => <tr key={line.id}>
        <td>{i + 1}</td><td><PartName line={line} /></td><td className="num">{line.quantity}</td>
        <td><span className={`stock-pill ${tones[line.status]}`}>{statuses[line.status]}</span>
          {line.closed_by && <small>{line.closed_by}{line.closed_at && ` · ${day.format(new Date(line.closed_at))}`}</small>}
          {canReceive && line.status === "ordered" && <OrderDecision id={line.id} quantity={line.quantity} poNumber={line.po_number} today={today} canReceive />}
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
