"use client";

import { useActionState, useState } from "react";
import { poLineAction } from "./actions";

export function PrintButton() {
  return <button className="ghost-button" type="button" onClick={() => window.print()}>พิมพ์ใบสั่งซื้อ</button>;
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
