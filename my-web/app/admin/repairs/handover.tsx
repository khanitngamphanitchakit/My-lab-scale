"use client";

import { ActionLabel } from "../action-label";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { showToast } from "../toast";
import { appointedStatus, appointmentPrefix, deliveredStatus, dispatchStatus, deliveryMethods, deliveryNote, notifyContacts, notifyOptions, notifyKindFor, statusLabel, workflow, type ContactChannel, type DeliveryMethod } from "./model";
import { RepairCamera } from "./camera";
import { preparePhoto } from "./photo";
import { newRequestKey } from "../request-key";

// Customer service handles stage 5 "แจ้งซ่อมเสร็จ" and stage 6 "ส่งมอบเครื่อง".
// Both use the statuses the workflow already has, so no table changes are needed:
// the appointment is kept as the update's reference, under the contact channel used.
const thaiDate = new Intl.DateTimeFormat("th-TH", {timeZone: "Asia/Bangkok", dateStyle: "long"});
const newKey = () => newRequestKey();

function useRecord(job: number, latest: number) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef("");
  async function save(fields: Record<string, string | File>, done: string, onDone?: () => void) {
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
      showToast(done);
      onDone?.();
      router.refresh();
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(false); }
  }
  return {busy, error, save};
}

/** Customer service: summarise the job, contact the customer, record the delivery appointment, then send it on. */
export function NotifyStep({ job, latest, status, appointment, contact, intake, summary, canHandoff, returning }: {
  job: number; latest: number; status: string; appointment: string | null;
  contact: { name: string; phone: string; email: string }; intake: ContactChannel | null;
  summary: string[]; canHandoff: boolean; returning: boolean;
}) {
  const {busy, error, save} = useRecord(job, latest);
  const [editing, setEditing] = useState(!appointment);
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Bangkok"}).format(new Date());

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const date = String(form.get("date") ?? "");
    if (!date) return;
    const when = appointmentPrefix + thaiDate.format(new Date(date + "T12:00:00+07:00"));
    const extra = String(form.get("note") ?? "").trim();
    void save({status: appointedStatus, kind: String(form.get("kind")), reference: when,
      note: `ติดต่อลูกค้าแล้ว ${when}` + (extra ? `\n${extra}` : "")}, `บันทึก${when} แล้ว`, () => setEditing(false));
  }

  // Start from the channel the customer used at intake; staff can still pick another.
  const suggested = notifyKindFor(intake?.channel);
  const [channel, setChannel] = useState<string>(suggested);
  const intakeName = intake ? (intake.via ? `${intake.channel} (${intake.via})` : intake.channel) : "";
  const intakeHref = !intake?.detail ? "" : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(intake.detail) ? `mailto:${intake.detail}`
    : /^\+?[\d\s()-]{9,20}$/.test(intake.detail) ? `tel:${intake.detail.replace(/[^\d+]/g, "")}` : "";
  const known = notifyContacts(intake, contact);
  const phone = known.phone.replace(/[^\d+]/g, "");

  return <section className="surface form-card handover-card" id="handover">
    <HandoverHead title="แจ้งซ่อมเสร็จ" status={status} appointment={appointment} />
    {summary.length > 0 && <div className="handover-summary">
      <h3>{returning ? "สรุปงาน · ลูกค้ายกเลิกซ่อม ส่งคืนเครื่อง" : "สรุปงานซ่อม"}</h3>
      <ul>{summary.map((line, i) => <li key={i}>{line}</li>)}</ul>
    </div>}
    <div className="handover-contact">
      <div><small>ผู้ติดต่อ</small><strong>{contact.name || "—"}</strong></div>
      <div><small>โทรศัพท์</small>{known.phone ? <a href={`tel:${phone}`}>{known.phone}</a> : <strong>—</strong>}</div>
      {contact.email && <div><small>อีเมล / ช่องทางติดต่อ</small><strong>{contact.email}</strong></div>}
      {intake && <div><small>ลูกค้าติดต่อมาทาง (ตอนรับงาน)</small><strong>{intakeName}{intake.detail && <> · {intakeHref
        ? <a href={intakeHref}>{intake.detail}</a> : intake.detail}</>}</strong></div>}
    </div>
    {editing ? <form className="repair-form handover-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <fieldset className="handover-methods">
          <legend>ติดต่อลูกค้าทาง</legend>
          {notifyOptions(intake).map(({label, kind}) => <label key={kind} className="method-option">
            <input type="radio" name="kind" value={kind} checked={channel === kind} onChange={() => setChannel(kind)} />
            <span><strong>{label}</strong><small>{known.details[kind] ? `ติดต่อทาง${label} · ${known.details[kind]}`
              : kind === suggested && intake ? "ช่องทางที่ลูกค้าติดต่อมา" : kind}</small></span>
          </label>)}
        </fieldset>
        <label><span>วันนัดส่งมอบ</span><input type="date" name="date" required min={today} /></label>
        <label><span>หมายเหตุ <small>(ถ้ามี)</small></span><textarea name="note" rows={2} maxLength={2000} placeholder="เช่น ลูกค้าสะดวกช่วงบ่าย, ให้ส่งที่สาขา…" /></label>
        {error && <p className="repair-error" role="alert">{error}</p>}
        <div className="handover-actions">
          {appointment && <button type="button" className="ghost-button" onClick={() => setEditing(false)}>ยกเลิก</button>}
          <button className="button handover-submit" type="submit"><ActionLabel busy={busy}>บันทึกวันนัดส่งมอบ</ActionLabel></button>
        </div>
      </fieldset>
    </form> : <div className="handover-form">
      <div className="handover-actions">
        <button type="button" className="ghost-button" disabled={busy} onClick={() => setEditing(true)}>เปลี่ยนวันนัด</button>
        {canHandoff && <button type="button" className="button handover-submit" disabled={busy} onClick={() => {
          if (window.confirm("ยืนยันนัดหมายและไปขั้นตอนส่งมอบเครื่องใช่ไหม")) {
            void save({status: appointedStatus, note: `ยืนยันนัดหมาย (${appointment})`, handoff: "on"}, "ใบงานพร้อมบันทึกการส่งมอบแล้ว");
          }
        }}><ActionLabel busy={busy}>ไปขั้นตอนส่งมอบเครื่อง</ActionLabel></button>}
      </div>
      {error && <p className="repair-error" role="alert">{error}</p>}
    </div>}
  </section>;
}

