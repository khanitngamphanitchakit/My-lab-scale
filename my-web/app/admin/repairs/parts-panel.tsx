"use client";

import { useRef, useState, type FormEvent } from "react";
import { submitPartRequest } from "./actions";
import type { readJobParts } from "./parts-store";

const timestamp = new Intl.DateTimeFormat("th-TH", {timeZone:"Asia/Bangkok", dateStyle:"short", timeStyle:"short"});
type JobParts = NonNullable<Awaited<ReturnType<typeof readJobParts>>>;

export function PartsPanel({ job, data, canRequest }: { job: number; data: JobParts; canRequest: boolean }) {
  const [code, setCode] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const key = useRef("");
  const part = data.stock.find(item => item.code === code);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!part || busy) return;
    key.current ||= Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2,"0")).join("");
    setBusy(true);
    setMessage("");
    try {
      const error = await submitPartRequest(job, code, Number(quantity), part.on_hand, key.current);
      setMessage(error ?? "ส่งคำขอเบิกอะไหล่แล้ว");
      if (!error) {
        key.current = "";
        setCode("");
        setQuantity("1");
      }
    } catch { setMessage("ส่งคำขอไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง"); }
    finally { setBusy(false); }
  }
  return <section className="surface form-card" id="part-request">
    <h2>{canRequest ? "ขอเบิกอะไหล่" : "คำขอเบิกอะไหล่"}</h2>
    {canRequest && (data.stock.length ? <form className="repair-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>อะไหล่<select required value={code} onChange={e => {setCode(e.target.value); setMessage(""); key.current = "";}}>
          <option value="">เลือกรหัสหรือชื่ออะไหล่</option>
          {data.stock.map(item => <option key={item.code} value={item.code}>{item.code} · {item.name}</option>)}
        </select></label>
        {part && <p className="info-note" role="status"><strong>คงเหลือ {part.on_hand.toLocaleString("th-TH")} ชิ้น</strong>
          {part.updated_at && <> · ข้อมูล ณ {timestamp.format(new Date(part.updated_at))}</>}</p>}
        <label>จำนวนที่ขอ (ชิ้น)<input type="number" min="1" max="2147483647" step="1" required value={quantity}
          onChange={e => {setQuantity(e.target.value); setMessage(""); key.current = "";}} /></label>
        {part && Number(quantity) > part.on_hand && <p>จำนวนที่ขอมากกว่ายอดคงเหลือในสต๊อก</p>}
        <div><button className="button" type="submit" disabled={!part}>{busy ? "กำลังส่ง…" : "ส่งคำขอเบิกอะไหล่"}</button></div>
      </fieldset>
    </form> : <p>ยังไม่มีข้อมูลสต๊อกอะไหล่สำหรับเลือกเบิก</p>)}
    {message && <p role="status">{message}</p>}
    {data.requests.length > 0 && <><h3>คำขอของใบงานนี้</h3>
      <ul>{data.requests.map(r => <li key={r.request_key}><strong>{r.part_code} · {r.part_name}</strong> — {r.quantity} ชิ้น · {r.requested_by} · {timestamp.format(new Date(r.requested_at))}
        {" · "}<strong>{r.status === "issued" ? `ตัดสต็อกแล้ว${r.handled_by ? " โดย " + r.handled_by : ""}` : r.status === "rejected" ? "ฝ่ายจัดซื้อปฏิเสธ" : "รอฝ่ายจัดซื้อตัดสต็อก"}</strong></li>)}</ul>
    </>}
  </section>;
}
