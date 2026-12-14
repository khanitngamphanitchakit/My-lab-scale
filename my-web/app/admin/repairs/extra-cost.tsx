"use client";

import { ActionLabel } from "../action-label";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { showToast } from "../toast";
import { chargedStatus } from "./model";
import { newRequestKey } from "../request-key";

/** "พบค่าใช้จ่ายเพิ่ม": a job assessed as free needs paid work after all. It goes back to the quotation,
 * and waits for the customer to approve (more parts may then be requested) or cancel. */
export function ExtraCost({ job, latest }: { job: number; latest: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key] = useState(() => newRequestKey());

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason || busy) return;
    if (!window.confirm("ยกเลิกสถานะไม่มีค่าใช้จ่าย แล้วส่งใบงานกลับไปออกใบเสนอราคาให้ลูกค้ายืนยันใช่ไหม")) return;
    const data = new FormData();
    data.set("job", String(job));
    data.set("latest", String(latest));
    data.set("key", key);
    data.set("status", chargedStatus);
    data.set("note", `พบค่าใช้จ่ายเพิ่ม ยกเลิกสถานะไม่มีค่าใช้จ่าย ส่งกลับไปออกใบเสนอราคาให้ลูกค้ายืนยัน\nเหตุผล: ${reason}`);
    setBusy(true);
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) setError(result.error);
      else { showToast("ส่งใบงานกลับไปออกใบเสนอราคาแล้ว"); router.refresh(); }
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(false); }
  }

  return <section className="surface form-card" id="extra-cost">
    <h2>พบค่าใช้จ่ายเพิ่ม</h2>
    <p className="surface-lead">ใบงานนี้ประเมินไว้ว่าไม่มีค่าใช้จ่าย ถ้าพบงานที่ต้องคิดเงินลูกค้า ให้ส่งกลับไปออกใบเสนอราคาก่อนทำส่วนที่คิดเงิน</p>
    {open ? <form className="repair-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>เหตุผล / รายการที่ต้องคิดเงิน<textarea name="reason" required rows={3} maxLength={2000}
          placeholder="เช่น พบบอร์ดเสียเพิ่ม อยู่นอกเงื่อนไขประกัน" /></label>
        <p className="info-note">ระบบจะเปลี่ยนสถานะเป็น “{chargedStatus}” แก้รายการและราคาในใบเสนอราคา แล้วบันทึกว่าลูกค้ายืนยันหรือยกเลิก
          เมื่อลูกค้ายืนยัน ช่างส่งคำขอเบิกอะไหล่เพิ่มได้อีก 1 ครั้ง</p>
        {error && <p className="repair-error" role="alert">{error}</p>}
        <div className="request-actions">
          <button type="button" className="ghost-button" onClick={() => { setOpen(false); setError(""); }}>ยกเลิก</button>
          <button className="button" type="submit"><ActionLabel busy={busy}>ส่งกลับไปออกใบเสนอราคา</ActionLabel></button>
        </div>
      </fieldset>
    </form> : <button type="button" className="ghost-button" onClick={() => setOpen(true)}>พบค่าใช้จ่ายเพิ่ม</button>}
  </section>;
}
