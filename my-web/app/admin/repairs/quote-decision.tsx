"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { recordQuoteDecision } from "./actions";
import { useQuoteDraft } from "./quotation-panel";
import { awaitingQuoteDecision } from "./permissions";
import { money } from "./quotation";
import type { RepairJob } from "./store";

export function QuoteDecision({job}: {job: RepairJob}) {
  const {dirty, version, quote} = useQuoteDraft()!;
  const router = useRouter();
  const [declining, setDeclining] = useState(false);
  const [fee, setFee] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (job.decision === "declined") return <p className="info-note">ลูกค้าไม่ยืนยัน · ยกเลิกซ่อม ค่าตรวจเช็ค {money(job.inspection_satang!)} บาท</p>;
  if (job.decision === "accepted" && job.decision_version === version) return <p className="info-note">ลูกค้ายืนยันใบเสนอราคาแล้ว</p>;
  if (!version || !quote.lines.length || !awaitingQuoteDecision(job.status)) return null;

  async function submit(decision: "accepted" | "declined") {
    if (busy || dirty) return;
    setBusy(true);
    setError("");
    try {
      const result = await recordQuoteDecision(job.id,job.latest,version,decision,fee);
      if (result) setError(result);
      else router.refresh();
    } catch { setError("บันทึกคำตอบไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง"); }
    finally { setBusy(false); }
  }
  return <form className="repair-form surface" onSubmit={event => {event.preventDefault(); void submit("declined");}}>
    <h2>คำตอบของลูกค้า</h2>
    <fieldset disabled={busy || dirty}>
      <div className="page-actions">
        <button className="button" type="button" onClick={()=>void submit("accepted")}>ลูกค้ายืนยันซ่อม</button>
        <button className="ghost-button" type="button" aria-expanded={declining} onClick={()=>setDeclining(!declining)}>ลูกค้าไม่ยืนยัน</button>
      </div>
      {declining && <>
        <label>ค่าตรวจเช็คที่เรียกเก็บ (บาท)<input required type="number" min="0.01" max="999999999999.99" step="0.01" value={fee} onChange={e=>setFee(e.target.value)} /></label>
        <button className="button" type="submit">ยกเลิกซ่อมและส่งออกบิลค่าตรวจเช็ค</button>
      </>}
    </fieldset>
    {dirty && <p>บันทึกใบเสนอราคาที่แก้ไขก่อนบันทึกคำตอบลูกค้า</p>}
    {error && <p className="repair-error" role="alert">{error}</p>}
  </form>;
}
