"use client";

import { ActionLabel } from "../action-label";

import Image from "next/image";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { recordCustomerReview } from "./actions";
import { showToast } from "../toast";
import type { CustomerUpdate } from "./store";

const customerStatus: Record<string,string> = {
  "รออนุมัติราคา": "รอคุณอนุมัติใบเสนอราคา", "ลูกค้ายกเลิกซ่อม": "ยกเลิกการซ่อมตามที่แจ้ง", "ประเมินเสร็จ ไม่มีค่าใช้จ่าย": "ประเมินแล้ว ไม่มีค่าใช้จ่าย", "รออะไหล่": "กำลังรออะไหล่",
  "ทดสอบหลังซ่อม": "ซ่อมเสร็จแล้ว อยู่ระหว่างทดสอบ", "ผ่าน QC": "ตรวจสอบคุณภาพเรียบร้อยแล้ว",
  "ส่งกลับแก้ไข": "อยู่ระหว่างปรับแก้และตรวจสอบ", "พร้อมส่งคืน": "พร้อมรับเครื่อง", "นัดส่งมอบแล้ว": "นัดหมายวันส่งมอบเครื่องแล้ว", "ส่งมอบแล้ว": "ส่งมอบเครื่องเรียบร้อยแล้ว",
};
const thaiDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" });
const thaiTime = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

type Content = Pick<CustomerUpdate, "status" | "message" | "next_step" | "next_date" | "photoIds">;

function CustomerContent({ content }: { content: Content }) {
  return <div className="review-content">
    <strong className="repair-status">{content.status}</strong><p>{content.message}</p>
    {content.next_step && <p><b>ขั้นตอนถัดไป</b> {content.next_step}</p>}
    {content.next_date && <p><b>วันนัดหรืออัปเดตครั้งถัดไป</b> {thaiDate.format(new Date(content.next_date + "T00:00:00Z"))}</p>}
    <div className="repair-thumbs">{content.photoIds.map((id,i) => <Image key={id} unoptimized
      src={`/admin/photos?id=${id}`} alt={`รูปประกอบที่เลือก ${i+1}`} width={110} height={84} />)}</div>
  </div>;
}

export function CustomerReview({ job, source, internalStatus, photos, revisions, editable }: {
  job: number; source: number; internalStatus: string; editable: boolean;
  photos: {id: number; label: string}[]; revisions: CustomerUpdate[];
}) {
  const router = useRouter();
  const latest = revisions[0];
  const draft = latest?.state === "draft" ? latest : undefined;
  const [content, setContent] = useState<Content>({
    status: draft?.status ?? customerStatus[internalStatus] ?? internalStatus,
    message: draft?.message ?? "", next_step: draft?.next_step ?? "",
    next_date: draft?.next_date ?? "", photoIds: draft?.photoIds ?? [],
  });
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const preview = useRef<HTMLDialogElement>(null);
  const approved = revisions.filter(r => r.state === "approved");

  async function save(state: "approved" | "draft") {
    if (busy) return;
    const form = new FormData();
    for (const [name,value] of Object.entries({job, source, version: latest?.id ?? 0, state,
      status: content.status, message: content.message, next_step: content.next_step, next_date: content.next_date})) {
      form.set(name, String(value));
    }
    for (const id of content.photoIds) form.append("photo", String(id));
    setBusy(true);
    setError("");
    try {
      const result = await recordCustomerReview(form);
      if (result.error) { setError(result.error); return; }
      showToast(state === "approved" ? "เผยแพร่ข้อมูลสำหรับลูกค้าแล้ว" : "บันทึกข้อมูลสำหรับลูกค้าแล้ว");
      router.refresh();
    } catch { setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง"); }
    finally { preview.current?.close(); setBusy(false); }
  }

  return <div className="job-columns">
    {editable && <section className="repair-card"><h2>เตรียมอัปเดตสำหรับลูกค้า</h2>
      <p className="review-help">ตรวจข้อความและเลือกรูปที่จะให้ลูกค้าเห็น ส่วนนี้เปิดดูได้เฉพาะในหลังบ้าน</p>
      {draft && <p className="review-stamp">ฉบับร่างล่าสุด · {thaiTime.format(new Date(draft.recorded_at))}</p>}
      <form className="repair-form" onSubmit={event => {
        event.preventDefault();
        if (!content.message.trim()) { setError("กรุณาใส่ข้อความถึงลูกค้าก่อนดูตัวอย่าง"); return; }
        setError(""); preview.current?.showModal();
      }}>
        <fieldset disabled={busy}>
          <label>สถานะสำหรับลูกค้า<input required maxLength={120} value={content.status}
            onChange={e => setContent({...content,status:e.target.value})} /></label>
          <label>ข้อความถึงลูกค้า<textarea maxLength={2000} rows={3} value={content.message}
            onChange={e => setContent({...content,message:e.target.value})} /></label>
          <label>สิ่งที่ลูกค้าต้องทำหรือขั้นตอนถัดไป (ถ้ามี)<input maxLength={500} value={content.next_step}
            onChange={e => setContent({...content,next_step:e.target.value})} /></label>
          <label>วันนัดหรืออัปเดตครั้งถัดไป (ถ้ามี)<input type="date" value={content.next_date}
            onChange={e => setContent({...content,next_date:e.target.value})} /></label>
          <strong>เลือกรูปจากใบงาน</strong>
          {photos.length ? <div className="review-photos">{photos.map(photo => <label key={photo.id}>
            <Image unoptimized src={`/admin/photos?id=${photo.id}`} alt={photo.label} width={128} height={90}/>
            <span><input type="checkbox" checked={content.photoIds.includes(photo.id)}
              onChange={e => setContent({...content, photoIds: e.target.checked ?
                [...content.photoIds,photo.id] : content.photoIds.filter(id => id !== photo.id)})} /> {photo.label}</span>
          </label>)}</div> : <p>ยังไม่มีรูปในใบงาน</p>}
          {error && <p role="alert" className="repair-error">{error}</p>}
          <div className="job-actions"><button className="file-button" type="button" onClick={() => void save("draft")}>บันทึกฉบับร่าง</button>
            <button className="button" type="submit">ดูตัวอย่างก่อนยืนยัน</button></div>
        </fieldset>
      </form>
    </section>}
    <section className="repair-card"><h2>ประวัติข้อมูลที่ยืนยันแล้ว</h2>
      {approved.length === 0 ? <p>ยังไม่มีข้อมูลที่ยืนยันสำหรับลูกค้า</p> : <ol className="repair-timeline">
        {approved.map(r => <li key={r.id}><time dateTime={r.recorded_at}>{thaiTime.format(new Date(r.recorded_at))}</time>
          <small className="review-author">บัญชีแอดมิน #{r.admin_id}</small><CustomerContent content={r} /></li>)}
      </ol>}
    </section>
    {editable && <dialog className="repair-camera review-dialog" ref={preview} aria-label="ตัวอย่างข้อมูลสำหรับลูกค้า">
      <h2>ตัวอย่างข้อมูลสำหรับลูกค้า</h2><CustomerContent content={content} />
      <div className="job-actions"><button type="button" className="file-button" disabled={busy} onClick={() => preview.current?.close()}>กลับไปแก้ไข</button>
        <button type="button" className="button" disabled={busy} onClick={() => void save("approved")}><ActionLabel busy={busy}>ยืนยันข้อมูลสำหรับลูกค้า</ActionLabel></button></div>
    </dialog>}
  </div>;
}
