"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentOperator } from "../session";
import type { InvoiceInput } from "./model";
import { issueInvoice, skipInvoice } from "./store";

const text = (value: unknown, max: number) => typeof value === "string" ? value.slice(0, max) : "";

export async function saveInvoice(job: number, latest: number, key: string, raw: InvoiceInput): Promise<{error: string} | {ok: true}> {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  if (!Number.isSafeInteger(job) || !Number.isSafeInteger(latest) || !/^[0-9a-f]{16,64}$/.test(key)) return {error: "ข้อมูลใบงานไม่ถูกต้อง"};
  if (!raw || !Array.isArray(raw.lines)) return {error: "ข้อมูลใบกำกับภาษีไม่ครบ"};
  const input: InvoiceInput = {
    number: text(raw.number, 40), customer: text(raw.customer, 400), taxId: text(raw.taxId, 40), branch: text(raw.branch, 200),
    address: text(raw.address, 800), customerCode: text(raw.customerCode, 100), creditDays: text(raw.creditDays, 10),
    reference: text(raw.reference, 400), salesman: text(raw.salesman, 400), remark: text(raw.remark, 1200), discount: text(raw.discount, 20),
    lines: raw.lines.slice(0, 60).map(line => ({description: text(line?.description, 800), quantity: text(line?.quantity, 20),
      unit: text(line?.unit, 60), price: text(line?.price, 20), discount: text(line?.discount, 20), vat: line?.vat !== false})),
  };
  const error = await issueInvoice(actor, job, latest, key, input);
  if (error) return {error};
  revalidatePath("/admin");
  return {ok: true};
}

export async function sendToClosing(job: number, latest: number, key: string): Promise<{error: string} | {ok: true}> {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  if (!Number.isSafeInteger(job) || !Number.isSafeInteger(latest) || typeof key !== "string" || !/^[0-9a-f-]{16,64}$/.test(key)) return {error: "ข้อมูลใบงานไม่ถูกต้อง"};
  const error = await skipInvoice(actor, job, latest, key);
  if (error) return {error};
  revalidatePath("/admin");
  return {ok: true};
}
