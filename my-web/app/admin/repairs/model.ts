export const workflow = [
  { title: "รับแจ้งและตรวจรับ", role: "ฝ่ายบริการลูกค้า (Admin/CS) / ช่างเทคนิค", activity: "บันทึกรับเครื่อง ออกเลข Job และส่งงานให้ช่างเทคนิค", records: ["ใบรับซ่อม"], options: ["รับเครื่องแล้ว"] },
  { title: "ประเมินราคา", role: "ช่างเทคนิค / ฝ่ายขาย", activity: "วิเคราะห์อาการและจัดทำใบเสนอราคา", records: ["ใบเสนอราคา"], options: ["วิเคราะห์อาการแล้ว", "ประเมินเสร็จ ไม่มีค่าใช้จ่าย", "รออนุมัติราคา", "อนุมัติราคาแล้ว", "ลูกค้ายกเลิกซ่อม"] },
  { title: "จัดการอะไหล่", role: "ฝ่ายจัดซื้อ", activity: "ตรวจสต็อก เบิกอะไหล่ หรือสั่งซื้อเพิ่มเติม", records: ["ใบเบิกอะไหล่", "ใบสั่งซื้อ (PO)"], options: ["ตรวจสต็อก", "ขอจัดซื้ออะไหล่", "รออะไหล่", "ได้รับอะไหล่แล้ว", "เบิกอะไหล่แล้ว"] },
  { title: "ซ่อมและควบคุมคุณภาพ", role: "ช่างเทคนิค", activity: "ซ่อมแซม สอบเทียบ และตรวจความแม่นยำ", records: ["ใบตรวจสอบคุณภาพ (QC Checklist)"], options: ["กำลังซ่อม", "กำลังสอบเทียบ", "ทดสอบหลังซ่อม", "ผ่าน QC", "ส่งกลับแก้ไข"] },
  { title: "แจ้งซ่อมเสร็จ", role: "ฝ่ายบริการลูกค้า (Admin/CS)", activity: "สรุปงานซ่อมและติดต่อลูกค้าเพื่อนัดส่งมอบ", records: ["บันทึกการแจ้งทาง LINE", "บันทึกการโทรศัพท์"], options: ["พร้อมส่งคืน", "นัดส่งมอบแล้ว"] },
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
// Cost assessment: a charged job goes to a quotation; a free or warranty job goes straight to parts.
// Pressing "มีค่าใช้จ่าย" puts the job straight into waiting for the customer to confirm or cancel.
export const chargedStatus = "รออนุมัติราคา";
export const noChargeStatus = "ประเมินเสร็จ ไม่มีค่าใช้จ่าย";
export const partsStage = 2;
// Customer service records the delivery appointment (kept as the update's reference), then delivery confirms the hand-over.
export const appointedStatus = "นัดส่งมอบแล้ว";
export const deliveredStatus = "ส่งมอบแล้ว";
export const appointmentPrefix = "นัดส่งมอบวันที่ ";
// Wording shown to staff. The stored status keeps its original name, so older jobs and the rules keep working.
const statusLabels: Record<string, string> = { [appointedStatus]: "นัดหมายวันส่งมอบ" };
export const statusLabel = (status: string) => statusLabels[status] ?? status;
// Days a job may stay in each stage (by workflow index) before the dashboard counts it as late.
// A job with one day or less left is "near the limit". The closing stage has no limit.
export const stageLimitDays = [1, 3, 5, 5, 1, 2, 30];
export const maxPhotos = 4;
export const maxPhotoBytes = 700_000;

export function jobNumber(id: number) {
  return `MLS-${String(id).padStart(5, "0")}`;
}