/** Title with the current status and the appointment, shared by the hand-over cards. */
export function HandoverHead({ title, status, appointment }: { title: string; status: string; appointment: string | null }) {
  return <header className="handover-head">
    <h2>{title}</h2>
    <div className="handover-meta" role="status">
      <span className="handover-chip">{statusLabel(status)}</span>
      {appointment && <span className="handover-chip date">{appointment}</span>}
    </div>
  </header>;
}

export function DispatchStep({ job, latest, appointment, canHandoff, canAttach, dispatchNote }: {
  job: number; latest: number; appointment: string | null; canHandoff: boolean; canAttach: boolean; dispatchNote: string;
}) {
  const {busy, error, save} = useRecord(job, latest);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState("");

  async function attachNative(file: File) {
    setCameraOpen(false);
    setPreparing(true);
    try { setPhoto(await preparePhoto(file)); }
    catch { setPhotoError("เตรียมรูปไม่ได้ กรุณาถ่ายใหม่หรือเลือกรูปอื่น"); }
    finally { setPreparing(false); }
  }

  return <section className="surface form-card handover-card" id="handover">
    <HandoverHead title="นำส่งเครื่อง" status={dispatchStatus} appointment={appointment} />
    {dispatchNote && <p className="handover-summary">หมายเหตุจากฝ่ายบริการลูกค้า · {dispatchNote}</p>}
    <form className="repair-form handover-form" onSubmit={event => {
      event.preventDefault();
      if (preparing || cameraOpen) return;
      void save({status: deliveredStatus, ...(photo ? {photos: photo} : {}), ...(canHandoff ? {handoff: "on"} : {})}, "บันทึกว่าจัดส่งแล้ว");
    }}>
      <fieldset disabled={busy || preparing}>
        {canAttach && <div className="photo-controls">
          <button className="file-button" type="button" onClick={() => { setPhotoError(""); setCameraOpen(true); }}>
            {photo ? "ถ่ายรูปใหม่" : "ถ่ายรูปหลักฐาน (ถ้ามี)"}
          </button>
          {photo && <><span role="status">แนบรูปหลักฐานแล้ว</span>
            <button className="repair-link" type="button" onClick={() => setPhoto(null)}>ลบรูป</button></>}
        </div>}
        {preparing && <p role="status">กำลังเตรียมรูป…</p>}
        {(photoError || error) && <p className="repair-error" role="alert">{error || photoError}</p>}
        <button className="button handover-submit" type="submit"><ActionLabel busy={busy}>จัดส่งแล้ว</ActionLabel></button>
      </fieldset>
    </form>
    {cameraOpen && <RepairCamera title="ถ่ายรูปหลักฐานการจัดส่ง" onClose={() => setCameraOpen(false)}
      onCapture={file => { setPhoto(file); setCameraOpen(false); }} onNativePhoto={attachNative} />}
  </section>;
}

