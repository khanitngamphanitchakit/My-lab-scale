export const workflow = [
  { title: "รับแจ้งและตรวจรับ", role: "ฝ่ายบริการลูกค้า (Admin/CS) / ช่างเทคนิค", activity: "บันทึกรับเครื่อง ออกเลข Job และส่งงานให้ช่างเทคนิค", records: ["ใบรับซ่อม"], options: ["รับเครื่องแล้ว"] },
  { title: "ประเมินราคา", role: "ช่างเทคนิค / ฝ่ายขาย", activity: "วิเคราะห์อาการและจัดทำใบเสนอราคา", records: ["ใบเสนอราคา"], options: ["วิเคราะห์อาการแล้ว", "ประเมินเสร็จ ไม่มีค่าใช้จ่าย", "รออนุมัติราคา", "อนุมัติราคาแล้ว", "ลูกค้ายกเลิกซ่อม"] },
  { title: "จัดการอะไหล่", role: "ฝ่ายจัดซื้อ", activity: "ตรวจสต็อก เบิกอะไหล่ หรือสั่งซื้อเพิ่มเติม", records: ["ใบเบิกอะไหล่", "ใบสั่งซื้อ (PO)"], options: ["ตรวจสต็อก", "ขอจัดซื้ออะไหล่", "รออะไหล่", "ได้รับอะไหล่แล้ว", "เบิกอะไหล่แล้ว"] },
  { title: "ซ่อมและควบคุมคุณภาพ", role: "ช่างเทคนิค", activity: "ซ่อมแซม สอบเทียบ และตรวจความแม่นยำ", records: ["ใบตรวจสอบคุณภาพ (QC Checklist)"], options: ["กำลังซ่อม", "กำลังสอบเทียบ", "ทดสอบหลังซ่อม", "ผ่าน QC", "ส่งกลับแก้ไข"] },
  { title: "แจ้งซ่อมเสร็จ", role: "ฝ่ายบริการลูกค้า (Admin/CS)", activity: "สรุปงานซ่อมและติดต่อลูกค้าเพื่อนัดส่งมอบ", records: ["บันทึกการแจ้งทาง LINE", "บันทึกการโทรศัพท์", "บันทึกการแจ้งทางอีเมล", "บันทึกการแจ้งทาง Facebook", "บันทึกการแจ้งทางช่องทางอื่น"], options: ["พร้อมส่งคืน", "นัดส่งมอบแล้ว"] },
  { title: "ส่งมอบเครื่อง", role: "ฝ่ายจัดส่ง / เจ้าหน้าที่รับมอบ", activity: "ส่งเครื่องคืนให้ลูกค้าหรือให้ลูกค้ารับด้วยตนเอง", records: ["ใบส่งของ", "ใบตรวจรับ"], options: ["นัดรับเอง", "จัดส่งทางขนส่ง", "ส่งมอบแล้ว"] },
  { title: "วางบิล / ชำระเงิน", role: "ฝ่ายบัญชีและการเงิน", activity: "ออกใบแจ้งหนี้ วางบิล และบันทึกการรับชำระ", records: ["ใบแจ้งหนี้", "ใบวางบิล", "ใบเสร็จรับเงิน"], options: ["ออกใบแจ้งหนี้แล้ว", "รอชำระเงิน", "รับชำระแล้ว"] },
  { title: "ปิดงาน", role: "ฝ่ายบัญชี / Admin", activity: "ตรวจสอบยอดชำระครบถ้วนและบันทึกปิดใบงาน", records: ["บันทึกปิดงาน"], options: ["ปิดงานแล้ว"] },
];

