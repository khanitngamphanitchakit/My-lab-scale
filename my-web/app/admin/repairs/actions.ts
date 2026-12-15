"use server";

import sharp from "sharp";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentOperator, isAdmin } from "../session";
import { contactChannelProblem, depositMethods, maxPhotoBytes, maxPhotos, stageOf, workflow } from "./model";
import { changeIntake, contactChannelsReady, contactViaReady, depositsReady, jobQuotation, readJob, saveRepair, saveCustomerReview, saveQuotation } from "./store";
import { calculateQuote, emptyQuoteText, parseQuotation, quotationProblem, quoteLabel } from "./quotation";
import { canDecideQuotation, canOpenJob, canRegenerateTracking } from "./permissions";
import { addRequestedPart, requestParts, type PartRequestLine } from "./parts-store";
import { cleanPhoto } from "./photo-server";
import { analysisStatus, parseFindings } from "./findings";
import { regenerateTrackingCode, safeTrackingCode } from "../../track/tracking-store";


export async function submitPartRequest(job: number, lines: PartRequestLine[]) {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  if (!Array.isArray(lines)) return "กรุณาเลือกอะไหล่";
  const clean = lines.map(line => ({code:String(line?.code ?? ""), quantity:Number(line?.quantity), shownStock:Number(line?.shownStock), key:String(line?.key ?? "")}));
  const error = await requestParts(actor, job, clean);
  revalidatePath("/admin");
  return error;
}

// A part the stock list does not have yet: added with its photo, then picked in the request line.
export async function addPartForRequest(form: FormData) {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const job = Number(field("job"));
  const fields = {name: field("name"), brand: field("brand"), model: field("model")};
  if (!Number.isSafeInteger(job) || job < 1) return {error: "กรุณาเปิดใบงานอีกครั้ง"};
  if (!fields.name || fields.name.length > 200 || fields.brand.length > 200 || fields.model.length > 200) return {error: "กรุณากรอกชื่ออะไหล่ (ไม่เกิน 200 ตัวอักษร)"};
  const photo = await cleanPhoto(form.get("photo"));
  if (typeof photo === "string") return {error: photo};
  const result = await addRequestedPart(actor, job, fields, photo);
  if (typeof result === "string") return {error: result};
  revalidatePath("/admin");
  return {part: result};
}

export async function previewQueueDecision(job: number, latest: number) {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  if (!Number.isSafeInteger(job) || job < 1) return {error:"ไม่มีสิทธิ์เปิดใบเสนอราคานี้"};
  const detail = await readJob(job);
  if (!detail || detail.job.latest !== latest || !canOpenJob(actor,detail.job.status) || !canDecideQuotation(actor,detail.job.status)) {
    return {error:"สถานะหรือสิทธิ์เปลี่ยนแล้ว กรุณาโหลดรายการใหม่"};
  }
  const {quote,version} = jobQuotation(detail);
  const earlier = detail.quoteRevisions.find(item => item.resume)?.quote;
  return {number:quoteLabel(quote), total:calculateQuote(quote)?.total ?? null, version, empty:!quote.lines.length,
    earlier:earlier ? {number:quoteLabel(earlier), total:calculateQuote(earlier)?.total ?? null} : null};
}

export async function recordQuotation(job: number, raw: string) {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  const data = typeof raw === "string" && parseQuotation(raw);
  if (!Number.isSafeInteger(job) || job < 1 || !data) return "กรุณาตรวจข้อมูลลูกค้า เลขที่ วันที่ รายการซ่อม และส่วนลด";
  const error = await saveQuotation(actor,job,data);
  if (!error) revalidatePath("/admin");
  return error;
}

export async function manageIntake(_previous: string, form: FormData): Promise<string> {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const job = Number(field("job")), latest = Number(field("latest")), version = Number(field("version"));
  const intent = field("intent");
  if (![job,latest].every(n => Number.isSafeInteger(n) && n > 0) || !field("version") ||
      !Number.isSafeInteger(version) || version < 0 || !["edit","delete"].includes(intent)) return "กรุณาเปิดใบงานอีกครั้ง";
  const edit = intent === "edit" ? {customer:field("customer"), equipment:field("equipment"), serial:field("serial"),
    note:field("note"), reference:field("reference")} : null;
  if (edit && (!edit.customer || edit.customer.length > 150 || !edit.equipment || edit.equipment.length > 150 ||
      edit.serial.length > 100 || !edit.note || edit.note.length > 3000 || edit.reference.length > 200)) return "กรุณาตรวจสอบข้อมูลรับเครื่อง";
  const error = await changeIntake(actor,job,latest,version,edit);
  if (error) return error;
  revalidatePath("/admin");
  if (!edit) redirect("/admin?queue=all");
  return "บันทึกข้อมูลรับเครื่องแล้ว";
}

