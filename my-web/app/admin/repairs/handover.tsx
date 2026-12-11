"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { appointedStatus, appointmentPrefix, deliveredStatus, statusLabel, workflow } from "./model";

// Stage 5 "แจ้งซ่อมเสร็จ" (customer service) and stage 6 "ส่งมอบเครื่อง" (delivery).
// Both use the statuses the workflow already has, so no table changes are needed:
// the appointment is kept as the update's reference, under the contact channel used.
const thaiDate = new Intl.DateTimeFormat("th-TH", {timeZone: "Asia/Bangkok", dateStyle: "long"});
const newKey = () => crypto.randomUUID();

function useRecord(job: number, latest: number) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef("");
  async function save(fields: Record<string, string>, onDone?: () => void) {
    if (busy) return;
    const data = new FormData();
    data.set("job", String(job));
    data.set("latest", String(latest));
    key.current ||= newKey();
    data.set("key", key.current);
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    setBusy(true);
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) { setError(result.error); return; }
      key.current = "";
      onDone?.();
      router.refresh();
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(false); }
  }
  return {busy, error, save};
}

/** Customer service: summarise the job, contact the customer, record the delivery appointment, then send it on. */
export function NotifyStep({ job, latest, status, appointment, contact, summary, canHandoff, returning }: {
  job: number; latest: number; status: string; appointment: string | null;
  contact: { name: string; phone: string; email: string }; summary: string[]; canHandoff: boolean; returning: boolean;
}) {
  const {busy, error, save} = useRecord(job, latest);
  const [editing, setEditing] = useState(!appointment);
  const channels = workflow[4].records;
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Bangkok"}).format(new Date());

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const date = String(form.get("date") ?? "");
    if (!date) return;
    const when = appointmentPrefix + thaiDate.format(new Date(date + "T12:00:00+07:00"));
    const extra = String(form.get("note") ?? "").trim();
    void save({status: appointedStatus, kind: String(form.get("kind")), reference: when,
      note: `ติดต่อลูกค้าแล้ว ${when}` + (extra ? `\n${extra}` : "")}, () => setEditing(false));
  }

  return <section className="surface form-card" id="handover">
    <h2>แจ้งซ่อมเสร็จ</h2>
    <p className="info-note" role="status"><strong>สถานะปัจจุบัน:</strong> {statusLabel(status)}
      {appointment && <> · <strong>{appointment}</strong></>}</p>
    {summary.length > 0 && <div className="stage-guide"><strong>{returning ? "สรุปงาน (ลูกค้ายกเลิกซ่อม ส่งคืนเครื่อง)" : "สรุปงานซ่อม"}</strong>
      <ul>{summary.map((line, i) => <li key={i}>{line}</li>)}</ul></div>}
    <dl className="job-facts">
      <div><dt>ผู้ติดต่อ</dt><dd>{contact.name || "—"}</dd></div>
      <div><dt>โทรศัพท์</dt><dd>{contact.phone ? <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a> : "—"}</dd></div>
      {contact.email && <div><dt>อีเมล / ช่องทางติดต่อ</dt><dd>{contact.email}</dd></div>}
    </dl>
    {editing ? <form className="repair-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>ติดต่อลูกค้าทาง<select name="kind">{channels.map(kind => <option key={kind}>{kind}</option>)}</select></label>
        <label>วันนัดส่งมอบ<input type="date" name="date" required min={today} /></label>
        <label>หมายเหตุ (ถ้ามี)<textarea name="note" rows={2} maxLength={2000} placeholder="เช่น ลูกค้าสะดวกช่วงบ่าย, ให้ส่งที่สาขา…" /></label>
        {error && <p className="repair-error" role="alert">{error}</p>}
        <div className="request-actions">
          {appointment && <button type="button" className="ghost-button" onClick={() => setEditing(false)}>ยกเลิก</button>}
          <button className="button" type="submit">{busy ? "กำลังบันทึก…" : "บันทึกวันนัดส่งมอบ"}</button>
        </div>
      </fieldset>
    </form> : <div className="request-actions">
      <button type="button" className="ghost-button" disabled={busy} onClick={() => setEditing(true)}>เปลี่ยนวันนัด</button>
      {canHandoff && <button type="button" className="button" disabled={busy} onClick={() => {
        if (window.confirm(`นัดหมายเสร็จแล้ว ส่งงานต่อให้ ${workflow[5].role} ใช่ไหม`)) {
          void save({status: appointedStatus, note: `นัดหมายเสร็จ (${appointment}) ส่งงานต่อขั้น${workflow[5].title}`, handoff: "on"});
        }
      }}>{busy ? "กำลังบันทึก…" : `ส่งงานต่อ → ${workflow[5].title}`}</button>}
      {error && <p className="repair-error" role="alert">{error}</p>}
    </div>}
  </section>;
}