export function stageOf(status: string) {
  if (status === "ตรวจสภาพภายนอกแล้ว") return workflow[0]; // Historical intake records.
  if (status === "กำลังตรวจอาการ") return workflow[1]; // Older jobs may still be under inspection.
  return workflow.find(stage => stage.options.includes(status) || status === "รอเริ่มขั้นตอน " + stage.title);
}
// Declining the quotation skips repair and bills only the inspection fee.
export const approvedStatus = "อนุมัติราคาแล้ว";
export const cancelledStatus = "ลูกค้ายกเลิกซ่อม";
export const billingStage = 6;
/** A cancelled job goes here first to return the instrument, then to billing for the inspection fee. */
export const returnStage = 5;
/** How a check-in deposit was paid (matches the check in the repair_deposits table). */
export const depositMethods = ["เงินสด", "โอน"];
/** How the customer contacted us about the job (matches the check in the repair_contact_channels table). */
export const contactChannels = ["โทรศัพท์", "อีเมล", "LINE", "Facebook", "มาที่บริษัท", "อื่น ๆ"];
/** The box shown for each channel's detail, so staff can contact the customer again. */
export const contactDetailFields: Record<string, { label: string; type: "tel" | "email" | "text"; placeholder: string }> = {
  "โทรศัพท์": { label: "เบอร์โทรศัพท์", type: "tel", placeholder: "เช่น 081-234-5678" },
  "อีเมล": { label: "อีเมล", type: "email", placeholder: "เช่น name@company.com" },
  "LINE": { label: "LINE ID หรือชื่อ LINE", type: "text", placeholder: "เช่น @mylabscale" },
  "Facebook": { label: "ชื่อหรือลิงก์ Facebook", type: "text", placeholder: "เช่น ชื่อเพจหรือ facebook.com/…" },
  "มาที่บริษัท": { label: "เบอร์โทรหรือช่องทางติดต่อกลับ", type: "text", placeholder: "เช่น 081-234-5678 หรือ LINE @mylab" },
  "อื่น ๆ": { label: "เบอร์โทรหรือช่องทางติดต่อกลับ", type: "text", placeholder: "เช่น 081-234-5678 หรือ LINE @mylab" },
};
/** How customer service told the customer the job is done (stage 5 records), labelled by channel. */
export const notifyChannels = [
  { label: "โทรศัพท์", kind: "บันทึกการโทรศัพท์" },
  { label: "LINE", kind: "บันทึกการแจ้งทาง LINE" },
  { label: "อีเมล", kind: "บันทึกการแจ้งทางอีเมล" },
  { label: "Facebook", kind: "บันทึกการแจ้งทาง Facebook" },
  { label: "ช่องทางอื่น", kind: "บันทึกการแจ้งทางช่องทางอื่น" },
];
const notifyKindByIntake: Record<string, string> = {
  "โทรศัพท์": "บันทึกการโทรศัพท์", "มาที่บริษัท": "บันทึกการโทรศัพท์", "LINE": "บันทึกการแจ้งทาง LINE",
  "อีเมล": "บันทึกการแจ้งทางอีเมล", "Facebook": "บันทึกการแจ้งทาง Facebook", "อื่น ๆ": "บันทึกการแจ้งทางช่องทางอื่น",
};
/** The notify option matching how the customer contacted us at intake; LINE for older jobs without one. */
export function notifyKindFor(intakeChannel: string | undefined): string {
  return (intakeChannel && notifyKindByIntake[intakeChannel]) || "บันทึกการแจ้งทาง LINE";
}
/** The notify choices: only the channel the customer used at intake (owner's call 2026-12-14); every channel for older jobs without one. */
export function notifyOptions(intake: ContactChannel | null) {
  return intake ? notifyChannels.filter(option => option.kind === notifyKindFor(intake.channel)) : notifyChannels;
}
const phoneLike = /^\+?[\d\s()-]{9,20}$/;
/**
 * Contact details for the notify step: the phone to show (quotation first, else intake),
 * and the detail to show on each channel option, keyed by its record kind.
 */