// A leaked tracking code is replaced; customer service or the owner only.
export async function regenerateTracking(form: FormData) {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  if (!canRegenerateTracking(actor)) return {error: "ไม่มีสิทธิ์ออกรหัสติดตามใหม่"};
  const job = Number(form.get("job"));
  if (!Number.isSafeInteger(job) || job < 1) return {error: "กรุณาเปิดใบงานอีกครั้ง"};
  // Same rule as opening the job page: no replacing codes on jobs this account cannot see.
  const detail = await readJob(job);
  if (!detail || !canOpenJob(actor, detail.job.status)) return {error: "ไม่พบใบงานนี้ หรือไม่มีสิทธิ์เปิดใบงานนี้"};
  const code = await regenerateTrackingCode(job);
  if (!code) return {error: "ไม่พบใบงานนี้"};
  revalidatePath("/admin");
  return {error: null};
}

export async function recordCustomerReview(form: FormData) {
  if (!await isAdmin()) redirect("/admin");
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const job = Number(field("job")), source = Number(field("source")), version = Number(field("version"));
  const state = field("state"), status = field("status"), message = field("message");
  const next_step = field("next_step"), next_date = field("next_date");
  const photoIds = [...new Set(form.getAll("photo").map(Number))];
  if (![job,source].every(n => Number.isSafeInteger(n) && n > 0) || !Number.isSafeInteger(version) || version < 0 ||
      (state !== "draft" && state !== "approved") || !status || status.length > 120 ||
      message.length > 2000 || (state === "approved" && !message) || next_step.length > 500 ||
      photoIds.some(n => !Number.isSafeInteger(n) || n < 1)) return {error: "กรุณาตรวจสถานะ ข้อความ และรูปที่เลือก"};
  if (next_date) {
    const date = new Date(next_date + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next_date) || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0,10) !== next_date) return {error: "วันที่นัดหมายไม่ถูกต้อง"};
  }
  const error = await saveCustomerReview(job,source,version,{state,status,message,next_step,next_date,photoIds});
  if (error) return {error};
  revalidatePath("/admin");
  return {error: null};
}

