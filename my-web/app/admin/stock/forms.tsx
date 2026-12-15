"use client";

import { ActionLabel } from "../action-label";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  adjustAction, createOrderAction, createPartAction, issueAction, orderDecisionAction, receiveAction,
  requestDecisionAction, updatePartAction, type FormState,
} from "./actions";
import type { Part } from "./store";
import { matchParts, PartPicker } from "./pickers";
import { PartPhotoField } from "./part-photo-field";

type Action = (state: FormState, form: FormData) => Promise<FormState>;
const initial: FormState = {ok:false, message:""};

// Wraps a server action: disables the fields while saving, shows the result, and clears the form after success.
// After a success it also closes the section (<details>) the form sits in and shows the result as a popup,
// since the message inside a closed section would not be seen.
function ActionForm({ action, submit, children, className = "repair-form", danger, confirm, decision }: {
  action: Action; submit: ReactNode; children?: ReactNode; className?: string; danger?: ReactNode; confirm?: string; decision?: string;
}) {
  const [state, run, pending] = useActionState(action, initial);
  const form = useRef<HTMLFormElement>(null);
  const [dismissed, setDismissed] = useState<number>();
  const showToast = state.ok && !!state.message && state.at !== dismissed;
  useEffect(() => {
    if (!state.ok || state.at === undefined) return;
    const section = form.current?.closest("details");
    if (section) section.open = false;
    const timer = setTimeout(() => setDismissed(state.at), 4000);
    return () => clearTimeout(timer);
  }, [state]);
  return <>
  {showToast && <p className="stock-toast" role="status" onClick={() => setDismissed(state.at)}>✓ {state.message}</p>}
  <form ref={form} key={state.at} action={run} className={className}
    onSubmit={e => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
    <fieldset disabled={pending}>
      {children}
      <div className="stock-buttons">
        <button className="button" type="submit" name={decision && "decision"} value={decision}><ActionLabel busy={pending}>{submit}</ActionLabel></button>
        {danger}
      </div>
      {state.message && !state.ok && <p role="status" className="repair-error">{state.message}</p>}
    </fieldset>
  </form>
  </>;
}

const Hidden = ({ values }: { values: Record<string, string | number> }) =>
  <>{Object.entries(values).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}</>;

function SerialPicker({ serials, quantity }: { serials: string[]; quantity: number }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  if (!serials.length) return null;
  const shown = serials.filter(s => s.toLowerCase().includes(filter.toLowerCase())).slice(0, 200);
  return <div className="serial-picker">
    <div className="serial-head"><strong>เลือก S/N ที่จ่ายออก</strong>
      <span>เลือกแล้ว {chosen.length}/{quantity} · ไม่เลือกก็ได้ถ้าไม่ต้องติดตาม S/N</span></div>
    {serials.length > 12 && <input type="search" placeholder="ค้นหา S/N" value={filter} onChange={e => setFilter(e.target.value)} />}
    <div className="serial-options">{shown.map(serial => <label key={serial} className={chosen.includes(serial) ? "picked" : undefined}>
      <input type="checkbox" name="serial" value={serial} checked={chosen.includes(serial)}
        onChange={e => setChosen(e.target.checked ? [...chosen, serial] : chosen.filter(s => s !== serial))} /> {serial}
    </label>)}</div>
  </div>;
}

export function IssueForm({ part, serials, today }: { part: Part; serials: string[]; today: string }) {
  const [quantity, setQuantity] = useState("1");
  return <ActionForm action={issueAction} submit="เบิกและตัดสต็อก">
    <Hidden values={{code: part.code, shownStock: part.on_hand}} />
    <div className="stock-grid">
      <label>จำนวน ({part.unit})<input name="quantity" type="number" min="1" max={part.on_hand} required value={quantity}
        onChange={e => setQuantity(e.target.value)} /></label>
      <label>วันที่เบิก<input name="movedOn" type="date" defaultValue={today} /></label>
      <label>เลข Job (ถ้ามี)<input name="job" inputMode="numeric" placeholder="เช่น 125" /></label>
      <label>ชื่อบริษัทลูกค้า / ผู้รับ<input name="party" maxLength={200} list="dl-customers" autoComplete="off" /></label>
      <label>ชื่อผู้จ่าย<input name="handledBy" maxLength={200} list="dl-people" autoComplete="off" /></label>
      <label>ชื่อฝ่ายขาย MLS<input name="sales" maxLength={200} list="dl-people" autoComplete="off" /></label>
    </div>
    <SerialPicker serials={serials} quantity={Number(quantity) || 0} />
    <label>หมายเหตุ<textarea name="note" rows={2} maxLength={1000} /></label>
  </ActionForm>;
}

export function ReceiveForm({ part, today }: { part: Part; today: string }) {
  return <ActionForm action={receiveAction} submit="รับเข้าสต็อก">
    <Hidden values={{code: part.code, shownStock: part.on_hand}} />
    <div className="stock-grid">
      <label>จำนวน ({part.unit})<input name="quantity" type="number" min="1" required defaultValue="1" /></label>
      <label>วันที่รับ<input name="movedOn" type="date" defaultValue={today} /></label>
      <label>ชื่อผู้รับ<input name="handledBy" maxLength={200} list="dl-people" autoComplete="off" /></label>
      <label>ชื่อบริษัทผู้ขาย<input name="party" maxLength={200} list="dl-vendors" autoComplete="off" /></label>
      <label>เลขที่ PO MLS<input name="poNumber" maxLength={200} /></label>
    </div>
    <label>S/N (ถ้ามี · หนึ่งหมายเลขต่อบรรทัด จำนวนต้องเท่ากับที่รับ)<textarea name="serials" rows={3} /></label>
    <label>หมายเหตุ<textarea name="note" rows={2} maxLength={1000} /></label>
  </ActionForm>;
}

export function AdjustForm({ part }: { part: Part }) {
  return <ActionForm action={adjustAction} submit="ปรับยอด" confirm="ยืนยันปรับยอดคงเหลือตามที่นับได้จริง?">
    <Hidden values={{code: part.code, shownStock: part.on_hand}} />
    <p className="info-note">ในระบบคงเหลือ <strong>{part.on_hand} {part.unit}</strong> ใส่ยอดที่นับได้จริง ระบบจะบันทึกส่วนต่างไว้ในประวัติ</p>
    <label>ยอดที่นับได้จริง<input name="counted" type="number" min="0" required /></label>
    <label>เหตุผล<input name="note" required maxLength={1000} placeholder="เช่น ตรวจนับประจำเดือน" /></label>
  </ActionForm>;
}

export function PartForm({ part, existing, photo, initialName }: { part?: Part; existing?: Part[]; /** URL of the current photo, if any. */ photo?: string; initialName?: string }) {
  const [typed, setTyped] = useState({name: initialName ?? "", brand: "", model: ""});
  // While adding a new part, show parts that already look like it so nobody creates a second entry by mistake.
  const similar = existing && typed.name.trim().length >= 2
    ? matchParts(existing, [typed.name, typed.brand, typed.model].join(" "), 8) : [];
  const track = (field: keyof typeof typed) => existing ? {onChange: (e: { target: { value: string } }) => setTyped(t => ({...t, [field]: e.target.value}))} : {};
  return <ActionForm action={part ? updatePartAction : createPartAction} submit={part ? "บันทึกข้อมูล" : "เพิ่มอะไหล่"}>
    {part && <Hidden values={{code: part.code}} />}
    <div className="stock-grid">
      <label>ชื่อสินค้า<input name="name" required maxLength={200} defaultValue={part?.name ?? initialName} list="dl-names" autoComplete="off" {...track("name")} /></label>
      <label>ยี่ห้อ<input name="brand" maxLength={200} defaultValue={part?.brand} list="dl-brands" autoComplete="off" {...track("brand")} /></label>
      <label>รุ่น<input name="model" maxLength={200} defaultValue={part?.model} list="dl-models" autoComplete="off" {...track("model")} /></label>
      <label>ชั้นวาง<input name="shelf" maxLength={200} defaultValue={part?.shelf} list="dl-shelves" autoComplete="off" /></label>
      <label>หน่วยนับ<input name="unit" maxLength={20} defaultValue={part?.unit ?? "ชิ้น"} list="dl-units" autoComplete="off" /></label>
      <label>สต็อกขั้นต่ำ<input name="minStock" type="number" min="0" defaultValue={part?.min_stock ?? 0} /></label>
      <label>ราคาทุน/หน่วย (บาท)<input name="unitCost" inputMode="decimal"
        defaultValue={part?.unit_cost_satang == null ? "" : (part.unit_cost_satang / 100).toString()} /></label>
      {!part && <label>จำนวนที่มีอยู่ตอนนี้<input name="onHand" type="number" min="0" step="1" required placeholder="ยังไม่มี ใส่ 0" /></label>}
    </div>
    {!part && <p className="info-note">ถ้ามีของอยู่แล้ว ใส่จำนวนที่นับได้ ระบบจะตั้งยอดคงเหลือให้ · ถ้ายังไม่มี ใส่ 0 ระบบจะพาไปหน้าออกใบสั่งซื้อพร้อมใส่อะไหล่ตัวนี้ไว้ให้</p>}
    <PartPhotoField current={photo} />
    {similar.length > 0 && <div className="info-note similar-parts">
      <strong>มีอะไหล่ที่คล้ายกันอยู่แล้ว ถ้าเป็นตัวเดียวกันให้กดเข้าไปรับเข้าสต็อกแทนการเพิ่มใหม่</strong>
      <ul>{similar.map(p => <li key={p.code}><Link href={`/admin?view=stock&part=${encodeURIComponent(p.code)}`}>
        {p.code} · {[p.name, p.brand, p.model].filter(Boolean).join(" · ")}</Link> (คงเหลือ {p.on_hand})</li>)}</ul>
    </div>}
  </ActionForm>;
}

/** A request whose job was deleted: nothing to issue, only close it. */
export function ClosedJobRequest({ requestKey }: { requestKey: string }) {
  return <ActionForm action={requestDecisionAction} className="request-decision" submit="ปิดคำขอ" decision="reject">
    <p className="repair-error">ใบงานนี้ถูกลบแล้ว ไม่ต้องตัดสต็อก</p>
    <Hidden values={{key: requestKey, shownStock: 0}} />
  </ActionForm>;
}

export function RequestDecision({ requestKey, partCode, shownStock, quantity, serials, canIssue, canOrder }: {
  requestKey: string; partCode: string; shownStock: number; quantity: number; serials: string[]; canIssue: boolean; canOrder: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Not enough stock: purchasing orders the part instead of turning the request down.
  if (!canIssue) return <div className="request-decision">
    <p className="repair-error">สต็อกไม่พอสำหรับคำขอนี้</p>
    {canOrder && <Link className="button" href={`/admin?view=stock&tab=orders&po=new&order=${encodeURIComponent(partCode)}`}>สั่งซื้ออะไหล่</Link>}
  </div>;
  if (!open) return <button className="ghost-button" type="button" onClick={() => setOpen(true)}>ดำเนินการ</button>;
  return <ActionForm action={requestDecisionAction} className="repair-form request-decision"
    submit="ตัดสต็อก" decision="issue"
    danger={<button className="ghost-button" type="submit" name="decision" value="reject">ปฏิเสธคำขอ</button>}>
    <Hidden values={{key: requestKey, shownStock}} />
    <SerialPicker serials={serials} quantity={quantity} />
    <label>หมายเหตุ<input name="note" maxLength={1000} /></label>
  </ActionForm>;
}

export function OrderForm({ parts, preset }: { parts: Pick<Part, "code" | "name" | "brand" | "model" | "on_hand" | "min_stock">[]; preset?: string }) {
  const [code, setCode] = useState(preset && parts.some(p => p.code === preset) ? preset : "");
  const chosen = parts.find(p => p.code === code);
  return <ActionForm action={createOrderAction} submit="บันทึกใบสั่งซื้อ">
    <div className="part-search-field"><span>อะไหล่</span>
      <PartPicker parts={parts} value={code} name="code" onChange={p => setCode(p?.code ?? "")}
        newOption="+ สั่งอะไหล่ใหม่ที่ยังไม่มีในระบบ" placeholder="พิมพ์ค้นหา รหัส ชื่อ ยี่ห้อ หรือรุ่น (เว้นว่าง = อะไหล่ใหม่)" /></div>
    {chosen ? <p className="info-note">คงเหลือ {chosen.on_hand} · สต็อกขั้นต่ำ {chosen.min_stock}</p> : <>
      <p className="info-note">ยังไม่ได้เลือกอะไหล่จากระบบ จะบันทึกเป็นอะไหล่ใหม่ ระบบจะสร้างรายการให้ตอนรับของ</p>
      <div className="stock-grid">
        <label>ชื่อสินค้าใหม่<input name="name" maxLength={200} required list="dl-names" autoComplete="off" /></label>
        <label>ยี่ห้อ<input name="brand" maxLength={200} list="dl-brands" autoComplete="off" /></label>
        <label>รุ่น<input name="model" maxLength={200} list="dl-models" autoComplete="off" /></label>
      </div></>}
    <div className="stock-grid">
      <label>จำนวนที่สั่ง<input name="quantity" type="number" min="1" required
        defaultValue={chosen ? Math.max(1, chosen.min_stock - chosen.on_hand) : 1} key={code} /></label>
      <label>บริษัทผู้ขาย<input name="supplier" maxLength={200} list="dl-vendors" autoComplete="off" /></label>
      <label>เลขที่ PO MLS<input name="poNumber" maxLength={200} /></label>
      <label>สำหรับเลข Job (ถ้ามี)<input name="job" inputMode="numeric" /></label>
    </div>
    <label>หมายเหตุ<textarea name="note" rows={2} maxLength={1000} /></label>
  </ActionForm>;
}

export function PrintPurchaseOrder() {
  return <button className="button" type="button" onClick={() => window.print()}>พิมพ์ใบสั่งซื้อ / บันทึก PDF</button>;
}

export function OrderDecision({ id, quantity, poNumber, today, mode }: { id: number; quantity: number; poNumber: string; today: string; mode: "receive" | "cancel" | "both" }) {
  const [open, setOpen] = useState(false);
  const canReceive = mode !== "cancel";
  const labels = { receive: "รับของ", cancel: "ยกเลิก", both: "รับของ / ยกเลิก" };
  if (!open) return <button className="ghost-button" type="button" onClick={() => setOpen(true)}>{labels[mode]}</button>;
  return <ActionForm action={orderDecisionAction} className="repair-form request-decision"
    submit={canReceive ? `รับเข้าสต็อก ${quantity} ชิ้น` : "ยกเลิกใบสั่งซื้อ"} decision={canReceive ? "receive" : "cancel"}
    danger={mode === "both" ? <button className="ghost-button" type="submit" name="decision" value="cancel">ยกเลิกใบสั่งซื้อ</button>
      : mode === "receive" && <button className="ghost-button" type="button" onClick={() => setOpen(false)}>ปิด</button>}>
    <Hidden values={{id}} />
    {canReceive ? <>
      <div className="stock-grid">
        <label>วันที่รับ<input name="movedOn" type="date" defaultValue={today} /></label>
        <label>ชื่อผู้รับ<input name="handledBy" maxLength={200} list="dl-people" autoComplete="off" /></label>
        <label>เลขที่ PO MLS<input name="poNumber" maxLength={200} defaultValue={poNumber} /></label>
      </div>
      <label>S/N (ถ้ามี · หนึ่งหมายเลขต่อบรรทัด)<textarea name="serials" rows={3} /></label>
    </> : null}
  </ActionForm>;
}

type Row = Part & { ordered: number };
export function StockTable({ parts, photos = [] }: { parts: Row[]; photos?: string[] }) {
  const pictured = useMemo(() => new Set(photos), [photos]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "low" | "out" | "in">("all");
  const rows = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return parts.filter(p => {
      const low = p.min_stock > 0 && p.on_hand <= p.min_stock;
      if (filter === "low" && !low) return false;
      if (filter === "out" && p.on_hand > 0) return false;
      if (filter === "in" && p.on_hand < 1) return false;
      const text = `${p.code} ${p.name} ${p.brand} ${p.model} ${p.shelf}`.toLowerCase();
      return words.every(w => text.includes(w));
    });
  }, [parts, query, filter]);
  return <section className="surface">
    <div className="stock-toolbar">
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="ค้นหารหัส ชื่อ ยี่ห้อ รุ่น หรือชั้นวาง" aria-label="ค้นหาอะไหล่" />
      <div className="stock-filters" role="group" aria-label="กรองรายการ">
        {([["all","ทั้งหมด"],["in","มีของ"],["low","ต่ำกว่าขั้นต่ำ"],["out","หมดสต็อก"]] as const).map(([id, label]) =>
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
      </div>
    </div>
    <p className="surface-lead">แสดง {rows.length} จาก {parts.length} รายการ</p>
    <div className="queue-table stock-table"><table>
      <thead><tr><th className="stock-photo-cell">รูป</th><th>รหัส</th><th>อะไหล่</th><th>ชั้นวาง</th><th className="num">คงเหลือ</th><th className="num">ขั้นต่ำ</th><th className="num">กำลังสั่ง</th></tr></thead>
      <tbody>{rows.map(p => {
        const tone = p.on_hand < 1 ? "out" : p.min_stock > 0 && p.on_hand <= p.min_stock ? "low" : "ok";
        return <tr key={p.code}>
          <td className="stock-photo-cell"><Link href={`/admin?view=stock&part=${encodeURIComponent(p.code)}`} aria-label={`ดูอะไหล่ ${p.code}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {pictured.has(p.code) ? <img src={`/admin/photos?part=${encodeURIComponent(p.code)}`} alt="" loading="lazy" /> : <span>ไม่มีรูป</span>}</Link></td>
          <td className="nowrap"><Link href={`/admin?view=stock&part=${encodeURIComponent(p.code)}`}>{p.code}</Link></td>
          <td><Link href={`/admin?view=stock&part=${encodeURIComponent(p.code)}`}><strong>{p.name}</strong>
            <small>{[p.brand, p.model].filter(Boolean).join(" · ") || "—"}</small></Link></td>
          <td data-label="ชั้นวาง">{p.shelf || "—"}</td>
          <td className="num" data-label="คงเหลือ"><span className={`stock-pill ${tone}`}>{p.on_hand} {p.unit}</span></td>
          <td className="num" data-label="ขั้นต่ำ">{p.min_stock || "—"}</td>
          <td className="num" data-label="กำลังสั่ง">{p.ordered || "—"}</td>
        </tr>;
      })}</tbody>
    </table>{!rows.length && <p className="queue-empty">ไม่พบอะไหล่ตามเงื่อนไข</p>}</div>
  </section>;
}
