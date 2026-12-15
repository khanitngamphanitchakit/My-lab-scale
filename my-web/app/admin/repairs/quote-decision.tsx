"use client";

import { ActionLabel } from "../action-label";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { previewQueueDecision, recordRepair } from "./actions";
import { showToast } from "../toast";
import { approvedStatus, billingStage, jobNumber, cancelledStatus, chargedStatus, noChargeStatus, partsStage, returnStage, workflow } from "./model";
import { useQuoteDraft } from "./quotation-panel";
import { calculateQuote, cancelNote, emptyQuoteText, feeWithVat, money, quoteLabel, type Quotation } from "./quotation";

// Step 1 (technician or sales): assess cost. Step 2 (sales): customer accepts or declines the quotation.
type Choice = "free" | "warranty" | "charged" | "approve" | "keep" | "cancel";
const feePattern = /^\d{1,12}(?:\.\d{1,2})?$/;
const titles: Record<Choice, string> = {
  free: "ไม่มีค่าใช้จ่าย", warranty: "อยู่ในประกัน (ไม่มีค่าใช้จ่าย)", charged: "มีค่าใช้จ่าย · ออกใบเสนอราคา",
  approve: "ลูกค้ายืนยันใบเสนอราคา", keep: "ลูกค้าไม่รับส่วนที่เพิ่ม", cancel: "ลูกค้ายกเลิกการซ่อม",
};