const methods = [
  {id: "self", title: "ส่งเอง", hint: "เจ้าหน้าที่นำไปส่ง หรือลูกค้ามารับที่บริษัท"},
  {id: "carrier", title: "ส่งทางขนส่ง", hint: "ส่งผ่านบริษัทขนส่ง ต้องระบุเลขพัสดุ"},
] as const;

/** Delivery: confirm the hand-over, either delivered by the company itself or sent by carrier. */
export function DeliverStep({ job, latest, status, appointment, canHandoff, returning }: {
  job: number; latest: number; status: string; appointment: string | null; canHandoff: boolean; returning: boolean;
}) {
  const {busy, error, save} = useRecord(job, latest);
  const [method, setMethod] = useState<"self" | "carrier">("self");
  const label = method === "self" ? "ส่งเอง" : "ส่งทางขนส่ง";
  const verb = returning ? "ส่งคืนเครื่อง" : "ส่งมอบเครื่อง";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const reference = String(form.get("reference") ?? "").trim();
    const extra = String(form.get("note") ?? "").trim();
    if (!window.confirm(`ยืนยัน${verb}แล้ว (${label}) ใช่ไหม`)) return;
    void save({status: deliveredStatus, note: `${verb}แล้ว · ${label}` + (extra ? `\n${extra}` : ""),
      ...(reference ? {kind: "ใบส่งของ", reference} : {}), ...(canHandoff ? {handoff: "on"} : {})});
  }

  return <section className="surface form-card handover-card" id="handover">
    <header className="handover-head">
      <h2>{returning ? "ส่งคืนเครื่อง" : "ส่งมอบเครื่อง"}</h2>
      <div className="handover-meta" role="status">
        <span className="handover-chip">{statusLabel(status)}</span>
        {appointment && <span className="handover-chip date">{appointment}</span>}
      </div>
    </header>
    <form className="repair-form handover-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <fieldset className="handover-methods">
          <legend>วิธีส่งมอบ</legend>
          {methods.map(option => <label key={option.id} className="method-option">
            <input type="radio" name="method" value={option.id} checked={method === option.id} onChange={() => setMethod(option.id)} />
            <span><strong>{option.title}</strong><small>{option.hint}</small></span>
          </label>)}
        </fieldset>
        <label><span>{method === "carrier" ? "บริษัทขนส่ง / เลขพัสดุ" : <>เลขที่ใบส่งของ <small>(ถ้ามี)</small></>}</span>
          <input name="reference" maxLength={200} required={method === "carrier"}
            placeholder={method === "carrier" ? "เช่น Kerry TH123456789" : "เช่น DO-2569-0012"} /></label>
        <label><span>หมายเหตุ <small>(ถ้ามี)</small></span><textarea name="note" rows={2} maxLength={2000} placeholder="เช่น ผู้รับเครื่อง, เวลาที่ส่ง…" /></label>
        {error && <p className="repair-error" role="alert">{error}</p>}
        <button className="button handover-submit" type="submit">{busy ? "กำลังบันทึก…" : `ยืนยัน${verb}แล้ว · ${label}`}</button>
        {canHandoff && <p className="handover-foot">ยืนยันแล้ว ระบบจะส่งใบงานไปขั้น{workflow[6].title}อัตโนมัติ</p>}
      </fieldset>
    </form>
  </section>;
}
