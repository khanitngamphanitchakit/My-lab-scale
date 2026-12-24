"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ActionLabel } from "../action-label";
import { showToast } from "../toast";
import { saveInvoice } from "./actions";
import { withoutCommas } from "../repairs/quotation";
import { invoiceProblem, maxInvoiceLines, type InvoiceInput, type InvoiceLine } from "./model";
import { InvoicePaper } from "./invoice-paper";
import { markIssued } from "./invoice-buttons";

const onePage = "รายการยาวเกิน 1 หน้ากระดาษ กรุณาลดรายการ ย่อชื่อรายการ หรือแยกเป็นใบกำกับภาษีอีกใบ";

const blankLine = (): InvoiceLine => ({description: "", quantity: "1", unit: "งาน", price: "", discount: "", vat: true});

/** Finance fills in the black parts of the tax invoice; the green form around them is fixed. */
export function InvoiceForm({ job, latest, today, preset, deposit }: {
  job: number; latest: number; today: string; preset: InvoiceInput; deposit: number | null;
}) {
  const router = useRouter();
  const [head, setHead] = useState<Omit<InvoiceInput, "lines">>(() => ({...preset, lines: undefined}));
  const [lines, setLines] = useState<InvoiceLine[]>(() => preset.lines.length ? preset.lines : [blankLine()]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = useRef("");
  const preview = useRef<HTMLDivElement>(null);
  const [tooLong, setTooLong] = useState(false);

  // The preview is the printed sheet at a smaller scale, so if it no longer fits one A4 page, neither will the print.
  useEffect(() => {
    const paper = preview.current?.querySelector<HTMLElement>(".iv-paper");
    const spacer = paper?.querySelector<HTMLElement>(".iv-spacer");
    if (!paper || !spacer) return;
    const check = () => {
      const box = paper.getBoundingClientRect();
      const em = parseFloat(getComputedStyle(paper).fontSize);
      setTooLong(box.height > box.width * 297 / 210 + 1 || spacer.getBoundingClientRect().height < em / 2);
    };
    check();
    const watch = new ResizeObserver(check);
    watch.observe(paper);
    // The spare row shrinks and grows as lines are added or removed, even while the sheet itself keeps its A4 size.
    if (spacer.firstElementChild) watch.observe(spacer.firstElementChild);
    return () => watch.disconnect();
  }, []);

  const set = (field: keyof typeof head, value: string) => { setHead(h => ({...h, [field]: value})); setError(""); };
  const update = (index: number, patch: Partial<InvoiceLine>) => { setLines(all => all.map((line, i) => i === index ? {...line, ...patch} : line)); setError(""); };
  const input: InvoiceInput = {...head, lines};

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (tooLong) { setError(onePage); return; }
    const problem = invoiceProblem(input, today);
    if (problem) { setError(problem); return; }
    if (!confirm(`ออกใบกำกับภาษีเลขที่ ${input.number.trim()}?\nออกแล้วแก้ไขเลขที่และรายการไม่ได้`)) return;
    key.current ||= Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, "0")).join("");
    setBusy(true);
    try {
      const result = await saveInvoice(job, latest, key.current, input);
      if ("error" in result) { setError(result.error); return; }
      showToast(`ออกใบกำกับภาษี ${input.number.trim()} แล้ว`);
      markIssued(input.number.trim());
      router.refresh();
    } catch { setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง"); }
    finally { setBusy(false); }
  }

  const field = (label: string, name: keyof typeof head, props: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <label>{label}<input value={head[name]} onChange={event => set(name, event.target.value)} autoComplete="off" {...props} /></label>;

  return <div className="iv-billing"><div className="po-layout iv-layout">
    <form className="po-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <legend>เอกสาร</legend>
        <div className="po-grid">
          {field("เลขที่", "number", {required: true, maxLength: 20, pattern: "IV\\d{2}-\\d{6}", title: "รูปแบบ IV69-120001"})}
          {field("เงื่อนไขการชำระ (วัน)", "creditDays", {required: true, type: "number", min: 0, max: 365, step: 1})}
        </div>
        <p className="surface-lead">ระบบเสนอเลขถัดไปของเดือนให้ ถ้าเลขซ้ำกับใบที่ออกจากโปรแกรมเดิม แก้เป็นเลขถัดไปได้ ออกแล้วระบบจะนับต่อจากเลขนี้</p>
        <div className="po-grid">
          {field("อ้างถึง (Ref.)", "reference", {maxLength: 200})}
          {field("พนักงานขาย", "salesman", {maxLength: 200})}
        </div>
      </fieldset>

      <fieldset disabled={busy}>
        <legend>ลูกค้า</legend>
        {field("ชื่อลูกค้า", "customer", {required: true, maxLength: 300})}
        <label>ที่อยู่<textarea rows={2} required maxLength={500} value={head.address} onChange={event => set("address", event.target.value)} /></label>
        <div className="po-grid">
          {field("เลขประจำตัวผู้เสียภาษี (13 หลัก)", "taxId", {inputMode: "numeric", maxLength: 17, placeholder: "เว้นว่างถ้าเป็นบุคคลทั่วไป"})}
          {field("สาขา", "branch", {maxLength: 100, placeholder: "สำนักงานใหญ่ หรือ สาขาที่ 00001"})}
          {field("รหัสลูกค้า (ถ้ามี)", "customerCode", {maxLength: 50})}
        </div>
      </fieldset>

      <fieldset disabled={busy}>
        <legend>รายการ ({lines.length})</legend>
        {lines.map((line, i) => <div className="po-line" key={i}>
          <label className="iv-line-desc">{i + 1}. รายการ<input value={line.description} required maxLength={500}
            onChange={event => update(i, {description: event.target.value})} /></label>
          {lines.length > 1 && <button type="button" className="text-link" onClick={() => setLines(all => all.filter((_, j) => j !== i))}>ลบ</button>}
          <div className="po-line-fields iv-line-fields">
            <label>จำนวน<input inputMode="decimal" required value={line.quantity} onChange={event => update(i, {quantity: withoutCommas(event.target.value)})} /></label>
            <label>หน่วย<input required maxLength={30} value={line.unit} onChange={event => update(i, {unit: event.target.value})} /></label>
            <label>ราคาต่อหน่วย<input inputMode="decimal" required value={line.price} placeholder="0.00" onChange={event => update(i, {price: withoutCommas(event.target.value)})} /></label>
            <label>ส่วนลด (บาท)<input inputMode="decimal" value={line.discount} placeholder="0.00" onChange={event => update(i, {discount: withoutCommas(event.target.value)})} /></label>
          </div>
          <label className="iv-line-vat"><input type="checkbox" checked={line.vat !== false} onChange={event => update(i, {vat: event.target.checked})} />คิด VAT 7%</label>
        </div>)}
        {tooLong && <p className="repair-error" role="alert">{onePage}</p>}
        {lines.length < maxInvoiceLines && !tooLong && <button type="button" className="ghost-button" onClick={() => setLines(all => [...all, blankLine()])}>เพิ่มรายการ</button>}
        <div className="po-grid">
          {field("ส่วนลดท้ายใบ (บาท)", "discount", {inputMode: "decimal", placeholder: "0.00", onChange: event => set("discount", withoutCommas(event.target.value))})}
        </div>
        <label>หมายเหตุ<textarea rows={2} maxLength={1000} value={head.remark} onChange={event => set("remark", event.target.value)} /></label>
        {deposit ? <p className="info-note">ลูกค้าจ่ายมัดจำแล้ว ระบบจะพิมพ์ยอดที่หักมัดจำและยอดคงเหลือไว้ในช่องหมายเหตุให้เอง</p> : null}
      </fieldset>

      {error && <p className="repair-error" role="alert">{error}</p>}
      <div className="po-actions">
        <button className="button" type="submit" disabled={busy || tooLong}><ActionLabel busy={busy}>ออกใบกำกับภาษี</ActionLabel></button>
      </div>
    </form>
    <div className="po-preview" ref={preview}><InvoicePaper invoice={{...input, issuedOn: today, deposit}} /></div>
  </div></div>;
}
