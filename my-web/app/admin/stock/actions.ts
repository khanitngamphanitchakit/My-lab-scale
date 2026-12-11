"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentOperator } from "../session";
import { cleanPhoto } from "../repairs/photo-server";
import {
  adjustStock, canOrderParts, cancelOrder, createOrder, createPart, handleRequest, issueStock, receiveOrder, receiveStock, updatePart,
  type MoveInput, type PartFields,
} from "./store";

export type FormState = { ok: boolean; message: string; at?: number };

async function operator() {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  return actor;
}
const field = (form: FormData, name: string, max = 200) => String(form.get(name) ?? "").trim().slice(0, max);
const whole = (value: string) => /^\d+$/.test(value) ? Number(value) : NaN;
const isDate = (value: string) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value);
const serialList = (value: string) => value.split(/[\n,]+/).map(s => s.trim()).filter(Boolean).slice(0, 1000);
function jobOf(form: FormData) {
  const raw = field(form, "job").replace(/^0+/, "");
  if (!raw) return null;
  const n = whole(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : NaN;
}
function done(error: string | null | object, success: string): FormState {
  if (typeof error === "string") return {ok:false, message:error};
  revalidatePath("/admin");
  return {ok:true, message:success, at:Date.now()};
}

function moveInput(form: FormData): MoveInput | string {
  const quantity = whole(field(form, "quantity"));
  const job = jobOf(form);
  const movedOn = field(form, "movedOn", 10);
  const serials = [...form.getAll("serial").map(v => String(v).trim()).filter(Boolean), ...serialList(field(form, "serials", 20000))];
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) return "กรุณาระบุจำนวนเป็นเลขจำนวนเต็มที่มากกว่า 0";
  if (Number.isNaN(job)) return "เลข Job ไม่ถูกต้อง";
  if (!isDate(movedOn)) return "วันที่ไม่ถูกต้อง";
  return {
    code: field(form, "code"), quantity, serials, movedOn, handledBy: field(form, "handledBy"), party: field(form, "party"),
    poNumber: field(form, "poNumber"), sales: field(form, "sales"), jobId: job, note: field(form, "note", 1000),
    shownStock: whole(field(form, "shownStock")),
  };
}

export async function receiveAction(_: FormState, form: FormData): Promise<FormState> {
  const actor = await operator();
  const input = moveInput(form);
  if (typeof input === "string") return {ok:false, message:input};
  return done(await receiveStock(actor, input), `รับเข้าสต็อก ${input.quantity} ชิ้นแล้ว`);
}

export async function issueAction(_: FormState, form: FormData): Promise<FormState> {
  const actor = await operator();
  const input = moveInput(form);
  if (typeof input === "string") return {ok:false, message:input};
  if (!input.party && !input.jobId) return {ok:false, message:"ระบุชื่อลูกค้า/ผู้รับ หรือเลข Job ที่นำอะไหล่ไปใช้"};
  return done(await issueStock(actor, input), `เบิกออก ${input.quantity} ชิ้นและตัดสต็อกแล้ว`);
}

export async function adjustAction(_: FormState, form: FormData): Promise<FormState> {
  const actor = await operator();
  const counted = whole(field(form, "counted"));
  const note = field(form, "note", 1000);
  if (!Number.isSafeInteger(counted) || counted < 0) return {ok:false, message:"กรุณาระบุยอดที่นับได้จริง (0 ขึ้นไป)"};
  if (!note) return {ok:false, message:"กรุณาระบุเหตุผลการปรับยอด"};
  return done(await adjustStock(actor, field(form, "code"), counted, whole(field(form, "shownStock")), note), `ปรับยอดคงเหลือเป็น ${counted} แล้ว`);
}

function partFields(form: FormData): PartFields | string {
  const minStock = whole(field(form, "minStock") || "0");
  const costText = field(form, "unitCost").replace(/,/g, "");
  const cost = costText ? Number(costText) : null;
  const fields = {
    name: field(form, "name"), brand: field(form, "brand"), model: field(form, "model"), shelf: field(form, "shelf"),
    unit: field(form, "unit", 20) || "ชิ้น", minStock, unitCostSatang: cost == null ? null : Math.round(cost * 100),
  };
  if (!fields.name) return "กรุณาระบุชื่ออะไหล่";
  if (!Number.isSafeInteger(minStock) || minStock < 0) return "สต็อกขั้นต่ำต้องเป็นจำนวนเต็ม 0 ขึ้นไป";
  if (cost != null && (!Number.isFinite(cost) || cost < 0 || cost > 1e9)) return "ราคาทุนไม่ถูกต้อง";
  return fields;
}

