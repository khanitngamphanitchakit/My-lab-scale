"use client";

import { ActionLabel } from "../action-label";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { showToast } from "../toast";
import { chargedStatus } from "./model";
import { newRequestKey } from "../request-key";

const texts = {
  free: {
    title: "พบค่าใช้จ่ายเพิ่ม",
    lead: "ใบงานนี้ประเมินไว้ว่าไม่มีค่าใช้จ่าย ถ้าพบงานที่ต้องคิดเงินลูกค้า ให้ส่งกลับไปออกใบเสนอราคาก่อนทำส่วนที่คิดเงิน",
    confirm: "ยกเลิกสถานะไม่มีค่าใช้จ่าย แล้วส่งใบงานกลับไปออกใบเสนอราคาให้ลูกค้ายืนยันใช่ไหม",
    note: "พบค่าใช้จ่ายเพิ่ม ยกเลิกสถานะไม่มีค่าใช้จ่าย ส่งกลับไปออกใบเสนอราคาให้ลูกค้ายืนยัน",
    label: "เหตุผล / รายการที่ต้องคิดเงิน", placeholder: "เช่น พบบอร์ดเสียเพิ่ม อยู่นอกเงื่อนไขประกัน",
    info: `ระบบจะเปลี่ยนสถานะเป็น “${chargedStatus}” แก้รายการและราคาในใบเสนอราคา แล้วบันทึกว่าลูกค้ายืนยันหรือยกเลิก เมื่อลูกค้ายืนยัน ช่างส่งคำขอเบิกอะไหล่เพิ่มได้อีก 1 ครั้ง`,
    send: "ส่งกลับไปออกใบเสนอราคา", done: "ส่งใบงานกลับไปออกใบเสนอราคาแล้ว",
  },
  approved: {
    title: "พบอะไหล่/ค่าใช้จ่ายเพิ่ม",
    lead: "ลูกค้าอนุมัติราคางานนี้แล้ว ถ้าต้องใช้อะไหล่หรือคิดเงินเพิ่ม ให้ส่งกลับไปแก้ใบเสนอราคาและให้ลูกค้ายืนยันก่อนทำส่วนที่เพิ่ม",
    confirm: "ส่งใบงานกลับไปแก้ใบเสนอราคาให้ลูกค้ายืนยันใหม่ใช่ไหม งานจะหยุดรอจนกว่าลูกค้าจะตอบ",
    note: "พบอะไหล่/ค่าใช้จ่ายเพิ่ม ส่งกลับไปแก้ใบเสนอราคาให้ลูกค้ายืนยันใหม่",
    label: "เหตุผล และอะไหล่หรืองานที่ต้องเพิ่ม", placeholder: "เช่น เปิดเครื่องแล้วพบโหลดเซลล์เสีย ต้องเปลี่ยน 1 ตัว",
    info: "ฝ่ายขายจะเพิ่มรายการในใบเสนอราคาฉบับแก้ไข ส่วนฉบับที่ลูกค้าอนุมัติไว้จะเก็บไว้ดูย้อนหลัง เมื่อลูกค้ายืนยัน ช่างส่งคำขอเบิกอะไหล่เพิ่มได้อีก 1 ครั้ง",
    send: "ส่งกลับไปแก้ใบเสนอราคา", done: "ส่งใบงานกลับไปแก้ใบเสนอราคาแล้ว",
  },
};

/** "พบค่าใช้จ่ายเพิ่ม": a job assessed as free needs paid work after all. It goes back to the quotation,
 * and waits for the customer to approve (more parts may then be requested) or cancel.
 * With `approved`, the job already has an approved quotation, which is revised. */
export function ExtraCost({ job, latest, approved = false }: { job: number; latest: number; approved?: boolean }) {
  const text = texts[approved ? "approved" : "free"];
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key] = useState(() => newRequestKey());

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason || busy) return;
    if (!window.confirm(text.confirm)) return;
    const data = new FormData();
    data.set("job", String(job));
    data.set("latest", String(latest));
    data.set("key", key);
    data.set("status", chargedStatus);
    data.set("note", `${text.note}\nเหตุผล: ${reason}`);
    setBusy(true);
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) setError(result.error);
      else { showToast(text.done); router.refresh(); }
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(false); }
  }

  return <section className="surface form-card" id="extra-cost">
    <h2>{text.title}</h2>
    <p className="surface-lead">{text.lead}</p>
    {open ? <form className="repair-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>{text.label}<textarea name="reason" required rows={3} maxLength={2000}
          placeholder={text.placeholder} /></label>
        <p className="info-note">{text.info}</p>
        {error && <p className="repair-error" role="alert">{error}</p>}
        <div className="request-actions">
          <button type="button" className="ghost-button" onClick={() => { setOpen(false); setError(""); }}>ยกเลิก</button>
          <button className="button" type="submit"><ActionLabel busy={busy}>{text.send}</ActionLabel></button>
        </div>
      </fieldset>
    </form> : <button type="button" className="ghost-button" onClick={() => setOpen(true)}>{text.title}</button>}
  </section>;
}
