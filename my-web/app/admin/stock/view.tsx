import Link from "next/link";
import type { ReactNode } from "react";
import { jobNumber } from "../repairs/model";
import { hasOrderButton, type Operator } from "../repairs/permissions";
import { AdjustForm, ClosedJobRequest, IssueForm, OrderDecision, PartForm, ReceiveForm, RequestDecision, StockTable } from "./forms";
import { canManageStock, canOrderParts, requestsInMine, readOrders, readPart, readRequests, readSerials, readStockOverview, readSuggestions, type Movement } from "./store";
import { SuggestionLists } from "./pickers";
import { PurchaseView } from "../purchase/view";
import "../repairs/workspace.css";
import "./stock.css";
import { photographedParts } from "../repairs/parts-store";

export type StockTab = "list" | "requests" | "orders" | "new";
const day = new Intl.DateTimeFormat("th-TH", {timeZone:"Asia/Bangkok", dateStyle:"medium"});
const stamp = new Intl.DateTimeFormat("th-TH", {timeZone:"Asia/Bangkok", dateStyle:"short", timeStyle:"short"});
const baht = new Intl.NumberFormat("th-TH", {minimumFractionDigits:2, maximumFractionDigits:2});
const showDay = (value: string) => value ? day.format(new Date(value + "T00:00:00+07:00")) : "—";
const today = () => new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Bangkok"}).format(new Date());
const kindLabels: Record<Movement["kind"], string> = {receive:"รับเข้า", issue:"เบิกออก", adjust:"ปรับยอด"};
const requestLabels = {pending:"รอตัดสต็อก", issued:"ตัดสต็อกแล้ว", rejected:"ปฏิเสธ"};
const orderLabels = {ordered:"รอรับของ", received:"รับของแล้ว", cancelled:"ยกเลิก"};

