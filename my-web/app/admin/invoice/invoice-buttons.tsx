"use client";

import { useEffect, useState } from "react";
import { ActionLabel } from "../action-label";
import { printDocument } from "../purchase/po-controls";

let justIssued = "";
/** The invoice form calls this when it has issued `number`, so the buttons that replace it scroll into view. */
export function markIssued(number: string) { justIssued = number; }

/** Print the issued tax invoice, or save it straight to a PDF file named after its number. */
export function InvoiceButtons({ number, card }: { number: string; card?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The form's submit button is at the bottom of a long page; the card replacing the form is above it.
  useEffect(() => {
    if (!card || justIssued !== number) return;
    justIssued = "";
    document.getElementById(card)?.scrollIntoView({ block: "center" });
  }, [card, number]);
  function print() {
    // A folded paper would print as a blank page.
    const fold = document.querySelector<HTMLDetailsElement>("details#invoice");
    if (fold) fold.open = true;
    printDocument(number, "invoice");
  }
  async function download() {
    setBusy(true);
    setError("");
    try { await (await import("./paper-pdf")).downloadInvoicePdf(number); }
    catch { setError("สร้างไฟล์ PDF ไม่สำเร็จ กรุณาลองอีกครั้ง หรือกดพิมพ์แล้วเลือกบันทึกเป็น PDF"); }
    finally { setBusy(false); }
  }
  return <>
    <button className="button" type="button" onClick={print}>พิมพ์ใบกำกับภาษี</button>
    <button className="ghost-button" type="button" disabled={busy} onClick={download}><ActionLabel busy={busy} pendingText="กำลังสร้าง PDF…">ดาวน์โหลด PDF</ActionLabel></button>
    {error && <p className="repair-error" role="alert">{error}</p>}
  </>;
}
