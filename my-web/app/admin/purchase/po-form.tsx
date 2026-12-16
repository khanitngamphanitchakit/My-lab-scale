"use client";

import { ActionLabel } from "../action-label";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { newRequestKey } from "../request-key";
import { withoutCommas } from "../repairs/quotation";
import { PartPicker } from "../stock/pickers";
import { savePurchaseOrder } from "./actions";
import { defaultCreditDays, defaultDeliveryDays, maxPoLines, poProblem, type PoInput, type PoLineInput } from "./model";
import { PoPaper } from "./po-paper";
import type { ShortPart } from "./sql";

export type StockChoice = { code: string; name: string; brand: string; model: string; unit: string; on_hand: number; unit_cost_satang: number | null };
type Contact = { attn: string; phone: string; fax: string };

const describe = (part: Pick<StockChoice, "name" | "brand" | "model">) => [part.name, part.brand, part.model].filter(Boolean).join(" · ");
const cost = (satang: number | null) => satang == null ? "" : (satang / 100).toFixed(2);

export function PoForm({ short, stock, contacts, preset, orderedBy, today, nextNumber }: {
  short: ShortPart[]; stock: StockChoice[]; contacts: Record<string, Contact>; preset?: string;
  orderedBy: string; today: string; nextNumber: string;
}) {
  const router = useRouter();
  const byCode = new Map(stock.map(part => [part.code, part]));
  const lineFor = (code: string): PoLineInput => {
    const need = short.find(part => part.code === code)?.need ?? 1;
    return {code, quantity: String(need), price: cost(byCode.get(code)?.unit_cost_satang ?? null), discount: ""};
  };
  const [head, setHead] = useState({supplier: "", attn: "", phone: "", fax: "", reference: "",
    deliveryDays: String(defaultDeliveryDays), creditDays: String(defaultCreditDays), discount: "", note: ""});
  const [lines, setLines] = useState<PoLineInput[]>(() => preset && byCode.has(preset) ? [lineFor(preset)] : []);
  const [adding, setAdding] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Sending the same order again after a lost answer reuses its key, so it is saved once. Any edit makes it a new order.
  const sent = useRef({order: "", key: ""});

  const set = (field: keyof typeof head, value: string) => { setHead(h => ({...h, [field]: value})); setError(""); };
  function chooseSupplier(value: string) {
    const known = contacts[value.trim()];
    setHead(h => ({...h, supplier: value, ...(known ? {attn: h.attn || known.attn, phone: h.phone || known.phone, fax: h.fax || known.fax} : {})}));
    setError("");
  }
  const has = (code: string) => lines.some(line => line.code === code);
  const toggle = (code: string) => setLines(all => has(code) ? all.filter(line => line.code !== code) : [...all, lineFor(code)]);
  const update = (index: number, patch: Partial<PoLineInput>) => { setLines(all => all.map((line, i) => i === index ? {...line, ...patch} : line)); setError(""); };

  const input: PoInput = {...head, lines};
  const paper = {
    number: nextNumber, issuedOn: today, supplier: head.supplier, attn: head.attn, phone: head.phone, fax: head.fax,
    reference: head.reference, deliveryDays: Number(head.deliveryDays) || 0, creditDays: Number(head.creditDays) || 0,
    orderedBy, note: head.note, discount: head.discount,
    lines: lines.map(line => {
      const part = byCode.get(line.code);
      return {description: part ? describe(part) : line.code, code: line.code, unit: part?.unit ?? "", quantity: line.quantity,
        price: line.price, discount: line.discount};
    }),
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const problem = poProblem(input);
    if (problem) { setError(problem); return; }
    setBusy(true);
    const order = JSON.stringify(input);
    if (sent.current.order !== order) sent.current = {order, key: newRequestKey()};
    try {
      const result = await savePurchaseOrder(input, sent.current.key);
      if ("error" in result) { setError(result.error); return; }
      router.push(`/admin?view=stock&tab=orders&po=${result.id}`);
    } catch { setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง"); }
    finally { setBusy(false); }
  }

  return <div className="po-layout">
    <form className="po-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <legend>ผู้ขาย</legend>
        <label>ผู้ขาย (Supplier)<input value={head.supplier} maxLength={300} required list="dl-vendors" autoComplete="off"
          onChange={event => chooseSupplier(event.target.value)} placeholder="เช่น บริษัท โมเลกุล จำกัด" /></label>
        <div className="po-grid">
          <label>ถึง (Attn)<input value={head.attn} maxLength={300} onChange={event => set("attn", event.target.value)} /></label>
          <label>โทร.<input value={head.phone} maxLength={300} onChange={event => set("phone", event.target.value)} /></label>
          <label>แฟกซ์<input value={head.fax} maxLength={300} onChange={event => set("fax", event.target.value)} /></label>
          <label>อ้างถึง (Ref.)<input value={head.reference} maxLength={300} onChange={event => set("reference", event.target.value)} /></label>
        </div>
        <div className="po-grid">
          <label>กำหนดส่ง (วัน)<input type="number" min="0" max="365" step="1" required value={head.deliveryDays}
            onChange={event => set("deliveryDays", event.target.value)} /></label>
          <label>เงื่อนไขการชำระ (วัน)<input type="number" min="0" max="365" step="1" required value={head.creditDays}
            onChange={event => set("creditDays", event.target.value)} /></label>
        </div>
      </fieldset>

      <fieldset disabled={busy}>
        <legend>อะไหล่ที่ขาดสต็อก</legend>
        {short.length ? <ul className="po-short">{short.map(part => <li key={part.code}><label>
          <input type="checkbox" checked={has(part.code)} onChange={() => toggle(part.code)} />
          <span>{part.code} · {describe(part)}
            <small>คงเหลือ {part.on_hand} {part.unit} · {part.reason === "request" ? "ช่างขอเบิกเกินยอดคงเหลือ" : `ขั้นต่ำ ${part.min_stock}`} · ควรสั่ง {part.need}</small></span>
        </label></li>)}</ul> : <p className="surface-lead">ไม่มีอะไหล่ที่ขาดสต็อก เพิ่มอะไหล่ที่ต้องการสั่งด้านล่างได้</p>}
      </fieldset>

      <fieldset disabled={busy}>
        <legend>รายการในใบสั่งซื้อ ({lines.length})</legend>
        {lines.map((line, i) => {
          const part = byCode.get(line.code);
          return <div className="po-line" key={line.code}>
            <strong>{i + 1}. {line.code} · {part ? describe(part) : ""}</strong>
            <button type="button" className="text-link" onClick={() => setLines(all => all.filter((_, j) => j !== i))}>ลบ</button>
            <div className="po-line-fields">
              <label>จำนวน ({part?.unit || "ชิ้น"})<input type="number" min="1" step="1" required value={line.quantity}
                onChange={event => update(i, {quantity: event.target.value})} /></label>
              <label>ราคาต่อหน่วย<input inputMode="decimal" required value={line.price} placeholder="0.00"
                onChange={event => update(i, {price: withoutCommas(event.target.value)})} /></label>
              <label>ส่วนลด (บาท)<input inputMode="decimal" value={line.discount} placeholder="0.00"
                onChange={event => update(i, {discount: withoutCommas(event.target.value)})} /></label>
            </div>
          </div>;
        })}
        {lines.length < maxPoLines && <div className="part-search-field"><span>+ เพิ่มอะไหล่อื่นจากสต็อก</span>
          <PartPicker key={adding} parts={stock.filter(part => !has(part.code))} value=""
            addHref={search => `/admin?view=stock&tab=new&add=${encodeURIComponent(search)}`}
            onChange={part => { if (part) { setLines(all => [...all, lineFor(part.code)]); setAdding(n => n + 1); } }} /></div>}
        <div className="po-grid">
          <label>ส่วนลดท้ายใบ (บาท)<input inputMode="decimal" value={head.discount} placeholder="0.00"
            onChange={event => set("discount", withoutCommas(event.target.value))} /></label>
        </div>
        <label>หมายเหตุ<textarea rows={3} maxLength={1000} value={head.note} onChange={event => set("note", event.target.value)} /></label>
      </fieldset>

      {error && <p className="repair-error" role="alert">{error}</p>}
      <div className="po-actions">
        <button className="button" type="submit" disabled={busy}><ActionLabel busy={busy}>บันทึกใบสั่งซื้อ</ActionLabel></button>
      </div>
    </form>
    <div className="po-preview"><PoPaper po={paper} /></div>
  </div>;
}