export async function recordRepair(form: FormData) {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const job = Number(field("job"));
  const latest = Number(field("latest"));
  const customer = field("customer");
  const equipment = field("equipment");
  const serial = field("serial");
  const status = field("status");
  const stage = stageOf(status);
  const kind = field("kind");
  const reference = field("reference");
  const note = field("note");
  const key = field("key");
  const rawQuote = field("quotation");
  const decisionVersion = form.has("decisionVersion") ? Number(field("decisionVersion")) : undefined;
  if (decisionVersion !== undefined && (!Number.isSafeInteger(decisionVersion) || decisionVersion < 0)) return {error:"กรุณาเปิดใบเสนอราคาอีกครั้ง"};
  const quotation = rawQuote ? parseQuotation(rawQuote) : null;
  if (rawQuote && !quotation) return {error:quotationProblem(rawQuote)};
  const findings = parseFindings(field("findings"));
  if (!findings) return {error:"กรุณาตรวจรายการอะไหล่ที่ต้องเปลี่ยน (ชื่อไม่เกิน 300 ตัวอักษร จำนวนเป็นเลขเต็มตั้งแต่ 1)"};
  const contact = {recipient:field("recipient"),department:field("department"),address:field("address"),phone:field("phone"),email:field("email")};
  if (Object.values(contact).some(value => value.length > 3000)) return {error:"ข้อมูลติดต่อลูกค้ายาวเกินไป"};
  const amount = field("estimateAmount");
  let estimateSatang: number | null = null;
  if (amount) {
    if (!/^(?:\d{1,12}(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount)) {
      return { error: "กรุณากรอกจำนวนเงินเป็นบาท ตั้งแต่ 0 ถึง 999,999,999,999.99 และมีทศนิยมไม่เกิน 2 ตำแหน่ง" };
    }
    const [baht, fraction = ""] = amount.split(".");
    estimateSatang = Number(baht) * 100 + Number(fraction.padEnd(2, "0"));
  }
  if (!Number.isSafeInteger(job) || job < 0 || !Number.isSafeInteger(latest) || latest < 0 ||
      (job > 0 && !latest) || !/^[a-f0-9-]{36}$/i.test(key)) return { error: "กรุณาเปิดใบงานอีกครั้ง" };
  if (!job && (!customer || !equipment || customer.length > 150 || equipment.length > 150 || serial.length > 100)) {
    return { error: "กรุณาตรวจสอบชื่อลูกค้าและข้อมูลเครื่อง" };
  }
  // How the customer contacted us: required when the job is opened. Skipped until the table exists.
  const channel = field("contactChannel"), channelDetail = field("contactDetail"), channelVia = field("contactVia");
  if (job && (channel || channelDetail || channelVia)) return { error: "เลือกช่องทางติดต่อได้เฉพาะตอนรับเครื่อง" };
  const channelProblem = job ? null : contactChannelProblem(channel, channelDetail, channelVia);
  if (channelProblem) return { error: channelProblem };
  let contactChannel = !job && await contactChannelsReady() ? { channel, detail: channelDetail, via: channelVia } : null;
  // Until the via column exists, keep the channel name inside the detail so nothing is lost.
  if (contactChannel?.via && !await contactViaReady()) {
    contactChannel = { channel, detail: `${channelVia} · ${channelDetail}`, via: "" };
    if (contactChannel.detail.length > 200) return { error: "ข้อมูลช่องทางติดต่อยาวเกินไป" };
  }
  // Deposit for the inspection fee: optional, and only when the job is opened.
  const depositAmount = field("depositAmount");
  let deposit: { amount_satang: number; method: string } | null = null;
  if (depositAmount) {
    if (job) return { error: "บันทึกมัดจำได้เฉพาะตอนรับเครื่อง" };
    if (!/^(?:\d{1,12}(?:\.\d{0,2})?|\.\d{1,2})$/.test(depositAmount)) return { error: "กรุณากรอกมัดจำเป็นจำนวนเงินบาท ทศนิยมไม่เกิน 2 ตำแหน่ง" };
    const [baht, fraction = ""] = depositAmount.split(".");
    const amount_satang = Number(baht) * 100 + Number(fraction.padEnd(2, "0"));
    const method = field("depositMethod");
    if (amount_satang > 0) {
      if (!depositMethods.includes(method)) return { error: "กรุณาเลือกวิธีชำระมัดจำ" };
      if (!await depositsReady()) return { error: "ระบบยังไม่เปิดใช้การบันทึกมัดจำ (ยังไม่ได้อัปเดตฐานข้อมูล) กรุณาเว้นช่องมัดจำว่างไว้ก่อน" };
      deposit = { amount_satang, method };
    }
  }
  // The note is required when the job is opened, for the analysis, and as the reason for a correction; elsewhere it is optional.
  if (((!job || status === analysisStatus || field("correction") === "1") && !note) || note.length > 3000 || !stage || (!job && stage !== workflow[0])) {
    return { error: "กรุณาเลือกสถานะและกรอกรายละเอียดไม่เกิน 3,000 ตัวอักษร" };
  }
  if (reference && (!stage.records.includes(kind) || reference.length > 200)) {
    return { error: "กรุณาตรวจประเภทและรายละเอียดอ้างอิงของขั้นตอนนี้" };
  }
  const files = form.getAll("photos");
  if (files.length > maxPhotos) return { error: "แนบได้ไม่เกิน 4 รูปต่อบันทึก" };
  const photos: Buffer[] = [];
  for (const file of files) {
    if (!(file instanceof File) || file.size > maxPhotoBytes || !file.size) return { error: "ขนาดรูปภาพไม่ถูกต้อง" };
    try {
      const image = sharp(Buffer.from(await file.arrayBuffer()), {limitInputPixels: 16_000_000});
      if ((await image.metadata()).format !== "jpeg") return { error: "รูปภาพไม่ใช่ JPEG ที่อ่านได้" };
      photos.push(await image.rotate().resize({width: 1600, height: 1600, fit: "inside", withoutEnlargement: true}).jpeg({quality: 84}).toBuffer());
    } catch {
      return { error: "อ่านรูปภาพไม่ได้ กรุณาเลือกรูปอีกครั้ง" };
    }
  }
  const id = await saveRepair({ job, latest, customer, equipment, serial, status, note, key, photos, kind, reference, estimateSatang, quotation, decisionVersion, contact, findings, deposit, contactChannel, keepEarlier:field("keepEarlier") === "1" },actor,field("handoff") === "on",field("correction") === "1");
  if (id === "forbidden") return {error:"บัญชีนี้ไม่มีสิทธิ์บันทึกสถานะหรือส่งต่อใบงานในขั้นตอนนี้"};
  if (id === "emptyQuote") return {error:emptyQuoteText};
  if (!id) return { error: "ใบงานนี้มีการอัปเดตจากอีกหน้าต่าง กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก" };
  // Outside the job's transaction: a tracking problem must never stop taking in an instrument.
  if (!job) await safeTrackingCode(id);
  revalidatePath("/admin");
  return { id };
}