/** The part photo is optional: an empty file field means "keep the photo as it is". */
async function optionalPhoto(form: FormData): Promise<Buffer | string | undefined> {
  const file = form.get("photo");
  if (!(file instanceof File) || !file.size) return undefined;
  return cleanPhoto(file);
}

// A new part: with stock on the shelf it opens the part's page; with none it opens a new purchase order for it.
export async function createPartAction(_: FormState, form: FormData): Promise<FormState> {
  const actor = await operator();
  const fields = partFields(form);
  if (typeof fields === "string") return {ok:false, message:fields};
  const onHand = whole(field(form, "onHand"));
  if (!Number.isSafeInteger(onHand) || onHand < 0 || onHand > 2147483647) return {ok:false, message:"กรุณาใส่จำนวนที่มีอยู่ตอนนี้เป็นจำนวนเต็ม 0 ขึ้นไป (ยังไม่มีให้ใส่ 0)"};
  const photo = await optionalPhoto(form);
  if (typeof photo === "string") return {ok:false, message:photo};
  const result = await createPart(actor, fields, photo, onHand);
  if (typeof result === "string") return {ok:false, message:result};
  revalidatePath("/admin");
  const code = encodeURIComponent(result.code);
  redirect(onHand === 0 && canOrderParts(actor) ? `/admin?view=stock&tab=orders&po=new&order=${code}` : `/admin?view=stock&part=${code}`);
}

export async function updatePartAction(_: FormState, form: FormData): Promise<FormState> {
  const actor = await operator();
  const fields = partFields(form);
  if (typeof fields === "string") return {ok:false, message:fields};
  const photo = await optionalPhoto(form);
  if (typeof photo === "string") return {ok:false, message:photo};
  return done(await updatePart(actor, field(form, "code"), fields, photo), photo ? "บันทึกข้อมูลและรูปอะไหล่แล้ว" : "บันทึกข้อมูลอะไหล่แล้ว");
}

export async function requestDecisionAction(_: FormState, form: FormData): Promise<FormState> {
  const actor = await operator();
  const decision = field(form, "decision") === "reject" ? "reject" : "issue";
  const serials = form.getAll("serial").map(v => String(v).trim()).filter(Boolean);
  const error = await handleRequest(actor, field(form, "key"), decision, serials, whole(field(form, "shownStock")), field(form, "note", 1000));
  return done(error, decision === "issue" ? "ตัดสต็อกตามคำขอแล้ว" : "ปฏิเสธคำขอแล้ว");
}

export async function createOrderAction(_: FormState, form: FormData): Promise<FormState> {
  const actor = await operator();
  const quantity = whole(field(form, "quantity"));
  const job = jobOf(form);
  const code = field(form, "code") || null;
  const input = {
    code, name: field(form, "name"), brand: field(form, "brand"), model: field(form, "model"), quantity,
    supplier: field(form, "supplier"), poNumber: field(form, "poNumber"), jobId: job, note: field(form, "note", 1000),
  };
  if (!code && !input.name) return {ok:false, message:"เลือกอะไหล่ที่มีในระบบ หรือกรอกชื่ออะไหล่ใหม่"};
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) return {ok:false, message:"กรุณาระบุจำนวนที่สั่งซื้อ"};
  if (Number.isNaN(job)) return {ok:false, message:"เลข Job ไม่ถูกต้อง"};
  return done(await createOrder(actor, input), "บันทึกใบสั่งซื้ออะไหล่แล้ว");
}

export async function orderDecisionAction(_: FormState, form: FormData): Promise<FormState> {
  const actor = await operator();
  const id = whole(field(form, "id"));
  if (!Number.isSafeInteger(id)) return {ok:false, message:"ไม่พบใบสั่งซื้อ"};
  if (field(form, "decision") === "cancel") return done(await cancelOrder(actor, id), "ยกเลิกใบสั่งซื้อแล้ว");
  const movedOn = field(form, "movedOn", 10);
  if (!isDate(movedOn)) return {ok:false, message:"วันที่ไม่ถูกต้อง"};
  const result = await receiveOrder(actor, id, serialList(field(form, "serials", 20000)), movedOn, field(form, "handledBy"), field(form, "poNumber"));
  return done(result, "รับของเข้าสต็อกแล้ว");
}
