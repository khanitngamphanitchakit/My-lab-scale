"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import Image from "next/image";
import { recordQuotation } from "./actions";
import { canEditQuotation, canPreviewQuotation, hasAccess, type Operator } from "./permissions";
import { additionalFields, bahtWords, calculateQuote, contactFields, depositMethods, depositProblem, documentFields, emptyLine, isFlatFee, lineFields, lineHasVat, money, parseQuotation, quotationColumns, quotationCompany, quotationCondition, quotationProblem, quoteDeposit, quoteLabel, showsQuoteField, type Quotation, type QuoteLine, type QuoteRevision, type QuoteTextField, type QuoteVersion } from "./quotation";
import type { Finding } from "./findings";
import { PrintButtons } from "../purchase/po-controls";
import "./quotation.css";

type Draft = {
  quote: Quotation; dirty: boolean; version: number;
  change: (quote: Quotation) => void; saved: (snapshot: Quotation, version: number) => void;
};
const QuoteContext = createContext<Draft | null>(null);
export const useQuoteDraft = () => useContext(QuoteContext);

export function QuotationProvider({initial, defaultAuthor, children}: {initial: QuoteVersion; defaultAuthor: string; children: ReactNode}) {
  const [edits, change] = useState<Quotation | null>(null);
  const [baseline, setBaseline] = useState(initial);
  const saved = (snapshot: Quotation, version: number) => {
    setBaseline({version, quote:snapshot});
    change(current => current === snapshot ? null : current);
  };
  if (initial.version > baseline.version && !edits) {
    setBaseline(initial);
  }
  const source = edits ?? baseline.quote;
  const quote = defaultAuthor && !source.author?.trim() ? {...source, author:defaultAuthor} : source;
  return <QuoteContext.Provider value={{quote, change, dirty:quote !== baseline.quote, version:baseline.version, saved}}>
    {children}
  </QuoteContext.Provider>;
}

type Fields = Partial<Record<QuoteTextField,string>>;
export function IntakeContactFields() {
  return <details className="job-reference"><summary>ข้อมูลติดต่อลูกค้าสำหรับใบเสนอราคา</summary>
    {Object.entries(contactFields).filter(([key]) => key !== "company").map(([key,label]) =>
      <label key={key}>{label}<input name={key} maxLength={3000} /></label>)}
  </details>;
}