// `compact` renders only the buttons, for use in a job list row where no quotation draft is loaded.
// `allowApprove` hides the confirm button for accounts that may not hand jobs on to the next stage.
// `earlier` is the approved quotation the job goes back to when the customer turns down a revision.
export function QuoteDecision({ step, job, latest, compact = false, allowApprove = true, allowCharge = false, earlier }: { earlier?: Quotation; step: "assess" | "customer"; job: number; latest: number; compact?: boolean; allowApprove?: boolean; allowCharge?: boolean }) {
  const router = useRouter();
  const draft = useQuoteDraft();
  const dialog = useRef<HTMLDialogElement>(null);
  const requestKey = useRef("");
  const [choice, setChoice] = useState<Choice>(step === "assess" ? "free" : "approve");
  const [fee, setFee] = useState("");
  const [free, setFree] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ number: string; total: number | null; version: number; empty: boolean; earlier: { number: string; total: number | null } | null } | null>(null);
  const total = draft ? calculateQuote(draft.quote)?.total : preview?.total;
  const quoteNumber = (draft ? quoteLabel(draft.quote) : preview?.number) ?? "QT-" + jobNumber(job);
  const kept = earlier ? { number: quoteLabel(earlier), total: calculateQuote(earlier)?.total ?? null } : preview?.earlier ?? null;
  const keptTotal = kept?.total != null ? ` ยอดสุทธิ ${money(kept.total)} บาท` : "";
  const parts = workflow[partsStage];
  const feeTotal = feeWithVat(fee);
  const emptyQuote = choice === "approve" && (draft ? !draft.quote.lines.length : preview?.empty === true);

  async function open(next: Choice) {
    setChoice(next);
    setError("");
    requestKey.current = "";
    dialog.current?.showModal();
    if (compact) {
      setPreview(null);
      setBusy(true);
      try {
        const result = await previewQueueDecision(job, latest);
        if (result.number !== undefined) setPreview(result);
        else setError(result.error);
      } catch {
        setError("โหลดใบเสนอราคาไม่ได้ กรุณาปิดแล้วเปิดอีกครั้ง");
      } finally { setBusy(false); }
    }
  }

  function entry(): { status: string; note: string } {
    const detail = reason.trim();
    const number = quoteNumber;
    switch (choice) {
      case "free": case "warranty":
        return { status: noChargeStatus, note: titles[choice] + (detail ? `\n${detail}` : "") };
      case "charged":
        return { status: chargedStatus, note: `มีค่าใช้จ่าย ออกใบเสนอราคา ${number}` + (detail ? `\n${detail}` : "") };
      case "approve":
        return { status: approvedStatus, note: `ลูกค้ายืนยันใบเสนอราคา ${number}` +
          (total != null ? ` ยอดสุทธิ ${money(total)} บาท` : "") + (detail ? `\n${detail}` : "") };
      case "keep":
        return { status: approvedStatus, note: `ลูกค้าไม่รับส่วนที่เพิ่มใน ${number} ใช้ใบเสนอราคา ${kept?.number} เดิม` + keptTotal + (detail ? `\n${detail}` : "") };
      case "cancel":
        return { status: cancelledStatus, note: cancelNote(number, free ? null : Math.round(Number(fee) * 100)) + (detail ? `\nเหตุผล: ${detail}` : "") };
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || emptyQuote || (compact && !preview)) return;
    if (choice === "cancel" && !free && !feePattern.test(fee.trim())) { setError("กรุณากรอกค่าตรวจเช็คเป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง"); return; }
    const { status, note } = entry();
    const data = new FormData();
    data.set("job", String(job));
    data.set("latest", String(latest));
    if (compact && preview) data.set("decisionVersion", String(preview.version));
    data.set("status", status);
    data.set("note", note);
    if (choice === "keep") data.set("keepEarlier", "1");
    if (choice === "charged" || choice === "approve" || choice === "cancel") {
      data.set("kind", "ใบเสนอราคา");
      data.set("reference", quoteNumber.slice(0, 200));
    }
    const quoteToSave = draft?.dirty && choice !== "keep" ? draft.quote : null;
    if (draft && quoteToSave) data.set("quotation", JSON.stringify({ version: draft.version, quote: quoteToSave }));
    requestKey.current ||= Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, "0")).join("");
    data.set("key", requestKey.current);
    setBusy(true);
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) { setError(result.error); return; }
      if (draft && quoteToSave) draft.saved(quoteToSave, draft.version + 1);
      dialog.current?.close();
      showToast(choice === "approve" ? "บันทึกลูกค้ายืนยันใบเสนอราคาแล้ว" : choice === "keep" ? "กลับไปใช้ใบเสนอราคาเดิมและทำงานต่อแล้ว" : choice === "cancel" ? "บันทึกลูกค้ายกเลิกใบเสนอราคาแล้ว"
        : choice === "charged" ? "บันทึกว่ามีค่าใช้จ่ายแล้ว รอลูกค้ายืนยันใบเสนอราคา" : `บันทึก${titles[choice]}แล้ว`);
      router.refresh();
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(false); }
  }

  const explain: Record<Choice, string> = {
    free: `ไม่ต้องออกใบเสนอราคา ใบงานจะส่งต่อไปขั้น ${parts.title} · ${parts.role} ทันที`,
    warranty: `ไม่ต้องออกใบเสนอราคา ใบงานจะส่งต่อไปขั้น ${parts.title} · ${parts.role} ทันที`,
    charged: "บันทึกว่ามีค่าใช้จ่าย กรอกรายการและราคาในใบเสนอราคาด้านบน แล้วฝ่ายขายจะบันทึกว่าลูกค้ายืนยันหรือยกเลิก",
    approve: `บันทึกสถานะ “${approvedStatus}” แล้วส่งต่อไปขั้น ${parts.title} · ${parts.role}` + (total != null ? ` · ยอดสุทธิ ${money(total)} บาท` : ""),
    keep: `ใบงานจะกลับไปทำต่อจากขั้นเดิมตามใบเสนอราคา ${kept?.number ?? ""}${keptTotal} ฉบับแก้ไขจะเก็บไว้ดูย้อนหลัง`,
    cancel: `ใบงานจะไม่ซ่อมต่อ ส่งไปขั้น ${workflow[returnStage].title} เพื่อส่งคืนเครื่อง แล้วจึง${workflow[billingStage].title}`,
  };
  const submitLabel: Record<Choice, string> = {
    free: "ยืนยันและส่งต่อจัดการอะไหล่", warranty: "ยืนยันและส่งต่อจัดการอะไหล่", charged: "ยืนยันว่ามีค่าใช้จ่าย",
    approve: "ยืนยันและส่งต่อจัดการอะไหล่", keep: "ยืนยันใช้ใบเดิมและซ่อมต่อ", cancel: "ยืนยันการยกเลิกและส่งออกบิล",
  };

  return <div className={compact ? "quote-decision-inline" : "quote-decision"}>
    {step === "assess" ? <>
      {!compact && <div>
        <strong>1. ประเมินค่าใช้จ่าย</strong>
        <p>งานที่ไม่มีค่าใช้จ่ายหรืออยู่ในประกันจะส่งต่อไปขั้น{parts.title}{allowCharge && " · งานที่มีค่าใช้จ่ายให้ออกใบเสนอราคาให้ลูกค้ายืนยัน"}</p>
      </div>}
      <div className="page-actions">
        <button type="button" className="ghost-button" onClick={() => open("free")}>ไม่มีค่าใช้จ่าย</button>
        <button type="button" className="ghost-button" onClick={() => open("warranty")}>อยู่ในประกัน</button>
        {allowCharge && <button type="button" className="button" onClick={() => open("charged")}>มีค่าใช้จ่าย</button>}
      </div>
    </> : <>
      {!compact && <div>
        <strong>2. ลูกค้ายืนยันใบเสนอราคา?</strong>
        <p>ยืนยัน: ส่งต่อขั้น {parts.title}{kept && " · ไม่รับส่วนที่เพิ่ม: ซ่อมต่อตามใบเดิม"} · ยกเลิก: ส่งฝ่ายบัญชีออกบิล</p>
      </div>}
      <div className="page-actions">
        {allowApprove && <button type="button" className="button" onClick={() => open("approve")}>ยืนยัน</button>}
        {kept && allowApprove && !compact && <button type="button" className="ghost-button" onClick={() => open("keep")}>ไม่รับส่วนที่เพิ่ม</button>}
        <button type="button" className="ghost-button quote-cancel" onClick={() => open("cancel")}>{kept && !compact ? "ยกเลิกทั้งงาน" : "ยกเลิก"}</button>
      </div>
    </>}
    <dialog ref={dialog} className="repair-camera review-dialog" aria-label={titles[choice]}>
      <form className="repair-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          <h2>{titles[choice]}</h2>
          <p>{explain[choice]}</p>
          {/* In a list row the two ways to say no share one button, so the milder one is offered here. */}
          {choice === "cancel" && kept && allowApprove && <div className="info-note"><p>ถ้าลูกค้าไม่รับเฉพาะส่วนที่เพิ่ม แต่ยังให้ซ่อมตามใบเดิม ให้เลือกปุ่มนี้แทน</p>
            <button type="button" className="ghost-button" onClick={() => { setChoice("keep"); setError(""); requestKey.current = ""; }}>ไม่รับส่วนที่เพิ่ม ซ่อมต่อตามใบเดิม</button></div>}
          {choice === "cancel" && !free && <label>ค่าตรวจเช็ค (บาท ยังไม่รวม VAT)<input type="number" min="0" step="0.01" required value={fee}
            onChange={event => setFee(event.target.value)} /></label>}
          {choice === "cancel" && !free && feeTotal !== null && <p className="info-note" role="status">รวม VAT 7% ลูกค้าจ่าย {money(feeTotal)} บาท</p>}
          {choice === "cancel" && <label className="quote-checkbox"><input type="checkbox" checked={free}
            onChange={event => setFree(event.target.checked)} />ไม่มีค่าใช้จ่าย</label>}
          <label>{choice === "cancel" ? "เหตุผลที่ยกเลิก (ถ้ามี)" : "หมายเหตุ (ถ้ามี)"}<textarea rows={3} maxLength={2000} value={reason}
            onChange={event => setReason(event.target.value)} /></label>
          {draft?.dirty && choice !== "keep" && <p className="info-note">ใบเสนอราคาที่แก้ไขไว้จะถูกบันทึกพร้อมกัน</p>}
          {emptyQuote && <p className="repair-error" role="alert">{emptyQuoteText}</p>}
          {error && <p className="repair-error" role="alert">{error}</p>}
          <div className="job-actions">
            <button type="button" className="file-button" onClick={() => dialog.current?.close()}>กลับ</button>
            <button type="submit" className="button" disabled={emptyQuote || (compact && !preview)}><ActionLabel busy={busy} pendingText={compact && !preview ? "กำลังโหลด…" : "กำลังบันทึก…"}>{submitLabel[choice]}</ActionLabel></button>
          </div>
        </fieldset>
      </form>
    </dialog>
  </div>;
}
