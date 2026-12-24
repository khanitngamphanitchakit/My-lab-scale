"use client";

import { useActionState, useState } from "react";
import { poLineAction } from "./actions";

/** Opens the print dialog; `number` becomes the file name when it is saved as a PDF there. */
export function printDocument(number: string, kind?: "invoice" | "quotation") {
  const title = document.title, root = document.documentElement;
  document.title = number;
  // On a repair job page the quotation is printed by default; this asks the print styles for the tax invoice instead.
  if (kind === "invoice") root.dataset.print = kind;
  window.print();
  delete root.dataset.print;
  document.title = title;
}

/** Print, and "Save as PDF" through the browser's print dialog; the PO number becomes the PDF's file name. */
export function PrintButtons({ number, document: kind }: { number: string; document?: "quotation" }) {
  function print(pdf: boolean) {
    if (pdf) alert("ในหน้าต่างพิมพ์ ช่อง \"ปลายทาง\" ให้เลือก \"บันทึกเป็น PDF\" แล้วกดบันทึก");
    printDocument(number, kind);
  }
  return <>
    <button className="button" type="button" onClick={() => print(false)}>{kind === "quotation" ? "พิมพ์ใบเสนอราคา" : "พิมพ์ใบสั่งซื้อ"}</button>
    <button className="ghost-button" type="button" onClick={() => print(true)}>ดาวน์โหลด PDF</button>
  </>;
}

/** Receive one line into stock, or cancel it. */
export function PoLineDecision({ po, position, quantity, unit, today }: { po: number; position: number; quantity: number; unit: string; today: string }) {
  const [error, action, pending] = useActionState(poLineAction, "");
  const [open, setOpen] = useState(false);
  if (!open) return <button className="ghost-button" type="button" onClick={() => setOpen(true)}>รับของ / ยกเลิก</button>;
  return <form action={action}>
    <input type="hidden" name="po" value={po} />
    <input type="hidden" name="position" value={position} />
    <label>วันที่รับ <input type="date" name="movedOn" defaultValue={today} /></label>
    <label>ผู้รับ <input name="handledBy" maxLength={200} list="dl-people" autoComplete="off" /></label>
    <button className="button" type="submit" name="decision" value="receive" disabled={pending}>รับเข้าสต็อก {quantity} {unit}</button>
    <button className="ghost-button quote-cancel" type="submit" name="decision" value="cancel" disabled={pending}>ยกเลิกรายการ</button>
    <button className="text-link" type="button" onClick={() => setOpen(false)}>ปิด</button>
    {error && <p className="repair-error" role="alert">{error}</p>}
  </form>;
}