function QuoteTable({quote}: {quote: Quotation}) {
  const totals = calculateQuote(quote);
  const summary = [
    ["รวม", totals?.subtotal], ["ส่วนลด", totals?.discount], ["มูลค่าสินค้า", totals?.base],
    ["ภาษีมูลค่าเพิ่ม 7%", totals?.vat], ["สุทธิ", totals?.total],
  ] as const;
  const deposit = totals && !depositProblem(quote, totals.total) ? quoteDeposit(quote) : null;
  return <table className="quote-items" aria-label="รายการและยอดรวมใบเสนอราคา">
    <colgroup>{[5,36,7,7,12,8,11,14].map((width,i) => <col key={i} style={{width:width+"%"}} />)}</colgroup>
    <thead><tr>{quotationColumns.map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
    <tbody className="quote-item-rows">{quote.lines.map((line,i) => <tr key={i}>
      <td>{i+1}</td><td>{line.description}<small>{lineHasVat(line,quote) ? "คิด VAT 7%" : "ไม่คิด VAT"}</small></td>
      <td>{isFlatFee(line) ? "" : line.quantity}</td><td>{isFlatFee(line) ? "" : line.unit}</td>
      <td>{line.price && !isFlatFee(line) ? money(Math.round(Number(line.price)*100)) : ""}</td>
      <td>{Number(line.percent) > 0 ? line.percent : ""}</td><td>{Number(line.discount) > 0 ? money(Math.round(Number(line.discount)*100)) : ""}</td>
      <td>{totals ? money(totals.amounts[i]) : "—"}</td>
    </tr>)}
    <tr className="quote-terms" style={{height:Math.max(0, 10 - quote.lines.length) + "em"}}><td/><td>
      {quote.promotion && <div><u>PROMOTION</u><br/>{quote.promotion}</div>}
      {quote.warranty && <div><u>การรับประกัน</u><br/>{quote.warranty}</div>}
    </td><td/><td/><td/><td/><td/><td/></tr>
    </tbody>
    <tbody className="quote-sums">{summary.map(([label,value],i) => <tr key={label} className={i === summary.length-1 ? "quote-total" : undefined}>
      {i === 0 && <td colSpan={5} rowSpan={summary.length-1} className="quote-delivery">
        {showsQuoteField(quote, "delivery") && <div><b>กำหนดส่งสินค้า:</b> {quote.delivery}</div>}
        {showsQuoteField(quote, "notes") && <div><b>หมายเหตุ:</b> {quote.notes}</div>}
      </td>}
      {i === summary.length-1 && <td colSpan={5} className="quote-words">{totals ? bahtWords(totals.total) : "—"}</td>}
      <th scope="row" colSpan={2}>{label}</th><td>{value === undefined ? "—" : money(value)}</td>
    </tr>)}
    {deposit && <tr className="quote-deposit"><td colSpan={5} /><th scope="row" colSpan={2}>มัดจำ ({deposit.method})</th><td>{money(deposit.amount_satang)}</td></tr>}
    </tbody>
  </table>;
}

function QuotePaper({quote}: {quote: Quotation}) {
  const isoDate = new Date(quote.date + "T00:00:00Z");
  const date = Number.isFinite(isoDate.getTime()) ? new Intl.DateTimeFormat("th-TH",{timeZone:"UTC"}).format(isoDate) : "";
  const facts = (fields: Fields) => <dl>{Object.entries(fields).map(([key,label]) =>
    <div key={key}><dt>{label}:</dt><dd>{key === "date" ? date : key === "number" ? quoteLabel(quote) : quote[key as keyof Fields]}</dd></div>)}</dl>;
  return <article className="quotation-paper" aria-label="เอกสารใบเสนอราคา">
    <header className="quote-letterhead"><Image src="/logo.png" alt="My Lab Scale" width={115} height={45} unoptimized loading="eager" />
      <div><strong>{quotationCompany.name}</strong>
        {quotationCompany.details.map(text => <p key={text}>{text}</p>)}
      </div></header>
    <h1>ใบเสนอราคา</h1>
    <div className="quote-facts">{facts(contactFields)}{facts(documentFields)}</div>
    <p className="quote-intro">บริษัท มาย แล็บ สเกล จำกัด มีความยินดีเสนอราคาดังรายการต่อไปนี้</p>
    <QuoteTable quote={quote}/>
    <p className="quote-condition">{quotationCondition}</p>
    <footer className="quote-signatures">
      <div>
        <b>ลูกค้า</b>
        <div className="quote-signature-line" />
        <strong>ผู้อนุมัติสั่งซื้อ</strong>
        <div>วันที่: <span className="quote-signature-date" /></div>
      </div>
      <div>
        <b>MLS</b>
        <div className="quote-signature-line">
          <Image src="/admin/signature" alt="ลายเซ็นกรรมการบริษัท MLS" width={192} height={79} unoptimized loading="eager" />
        </div>
        <strong>กรรมการบริษัท</strong>
        <div>T: 0878718915</div>
      </div>
    </footer>
  </article>;
}

/** `locked`: the customer approved this quotation. `revisions`: its earlier versions, newest first. */
export function QuotationPanel({job, actor, findings = [], decision, readOnly, locked = false, revisions = []}: {job:number; actor:Operator; findings?: Finding[]; decision?: ReactNode; readOnly?: boolean; locked?: boolean; revisions?: QuoteRevision[]}) {
  const {quote: sent} = useQuoteDraft()!;
  // Parts requests only need the quotation the customer received, not the editor.
  if (readOnly && !canPreviewQuotation(actor)) return null;
  if (readOnly) return <section id="quotation" className="surface quote-panel">
    <div className="surface-head"><div><h2>ใบเสนอราคาที่ส่งให้ลูกค้า</h2><p>ใช้ตรวจรายการอะไหล่ก่อนขอเบิก</p></div>
      {hasAccess(actor,"printQuote") && <div className="page-actions"><PrintButtons number={quoteLabel(sent) || "ใบเสนอราคา"} document="quotation" /></div>}</div>
    <div className="quote-preview"><div className="quote-table-preview"><QuotePaper quote={sent}/></div></div>
  </section>;
  return <EditableQuotation job={job} actor={actor} findings={findings} decision={decision} locked={locked} revisions={revisions} />;
}

const savedTime = new Intl.DateTimeFormat("th-TH", {timeZone:"Asia/Bangkok", dateStyle:"medium", timeStyle:"short"});
const revisionName = (revision: number | undefined) => revision ? `แก้ไขครั้งที่ ${revision}` : "ฉบับแรก";
const revisionState = (item: QuoteRevision) => item.state === "approved" ? "ลูกค้าอนุมัติ" : "ลูกค้าไม่รับ";

function EditableQuotation({job, actor, findings, decision, locked, revisions}: {job:number; actor:Operator; findings: Finding[]; decision?: ReactNode; locked: boolean; revisions: QuoteRevision[]}) {
  // An earlier version takes the paper's place while it is open, so printing always gives the one on screen.
  const [viewing, setViewing] = useState<number | null>(null);
  const showPreview = canPreviewQuotation(actor);
  const exportable = hasAccess(actor,"exportQuote");
  const {quote, change, dirty, saved, version} = useQuoteDraft()!;
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  // The version a revision started from is also the current one again after the customer turned the revision down.
  const past = revisions.filter(item => item.revision !== (quote.revision ?? 0));
  const old = past.find(item => item.revision === viewing);
  const shown = old?.quote ?? quote;
  const pending = revisions.find(item => item.resume);
  const mayEdit = canEditQuotation(actor);
  const editable = mayEdit && !locked && !old;
  const showDelivery = showsQuoteField(quote, "delivery");
  const showNotes = showsQuoteField(quote, "notes");
  const totals = calculateQuote(quote);
  const badDeposit = totals && depositProblem(quote, totals.total);
  function fields(group: Fields) {
    return <div className="quote-fields quote-info">{Object.entries(group).map(([name,label]) => {
      const key = name as keyof Fields;
      return <label key={key}>{label}<input type={key === "date" ? "date" : "text"} value={quote[key]} maxLength={3000} readOnly={key === "author" || (key === "number" && Boolean(quote.revision))}
        onChange={event => change({...quote,[key]:event.target.value})} /></label>;
    })}</div>;
  }
  // The technician's list of parts to replace becomes quotation lines the quoter then prices.
  const findingText = (item: Finding) => item.part_code ? `${item.description} (${item.part_code})` : item.description;
  const addFindings = () => change({...quote, lines:[...quote.lines,
    ...findings.filter(item => !quote.lines.some(line => line.description === findingText(item)))
      .map(item => ({...emptyLine(), description:findingText(item), quantity:String(item.quantity), unit:"ชิ้น"}))]});
  const updateLine = <K extends keyof QuoteLine,>(index:number, key:K, value:QuoteLine[K]) =>
    change({...quote,lines:quote.lines.map((line,i) => i === index ? {...line,[key]:value} : line)});
  async function downloadOld() {
    setBusy(true);
    try {
      const {downloadQuotation} = await import("./quotation-excel");
      await downloadQuotation(shown);
      setMessage("เริ่มดาวน์โหลดไฟล์ Excel แล้ว");
    } catch { setMessage("ดาวน์โหลด Excel ไม่สำเร็จ กรุณาลองอีกครั้ง"); }
    finally { setBusy(false); }
  }
  async function save() {
    const raw = JSON.stringify({quote,version});
    const snapshot = parseQuotation(raw);
    if (!snapshot) {setMessage(quotationProblem(raw));return;}
    setBusy(true);
    try {
      if (editable && (dirty || version === 0)) {
        const error = await recordQuotation(job,raw);
        if (error) { setMessage(error); return; }
        saved(quote,version+1);
      }
      if (!exportable) { setMessage("บันทึกใบเสนอราคาแล้ว"); return; }
      setMessage("กำลังสร้างไฟล์ Excel…");
      try {
        const {downloadQuotation} = await import("./quotation-excel");
        await downloadQuotation(snapshot.quote);
        setMessage("เริ่มดาวน์โหลดไฟล์ Excel แล้ว");
      } catch {
        setMessage("บันทึกใบเสนอราคาแล้ว แต่ดาวน์โหลด Excel ไม่สำเร็จ กรุณากดดาวน์โหลดอีกครั้ง");
      }
    } catch { setMessage("บันทึกไม่ได้ กรุณาลองอีกครั้ง"); }
    finally { setBusy(false); }
  }
  return <section id="quotation" className="surface quote-panel">
    <div className="surface-head"><h2>ใบเสนอราคา</h2>
      {showPreview && hasAccess(actor,"printQuote") && <div className="page-actions"><PrintButtons number={quoteLabel(shown) || "ใบเสนอราคา"} document="quotation" /></div>}</div>
    {pending && <p className="info-note quote-revision">ใบนี้คือ<strong>{revisionName(quote.revision)}</strong> รอลูกค้ายืนยันใหม่ · {pending.reason.split("\n").slice(1).join(" ") || pending.reason}</p>}
    {mayEdit && locked && !old && <p className="info-note quote-revision">ลูกค้าอนุมัติใบนี้แล้ว จึงแก้ไขโดยตรงไม่ได้ ถ้าต้องเพิ่มอะไหล่หรือค่าใช้จ่าย ให้กด “พบอะไหล่/ค่าใช้จ่ายเพิ่ม” ในใบงาน</p>}
    {showPreview && past.length > 0 && <div className="quote-revisions" role="group" aria-label="ฉบับของใบเสนอราคา">
      <button type="button" className="ghost-button" aria-pressed={!old} disabled={busy} onClick={() => { setViewing(null); setMessage(""); }}>{revisionName(quote.revision)} (ปัจจุบัน)</button>
      {past.map(item => <button key={item.revision} type="button" className="ghost-button" aria-pressed={old === item} disabled={busy}
        onClick={() => { setViewing(item.revision); setMessage(""); }}>{revisionName(item.revision)} · {revisionState(item)}</button>)}
    </div>}
    {old && <p className="info-note quote-revision">กำลังดู{revisionName(old.revision)} ({revisionState(old)}) ดูและพิมพ์ได้อย่างเดียว · เก็บเมื่อ {savedTime.format(new Date(old.savedAt))} โดย {old.savedBy}</p>}
    {findings.length > 0 && <div className="quote-intake">
      <div><strong>อะไหล่ / สิ่งที่ต้องเปลี่ยน (จากช่างเทคนิค)</strong>
        <ul>{findings.map((item,i) => <li key={i}>{findingText(item)} × {item.quantity}</li>)}</ul></div>
      {editable && <button type="button" className="ghost-button" onClick={addFindings}>+ เพิ่มเป็นรายการในใบเสนอราคา</button>}
    </div>}
    <div className={editable ? "quote-layout quote-layout-editable" : "quote-layout"}>
    {editable ? <fieldset className="quote-editor" disabled={busy}>
      <h3>ข้อมูลลูกค้าและเอกสาร</h3>
      {fields(contactFields)}
      {fields(documentFields)}
      <h3>รายการซ่อม</h3>
      <p>สำหรับค่าแรงหรือค่าบริการ ให้ใส่จำนวน 0 แล้วกรอกราคาทั้งรายการ ช่องจำนวนบนใบเสนอราคาจะว่าง</p>
      {quote.lines.map((line,index) => <fieldset key={index} className="quote-line"><legend>รายการที่ {index+1}</legend>
        <label>รายละเอียดงานซ่อม<textarea rows={2} value={line.description} maxLength={3000} onChange={e=>updateLine(index,"description",e.target.value)} /></label>
        <div className="quote-fields">{(Object.keys(lineFields) as (keyof typeof lineFields)[]).filter(key=>key !== "description").map(key =>
          <label key={key}>{key === "price" && isFlatFee(line) ? "ราคาทั้งรายการ" : lineFields[key]}<input type={key==="unit"?"text":"number"} disabled={key==="unit" && isFlatFee(line)} min="0" max={key==="percent"?100:undefined} step="0.01"
            value={line[key]} onChange={e=>updateLine(index,key,e.target.value)} /></label>)}</div>
        <label className="quote-checkbox"><input type="checkbox" checked={lineHasVat(line,quote)}
          onChange={e=>updateLine(index,"vatEnabled",e.target.checked)} />คิด VAT 7%</label>
        <div className="page-actions"><span>ราคาหลังส่วนลด {totals ? money(totals.amounts[index]) : "—"} บาท</span>
          <button type="button" className="repair-link" onClick={()=>change({...quote,lines:quote.lines.filter((_,i)=>i!==index)})}>ลบรายการที่ {index+1}</button></div>
      </fieldset>)}
      <button type="button" className="ghost-button" onClick={()=>change({...quote,lines:[...quote.lines,emptyLine()]})}>+ เพิ่มรายการซ่อม</button>
      <label>ส่วนลดท้ายเอกสาร (บาท)<input type="number" min="0" step="0.01" value={quote.discount} onChange={e=>change({...quote,discount:e.target.value})} /></label>
      <div className="quote-fields">
        <label>มัดจำ (บาท)<input name="quotationDeposit" type="number" min="0" step="0.01" placeholder="เว้นว่างถ้าไม่มี" value={quote.deposit ?? ""}
          onChange={e=>change({...quote,deposit:e.target.value,depositMethod:quote.depositMethod ?? depositMethods[0]})} /></label>
        <label>วิธีชำระมัดจำ<select name="quotationDepositMethod" value={quote.depositMethod ?? depositMethods[0]}
          onChange={e=>change({...quote,depositMethod:e.target.value})}>{depositMethods.map(method => <option key={method}>{method}</option>)}</select></label>
      </div>
      <p>เงินสด คือรับเงินแล้ว ระบบจะหักให้ตอนออกบิล ส่วนเครดิต คือลูกค้ายังไม่จ่าย บิลจะเรียกเก็บเต็มยอด</p>
      {badDeposit && <p className="repair-error" role="alert">{badDeposit}</p>}
      <label className="quote-checkbox"><input type="checkbox" checked={showDelivery}
        onChange={event=>change({...quote,showDelivery:event.target.checked})} />ระบุกำหนดส่งสินค้า</label>
      {showDelivery && <input aria-label="กำหนดส่งสินค้า" name="quotationDelivery" type="text" maxLength={3000} value={quote.delivery}
        placeholder="เช่น ภายใน 7 วันหลังยืนยันคำสั่งซื้อ" onChange={event=>change({...quote,showDelivery:true,delivery:event.target.value})} />}
      <label className="quote-checkbox"><input type="checkbox" checked={showNotes}
        onChange={event=>change({...quote,showNotes:event.target.checked})} />ระบุหมายเหตุ</label>
      {showNotes && <textarea aria-label={additionalFields.notes} name="quotationNotes" rows={3} maxLength={3000} value={quote.notes}
        onChange={event=>change({...quote,showNotes:true,notes:event.target.value})} />}
      <details><summary>โปรโมชั่นและการรับประกัน</summary>
        {fields({promotion:additionalFields.promotion, warranty:additionalFields.warranty})}
      </details>
    </fieldset> : null}
      {showPreview && <div className="quote-preview">
        <h3>{old ? `ใบเสนอราคา ${revisionName(old.revision)}` : "ตัวอย่างใบเสนอราคา"}</h3>
        {editable && !totals && <p role="status">กรอกจำนวนและราคาให้ครบ โดยส่วนลดต้องไม่เกินมูลค่ารายการ</p>}
        <div className="quote-table-preview"><QuotePaper quote={shown}/></div>
      </div>}
    </div>
    <div className="page-actions quote-actions">
      {old && exportable && <button className="button" type="button" disabled={busy} onClick={downloadOld}>ดาวน์โหลด Excel {revisionName(old.revision)}</button>}
      {!old && (editable || exportable) && <button className="button" type="button" disabled={busy || (!exportable && !dirty && version > 0)} onClick={save}>
        {editable && (dirty || version === 0 || !exportable) ? (exportable ? "บันทึกใบเสนอราคาและดาวน์โหลด Excel" : "บันทึกใบเสนอราคา") : "ดาวน์โหลดใบเสนอราคา Excel"}
      </button>}
      {(editable || exportable) && <span role="status">{!old && dirty && (!message || message === "เริ่มดาวน์โหลดไฟล์ Excel แล้ว" || message === "บันทึกใบเสนอราคาแล้ว") ? "มีข้อมูลรอบันทึก" : message}</span>}
    </div>
    {!old && decision}
  </section>;
}