export function notifyContacts(intake: ContactChannel | null, quote: { phone: string; email: string }) {
  const intakePhone = intake && phoneLike.test(intake.detail) ? intake.detail : "";
  const phone = quote.phone || intakePhone;
  const details: Record<string, string> = {};
  if (phone) details["บันทึกการโทรศัพท์"] = phone;
  const email = quote.email || (intake?.channel === "อีเมล" ? intake.detail : "");
  if (email) details["บันทึกการแจ้งทางอีเมล"] = email;
  if (intake?.detail && ["LINE", "Facebook", "อื่น ๆ"].includes(intake.channel)) details[notifyKindFor(intake.channel)] = intake.detail;
  return { phone, details };
}
/** The channel whose name staff type themselves, in a second box. */
export const otherChannel = "อื่น ๆ";
/** What is wrong with a channel and its detail, in Thai, or null when it can be saved. */
export function contactChannelProblem(channel: string, detail: string, via = ""): string | null {
  if (!contactChannels.includes(channel)) return "กรุณาเลือกช่องทางที่ลูกค้าติดต่อมา";
  if (channel === otherChannel && !via) return "กรุณาระบุช่องทางที่ลูกค้าติดต่อมา";
  if (channel !== otherChannel && via) return "ระบุช่องทางได้เฉพาะเมื่อเลือก อื่น ๆ";
  if (via.length > 100) return "ชื่อช่องทางยาวเกินไป";
  const box = contactDetailFields[channel];
  if (!box) return detail ? "ช่องทางนี้ไม่ต้องกรอกข้อมูลติดต่อ" : null;
  if (!detail) return `กรุณากรอก${box.label}`;
  if (detail.length > 200) return `${box.label}ยาวเกินไป`;
  if (box.type === "tel" && !/^\+?[\d\s()-]{9,20}$/.test(detail)) return "กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง";
  if (box.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(detail)) return "กรุณากรอกอีเมลให้ถูกต้อง";
  return null;
}
export type ContactChannel = { channel: string; detail: string; via: string };
// Cost assessment: a charged job goes to a quotation; a free or warranty job goes straight to parts.
// Pressing "มีค่าใช้จ่าย" puts the job straight into waiting for the customer to confirm or cancel.
export const chargedStatus = "รออนุมัติราคา";
export const noChargeStatus = "ประเมินเสร็จ ไม่มีค่าใช้จ่าย";
export const partsStage = 2;
/** Reference kind on the approval recorded when the customer turns down an extra cost and keeps the earlier quotation.
 * Such an approval does not allow another part request. */
export const keptQuoteKind = "ใช้ใบเสนอราคาเดิม";
/** Reference kind on a step back to the parts step that allows one more part request. */
export const partsAgainKind = "ขอเบิกอะไหล่ใหม่";
/** Who closed the open part requests of a job the customer cancelled. */
export const cancelledByCustomer = "ลูกค้ายกเลิกการซ่อม";
// Customer service records the delivery appointment (kept as the update's reference), then delivery confirms the hand-over.
export const appointedStatus = "นัดส่งมอบแล้ว";
export const deliveredStatus = "ส่งมอบแล้ว";
/** The repair itself is done and the technician is checking the instrument. */
export const inspectingStatus = "ทดสอบหลังซ่อม";
/** How the instrument reached the customer. Only a delivery by our own staff has a sender. */
export const deliveryMethods = [
  { id: "self", title: "ส่งเอง", hint: "เจ้าหน้าที่นำไปส่งให้ลูกค้า ต้องระบุชื่อผู้ส่ง" },
  { id: "pickup", title: "ลูกค้ามารับเอง", hint: "ลูกค้ามารับเครื่องที่บริษัท" },
  { id: "carrier", title: "ส่งทางขนส่ง", hint: "ส่งผ่านบริษัทขนส่ง ต้องระบุเลขพัสดุ" },
] as const;
export type DeliveryMethod = (typeof deliveryMethods)[number]["id"];
const senderMark = " · ส่งเอง · ผู้ส่ง ";
/** The note of a hand-over. Its first line carries the sender, which the customer's page reads back; staff remarks go below it. */
export function deliveryNote(verb: string, method: DeliveryMethod, sender: string, remark: string) {
  const name = sender.replace(/\s+/g, " ").trim();
  const label = deliveryMethods.find(option => option.id === method)!.title;
  return `${verb}แล้ว` + (method === "self" ? senderMark + name : ` · ${label}`) + (remark ? `\n${remark}` : "");
}
/** The sender in a hand-over note, or null. Reads only the first line, so remarks never reach the customer. */
export function senderFrom(note: string): string | null {
  return /^(?:ส่งมอบเครื่อง|ส่งคืนเครื่อง)แล้ว · ส่งเอง · ผู้ส่ง (.{1,100})$/.exec(note.split("\n")[0].trim())?.[1] ?? null;
}
export const appointmentPrefix = "นัดส่งมอบวันที่ ";
// Wording shown to staff. The stored status keeps its original name, so older jobs and the rules keep working.
const statusLabels: Record<string, string> = { [appointedStatus]: "นัดหมายวันส่งมอบ", [inspectingStatus]: "กำลังตรวจ QC" };
export const statusLabel = (status: string) => statusLabels[status] ?? status;
// Days a job may stay in each stage (by workflow index) before the dashboard counts it as late.
// A job with one day or less left is "near the limit". The closing stage has no limit.
export const stageLimitDays = [1, 3, 5, 5, 1, 2, 30];
export const maxPhotos = 4;
export const maxPhotoBytes = 700_000;

export function jobNumber(id: number) {
  return `MLS-${String(id).padStart(5, "0")}`;
}
