"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentOperator } from "../session";
import type { PoInput } from "./model";
import { cancelPoLine, createPurchaseOrder, receivePoLine } from "./store";

async function operator() {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  return actor;
}
const text = (value: unknown, max: number) => typeof value === "string" ? value.slice(0, max) : "";

export async function savePurchaseOrder(raw: PoInput, key: string): Promise<{error: string} | {id: number}> {
  const actor = await operator();
  if (!raw || !Array.isArray(raw.lines)) return {error: "ข้อมูลใบสั่งซื้อไม่ครบ"};
  if (typeof key !== "string" || !/^[0-9a-f-]{16,64}$/.test(key)) return {error: "กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง"};
  const input: PoInput = {
    supplier: text(raw.supplier, 400), attn: text(raw.attn, 400), phone: text(raw.phone, 400), fax: text(raw.fax, 400),
    reference: text(raw.reference, 400), deliveryDays: text(raw.deliveryDays, 10), creditDays: text(raw.creditDays, 10),
    discount: text(raw.discount, 20), note: text(raw.note, 1200),
    lines: raw.lines.slice(0, 60).map(line => ({code: text(line?.code, 100), quantity: text(line?.quantity, 10),
      price: text(line?.price, 20), discount: text(line?.discount, 20)})),
  };
  const result = await createPurchaseOrder(actor, input, key);
  if (typeof result === "string") return {error: result};
  revalidatePath("/admin");
  return result;
}

/** Receive or cancel one line of a purchase order. Returns "" on success, otherwise the Thai error. */
export async function poLineAction(_: string, form: FormData): Promise<string> {
  const actor = await operator();
  const po = Number(form.get("po")), position = Number(form.get("position"));
  if (!Number.isSafeInteger(po) || !Number.isSafeInteger(position) || position < 0) return "ไม่พบรายการสั่งซื้อ";
  const movedOn = text(form.get("movedOn"), 10);
  if (movedOn && !/^\d{4}-\d{2}-\d{2}$/.test(movedOn)) return "วันที่ไม่ถูกต้อง";
  const error = form.get("decision") === "cancel" ? await cancelPoLine(actor, po, position)
    : await receivePoLine(actor, po, position, movedOn, text(form.get("handledBy"), 200).trim());
  if (!error) revalidatePath("/admin");
  return error ?? "";
}