function Head({ title, lead, children }: { title: string; lead: string; children?: ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1><p>{lead}</p></div><div className="page-actions">{children}</div></header>;
}

function Tabs({ tab, pending, orders, actor }: { tab: StockTab | "part"; pending: number; orders: number; actor: Operator }) {
  // Purchasing handles requests from "หน้าที่ของฉัน" instead.
  const items: [StockTab, string, number?][] = [["list","รายการสต็อก"],
    ...(requestsInMine(actor) ? [] : [["requests","คำขอเบิกจากช่าง",pending] as [StockTab, string, number]]),
    // Purchasing has its own "สั่งซื้ออะไหล่" button in the side menu; others still see the orders here.
    ...(hasOrderButton(actor) ? [] : [["orders","สั่งซื้ออะไหล่",orders] as [StockTab, string, number]])];
  if (canManageStock(actor)) items.push(["new","+ เพิ่มอะไหล่ใหม่"]);
  return <nav className="stock-tabs" aria-label="เมนูสต็อก">{items.map(([id, label, count]) =>
    <Link key={id} href={id === "list" ? "/admin?view=stock" : `/admin?view=stock&tab=${id}`} aria-current={tab === id ? "page" : undefined}>
      {label}{count ? <span className="count-pill">{count}</span> : null}
    </Link>)}</nav>;
}

/** Technicians' part requests. Shown in the stock menu, and in purchasing's "หน้าที่ของฉัน". */
/** A request keeps "name · brand · model" as one text: the name stands alone, the rest goes beside the code like in the other part tables. */
function RequestedPart({ name, code }: { name: string; code: string }) {
  const [title, ...details] = name.split(" · ");
  return <><strong>{title}</strong><small>{[code, ...details].join(" · ")}</small></>;
}

export async function PartRequests({ actor }: { actor: Operator }) {
  const requests = await readRequests();
  const serials = await readSerials([...new Set(requests.filter(r => r.status === "pending").map(r => r.part_code))]);
  const manage = canManageStock(actor);
  const photos = new Set(await photographedParts());
  return <section className="surface"><div className="queue-table"><table>
        <thead><tr><th>Job</th><th>อะไหล่</th><th className="num">จำนวน</th><th className="num">คงเหลือ</th><th>ผู้ขอ</th><th>สถานะ</th></tr></thead>
        <tbody>{requests.map(r => <tr key={r.request_key}>
          <td className="nowrap"><Link href={`/admin?job=${r.job_id}`}><strong>{jobNumber(r.job_id)}</strong><small>{r.customer}</small></Link></td>
          <td><div className="part-cell">{photos.has(r.part_code) && <PartPhoto code={r.part_code} />}
            <Link href={`/admin?view=stock&part=${encodeURIComponent(r.part_code)}`}><RequestedPart name={r.part_name} code={r.part_code} /></Link></div></td>
          <td className="num" data-label="จำนวน">{r.quantity}</td>
          <td className="num" data-label="คงเหลือ">{r.on_hand ?? "—"}</td>
          <td className="requester" data-label="ผู้ขอ">{r.requested_by}<small>{stamp.format(new Date(r.requested_at))}</small></td>
          <td>
            <span className={`stock-pill ${r.status === "pending" ? "low" : r.status === "issued" ? "ok" : "out"}`}>{requestLabels[r.status]}</span>
            {r.handled_by && <small>{r.handled_by} · {r.handled_at && stamp.format(new Date(r.handled_at))}</small>}
            {r.status === "pending" && manage && !r.job_active && <ClosedJobRequest requestKey={r.request_key} />}
            {r.status === "pending" && manage && r.job_active && r.on_hand == null && <div className="request-decision">
              <p className="repair-error">ไม่พบอะไหล่นี้ในสต็อก</p>
              <Link className="button" href={`/admin?view=stock&tab=new&add=${encodeURIComponent(r.part_name)}`}>เพิ่มอะไหล่ใหม่</Link></div>}
            {r.status === "pending" && manage && r.job_active && r.on_hand != null && <RequestDecision requestKey={r.request_key} partCode={r.part_code} shownStock={r.on_hand}
              quantity={r.quantity} serials={serials[r.part_code] ?? []} canIssue={r.on_hand >= r.quantity} canOrder={canOrderParts(actor)} />}
          </td>
        </tr>)}</tbody>
      </table>{!requests.length && <p className="queue-empty">ยังไม่มีคำขอเบิกอะไหล่</p>}</div></section>;
}

type ViewProps = { actor: Operator; tab: StockTab; code?: string; orderFor?: string; po?: string; /** Name to start a new part with. */ add?: string };
export async function StockView(props: ViewProps) {
  const [content, suggestions] = await Promise.all([StockContent(props), readSuggestions()]);
  return <><SuggestionLists data={suggestions} />{content}</>;
}

async function StockContent({ actor, tab, code, orderFor, po, add }: ViewProps) {
  const overview = await readStockOverview();
  const nav = <Tabs tab={code ? "part" : tab} pending={overview.pendingRequests} orders={overview.openOrders} actor={actor} />;
  if (code) return <PartDetail actor={actor} code={code} nav={nav} />;

  if (tab === "new" && canManageStock(actor)) return <section className="repair-work stock-page">
    <Head title="เพิ่มอะไหล่ใหม่" lead="สร้างรายการอะไหล่ที่ยังไม่มีในระบบ พร้อมจำนวนที่มีอยู่ ถ้ายังไม่มีของระบบจะพาไปสั่งซื้อ" />{nav}
    {add && <p className="info-note">ยังไม่มี “{add}” ในระบบ กรอกข้อมูลแล้วกดเพิ่มอะไหล่</p>}
    <div className="surface form-card"><PartForm existing={overview.parts} initialName={add} /></div>
  </section>;

  if (tab === "requests") return <section className="repair-work stock-page">
    <Head title="คำขอเบิกจากช่าง" lead="คำขอเบิกอะไหล่จากใบงานซ่อม ฝ่ายจัดซื้อตรวจสต็อกแล้วตัดสต็อกหรือปฏิเสธ" />{nav}
    <PartRequests actor={actor} />
  </section>;

  if (tab === "orders") {
    const orders = await readOrders();
    const manage = canManageStock(actor);
    const mine = actor.displayName?.trim() || actor.username;
    // Orders made before purchase orders existed: kept as read-only history, open ones can still be received.
    const legacy = orders.length ? <>
      <section className="surface"><h2>ประวัติการสั่งซื้อเดิม</h2><div className="queue-table"><table>
        <thead><tr><th>#</th><th>อะไหล่</th><th className="num">จำนวน</th><th>ผู้ขาย / PO</th><th>ผู้สั่ง</th><th>สถานะ</th></tr></thead>
        <tbody>{orders.map(o => <tr key={o.id}>
          <td>{o.id}</td>
          <td>{o.part_code ? <Link href={`/admin?view=stock&part=${encodeURIComponent(o.part_code)}`}><strong>{o.part_name}</strong><small>{[o.part_code, o.brand, o.model].filter(Boolean).join(" · ")}</small></Link>
            : <><strong>{o.part_name}</strong><small>อะไหล่ใหม่ · {[o.brand, o.model].filter(Boolean).join(" · ")}</small></>}
            {o.job_id && <small>สำหรับ Job <Link href={`/admin?job=${o.job_id}`}>{jobNumber(o.job_id)}</Link></small>}
            {o.note && <small>{o.note}</small>}</td>
          <td className="num" data-label="จำนวน">{o.quantity}</td>
          <td data-label="ผู้ขาย / PO">{o.supplier || "—"}<small>{o.po_number}</small></td>
          <td data-label="ผู้สั่ง">{o.ordered_by}<small>{stamp.format(new Date(o.ordered_at))}</small></td>
          <td><span className={`stock-pill ${o.status === "ordered" ? "low" : o.status === "received" ? "ok" : "out"}`}>{orderLabels[o.status]}</span>
            {o.closed_by && <small>{o.closed_by} · {o.closed_at && stamp.format(new Date(o.closed_at))}</small>}
            {o.status === "ordered" && (manage || o.ordered_by === mine) &&
              <OrderDecision id={o.id} quantity={o.quantity} poNumber={o.po_number} today={today()} mode={manage ? "both" : "cancel"} />}</td>
        </tr>)}</tbody>
      </table></div></section>
    </> : undefined;
    return <PurchaseView actor={actor} po={po} preset={orderFor} nav={nav} legacy={legacy} />;
  }

  const parts = overview.parts;
  const low = parts.filter(p => p.min_stock > 0 && p.on_hand <= p.min_stock).length;
  const out = parts.filter(p => p.on_hand < 1).length;
  const value = parts.reduce((sum, p) => sum + (p.unit_cost_satang ?? 0) * p.on_hand, 0);
  return <section className="repair-work stock-page">
    <Head title="สต็อกอะไหล่" lead="เช็คยอดคงเหลือ เบิก ตัดสต็อก และสั่งซื้ออะไหล่ เลือกรายการเพื่อดูประวัติรับ-เบิกและ S/N" />{nav}
    <dl className="stock-stats">
      <div><dt>รายการอะไหล่</dt><dd>{parts.length.toLocaleString("th-TH")}</dd></div>
      <div><dt>ชิ้นคงเหลือรวม</dt><dd>{parts.reduce((s, p) => s + p.on_hand, 0).toLocaleString("th-TH")}</dd></div>
      <div className={low ? "warn" : undefined}><dt>ต่ำกว่าขั้นต่ำ</dt><dd>{low}</dd></div>
      <div><dt>หมดสต็อก</dt><dd>{out}</dd></div>
      <div className={overview.pendingRequests ? "warn" : undefined}><dt>คำขอรอตัดสต็อก</dt><dd>{overview.pendingRequests}</dd></div>
      {value > 0 && <div><dt>มูลค่าตามทุน (ที่มีราคา)</dt><dd>{baht.format(value / 100)}</dd></div>}
    </dl>
    {parts.length ? <StockTable parts={parts} photos={await photographedParts()} /> : <section className="surface"><p>ยังไม่มีข้อมูลอะไหล่ นำเข้าจาก Excel ด้วยคำสั่ง <code>npm run parts:import</code> หรือเพิ่มอะไหล่ใหม่</p></section>}
  </section>;
}

async function PartDetail({ actor, code, nav }: { actor: Operator; code: string; nav: ReactNode }) {
  const detail = await readPart(code);
  if (!detail) return <section className="repair-work stock-page"><Head title="ไม่พบอะไหล่" lead="รหัสอะไหล่ไม่ถูกต้องหรือถูกลบ" />{nav}</section>;
  const { part, movements, serials, orders } = detail;
  const manage = canManageStock(actor);
  const tone = part.on_hand < 1 ? "out" : part.min_stock > 0 && part.on_hand <= part.min_stock ? "low" : "ok";
  const ordered = orders.reduce((s, o) => s + o.quantity, 0);
  const photo = (await photographedParts()).includes(part.code);
  return <section className="repair-work stock-page">
    <Head title={part.name} lead={`${part.code}${part.brand ? " · " + part.brand : ""}${part.model ? " · รุ่น " + part.model : ""}`}>
      {canOrderParts(actor) && <Link className="ghost-button" href={`/admin?view=stock&tab=orders&po=new&order=${encodeURIComponent(part.code)}`}>สั่งซื้อเพิ่ม</Link>}
      <Link className="ghost-button" href="/admin?view=stock">กลับไปรายการ</Link>
    </Head>
    {nav}
    {photo && <div className="part-photo-detail"><PartPhoto code={part.code} large /></div>}
    <dl className="stock-stats">
      <div className={tone === "ok" ? undefined : "warn"}><dt>คงเหลือ</dt><dd><span className={`stock-pill ${tone}`}>{part.on_hand} {part.unit}</span></dd></div>
      <div><dt>สต็อกขั้นต่ำ</dt><dd>{part.min_stock || "—"}</dd></div>
      <div><dt>กำลังสั่งซื้อ</dt><dd>{ordered || "—"}</dd></div>
      <div><dt>ชั้นวาง</dt><dd>{part.shelf || "—"}</dd></div>
      <div><dt>ราคาทุน/หน่วย</dt><dd>{part.unit_cost_satang == null ? "—" : baht.format(part.unit_cost_satang / 100)}</dd></div>
    </dl>
    {manage && <div className="stock-actions">
      <details className="surface" open={part.on_hand > 0}><summary>เบิกออก / ตัดสต็อก</summary>
        {part.on_hand > 0 ? <IssueForm part={part} serials={serials.map(s => s.serial)} today={today()} /> : <p className="repair-error">สต็อกหมด สั่งซื้อหรือรับเข้าก่อน</p>}</details>
      <details className="surface" open={part.on_hand < 1}><summary>รับเข้าสต็อก</summary><ReceiveForm part={part} today={today()} /></details>
      <details className="surface"><summary>ปรับยอดตามการนับจริง</summary><AdjustForm part={part} /></details>
      <details className="surface"><summary>แก้ไขข้อมูล / เปลี่ยนรูปอะไหล่</summary><PartForm part={part} photo={photo ? `/admin/photos?part=${encodeURIComponent(part.code)}` : undefined} /></details>
    </div>}
    {serials.length > 0 && <section className="surface"><h2>S/N ที่อยู่ในสต็อก ({serials.length})</h2>
      <ul className="serial-chips">{serials.map(s => <li key={s.serial}>{s.serial}{s.quantity > 1 && ` ×${s.quantity}`}</li>)}</ul></section>}
    <section className="surface"><h2>ประวัติรับ-เบิก</h2>
      <p className="surface-lead">{movements.length} รายการล่าสุด{part.source && ` · ข้อมูลตั้งต้นจาก ${part.source}`}</p>
      <div className="queue-table"><table>
        <thead><tr><th>วันที่</th><th>รายการ</th><th className="num">จำนวน</th><th>S/N</th><th>ผู้รับ/ผู้จ่าย</th><th>บริษัท / ลูกค้า</th><th>อ้างอิง</th></tr></thead>
        <tbody>{movements.map(m => <tr key={m.id}>
          <td className="nowrap" data-label="วันที่">{showDay(m.moved_on)}</td>
          <td data-label="รายการ"><span className={`stock-kind ${m.kind}`}>{kindLabels[m.kind]}</span></td>
          <td className="num" data-label="จำนวน">{m.quantity > 0 ? "+" : ""}{m.quantity}</td>
          <td className="nowrap" data-label="S/N">{m.serial || "—"}</td>
          <td data-label="ผู้รับ/ผู้จ่าย">{m.handled_by || "—"}{m.sales && <small>ฝ่ายขาย {m.sales}</small>}</td>
          <td data-label="บริษัท / ลูกค้า">{m.party || "—"}</td>
          <td data-label="อ้างอิง">{m.po_number && <small>PO {m.po_number}</small>}
            {m.job_id && <small>Job <Link href={`/admin?job=${m.job_id}`}>{jobNumber(m.job_id)}</Link></small>}
            {m.order_id && <small>ใบสั่งซื้อ #{m.order_id}</small>}
            {m.note && <small>{m.note}</small>}
            <small className="muted">บันทึกโดย {m.recorded_by}</small></td>
        </tr>)}</tbody>
      </table>{!movements.length && <p className="queue-empty">ยังไม่มีประวัติ</p>}</div>
    </section>
  </section>;
}

/** The technician's photo of a part added from a repair job; opens full size. */
function PartPhoto({ code, large = false }: { code: string; large?: boolean }) {
  const src = `/admin/photos?part=${encodeURIComponent(code)}`;
  return <a className={large ? "part-photo-link large" : "part-photo-link"} href={src} target="_blank" rel="noreferrer">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt={`รูปอะไหล่ ${code}`} /></a>;
}
