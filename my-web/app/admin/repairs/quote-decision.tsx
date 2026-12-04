"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { approvedStatus, billingStage, cancelledStatus, workflow } from "./model";
import { useQuoteDraft } from "./quotation-panel";
import { calculateQuote, money } from "./quotation";

type Choice = "approve" | "cancel";
const feePattern = /^\d{1,12}(?:\.\d{1,2})?$/;

export function QuoteDecision({ job, latest }: { job: number; latest: number }) {
  const router = useRouter();
  const draft = useQuoteDraft()!;
  const dialog = useRef<HTMLDialogElement>(null);
  const requestKey = useRef("");
  const [choice, setChoice] = useState<Choice>("approve");
  const [fee, setFee] = useState("");
  const [free, setFree] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const totals = calculateQuote(draft.quote);

  function open(next: Choice) {
    setChoice(next);
    setError("");
    requestKey.current = "";
    dialog.current?.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const cancel = choice === "cancel";
    if (cancel && !free && !feePattern.test(fee.trim())) { setError("กรุณากรอกค่าตรวจเช็คเป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง"); return; }
    const detail = reason.trim();
    const note = cancel
      ? `ลูกค้ายกเลิกใบเสนอราคา ${draft.quote.number} · ` + (free ? "ไม่มีค่าใช้จ่าย" : `คิดค่าตรวจเช็ค ${money(Math.round(Number(fee) * 100))} บาท`) + (detail ? `\nเหตุผล: ${detail}` : "")
      : `ลูกค้ายืนยันใบเสนอราคา ${draft.quote.number}` + (totals ? ` ยอดสุทธิ ${money(totals.total)} บาท` : "") + (detail ? `\n${detail}` : "");
    const data = new FormData();
    data.set("job", String(job));
    data.set("latest", String(latest));
    data.set("status", cancel ? cancelledStatus : approvedStatus);
    data.set("note", note);
    data.set("kind", "ใบเสนอราคา");
    data.set("reference", draft.quote.number.slice(0, 200));
    if (!cancel) data.set("handoff", "on");
    const quoteToSave = draft.dirty ? draft.quote : null;
    if (quoteToSave) data.set("quotation", JSON.stringify({ version: draft.version, quote: quoteToSave }));
    requestKey.current ||= Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, "0")).join("");
    data.set("key", requestKey.current);
    setBusy(true);
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) { setError(result.error); return; }
      if (quoteToSave) draft.saved(quoteToSave, draft.version + 1);
      dialog.current?.close();
      router.refresh();
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(false); }
  }

  const cancel = choice === "cancel";
  return <div className="quote-decision">
    <div>
      <strong>ผลการตัดสินใจของลูกค้า</strong>
      <p>ยืนยัน: ส่งต่อขั้น {workflow[2].title} · ยกเลิก: ส่งฝ่ายบัญชีออกบิลค่าตรวจเช็ค</p>
    </div>
    <div className="page-actions">
      <button type="button" className="button" onClick={() => open("approve")}>ยืนยันใบเสนอราคา</button>
      <button type="button" className="ghost-button quote-cancel" onClick={() => open("cancel")}>ยกเลิก (คิดค่าตรวจเช็ค)</button>
    </div>
    <dialog ref={dialog} className="repair-camera review-dialog" aria-label={cancel ? "ยืนยันการยกเลิกงานซ่อม" : "ยืนยันใบเสนอราคา"}>
      <form className="repair-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          <h2>{cancel ? "ลูกค้ายกเลิกการซ่อม" : "ลูกค้ายืนยันใบเสนอราคา"}</h2>
          {cancel
            ? <p>ใบงานจะไม่ซ่อมต่อ และส่งไปขั้น {workflow[billingStage].title} เพื่อออกบิลค่าตรวจเช็ค</p>
            : <p>บันทึกสถานะ “{approvedStatus}” แล้วส่งต่อไปขั้น {workflow[2].title} · {workflow[2].role}
              {totals && <> · ยอดสุทธิ <b>{money(totals.total)}</b> บาท</>}</p>}
          {cancel && !free && <label>ค่าตรวจเช็ค (บาท)<input type="number" min="0" step="0.01" required value={fee}
            onChange={event => setFee(event.target.value)} /></label>}
          {cancel && <label className="quote-checkbox"><input type="checkbox" checked={free}
            onChange={event => setFree(event.target.checked)} />ไม่มีค่าใช้จ่าย</label>}
          <label>{cancel ? "เหตุผลที่ยกเลิก (ถ้ามี)" : "หมายเหตุ (ถ้ามี)"}<textarea rows={3} maxLength={2000} value={reason}
            onChange={event => setReason(event.target.value)} /></label>
          {draft.dirty && <p className="info-note">ใบเสนอราคาที่แก้ไขไว้จะถูกบันทึกพร้อมกัน</p>}
          {error && <p className="repair-error" role="alert">{error}</p>}
          <div className="job-actions">
            <button type="button" className="file-button" onClick={() => dialog.current?.close()}>กลับ</button>
            <button type="submit" className="button">{busy ? "กำลังบันทึก…" : cancel ? "ยืนยันการยกเลิกและส่งออกบิล" : "ยืนยันและส่งต่อจัดการอะไหล่"}</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  </div>;
}