/** Customer service chooses the delivery method. */
export function DeliverStep({ job, latest, status, appointment, canHandoff, returning }: {
  job: number; latest: number; status: string; appointment: string | null; canHandoff: boolean; returning: boolean;
}) {
  const {busy, error, save} = useRecord(job, latest);
  const [method, setMethod] = useState<DeliveryMethod>(canHandoff ? "self" : "pickup");
  const assigning = method === "self";
  const label = deliveryMethods.find(option => option.id === method)!.title;
  const verb = returning ? "ส่งคืนเครื่อง" : "ส่งมอบเครื่อง";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const reference = String(form.get("reference") ?? "").trim();
    const extra = String(form.get("note") ?? "").trim();
    if (assigning) {
      if (window.confirm("ส่งใบงานนี้ให้ฝ่ายจัดส่งนำเครื่องไปส่งลูกค้าใช่ไหม")) {
        void save({status: dispatchStatus, note: extra}, "ส่งใบงานให้ฝ่ายจัดส่งแล้ว");
      }
      return;
    }
    if (!window.confirm(`ยืนยัน${verb}แล้ว (${label}) ใช่ไหม`)) return;
    void save({status: deliveredStatus, note: deliveryNote(verb, method, "", extra),
      ...(reference ? {kind: "ใบส่งของ", reference} : {}), ...(canHandoff ? {handoff: "on"} : {})}, `${verb}แล้ว (${label})` + (canHandoff ? ` · ส่งต่อขั้น${workflow[6].title}แล้ว` : ""));
  }

  return <section className="surface form-card handover-card" id="handover">
    <HandoverHead title={returning ? "ส่งคืนเครื่อง" : "ส่งมอบเครื่อง"} status={status} appointment={appointment} />
    <form className="repair-form handover-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <fieldset className="handover-methods">
          <legend>วิธีส่งมอบ</legend>
          {deliveryMethods.map(option => <label key={option.id} className="method-option">
            <input type="radio" name="method" value={option.id} disabled={option.id === "self" && !canHandoff} checked={method === option.id} onChange={() => setMethod(option.id)} />
            <span><strong>{option.title}</strong><small>{option.hint}</small></span>
          </label>)}
        </fieldset>
        {!assigning && <label><span>{method === "carrier" ? "บริษัทขนส่ง / เลขพัสดุ" : <>เลขที่ใบส่งของ <small>(ถ้ามี)</small></>}</span>
          <input name="reference" maxLength={200} required={method === "carrier"}
            placeholder={method === "carrier" ? "เช่น Kerry TH123456789" : "เช่น DO-2569-0012"} /></label>}
        <label><span>หมายเหตุ <small>(ถ้ามี)</small></span><textarea name="note" rows={2} maxLength={2000} placeholder={assigning ? "เช่น จุดส่งเครื่อง หรือช่วงเวลาที่ลูกค้าสะดวก" : "เช่น ผู้รับเครื่อง, เวลาที่ส่ง…"} /></label>
        {error && <p className="repair-error" role="alert">{error}</p>}
        <button className="button handover-submit" type="submit"><ActionLabel busy={busy}>{assigning ? "ส่งงานให้ฝ่ายจัดส่ง" : `ยืนยัน${verb}แล้ว · ${label}`}</ActionLabel></button>
        {canHandoff && !assigning && <p className="handover-foot">ยืนยันแล้ว ระบบจะส่งใบงานไปขั้น{workflow[6].title}อัตโนมัติ</p>}
      </fieldset>
    </form>
  </section>;
}
