import { stageOf, workflow } from "./model";

export const roleNames = {
  cs: "บริการลูกค้า", technician: "ช่างเทคนิค", sales: "ฝ่ายขาย", purchasing: "จัดซื้อ",
  warehouse: "คลังสินค้า", qc: "ควบคุมคุณภาพ (QC)", delivery: "จัดส่ง / รับมอบ", finance: "บัญชีและการเงิน",
};
export type Role = keyof typeof roleNames;
export type Operator = { username: string; owner: boolean; roles: Role[] };

const rights: Record<string, Role[]> = {
  "รับเครื่องแล้ว": ["cs"], "ตรวจสภาพภายนอกแล้ว": ["cs"],
  "กำลังตรวจอาการ": ["technician"], "รออนุมัติราคา": ["sales"], "อนุมัติราคาแล้ว": ["sales"],
  "ตรวจสต็อก": ["warehouse"], "รออะไหล่": ["purchasing", "warehouse"], "เบิกอะไหล่แล้ว": ["warehouse"],
  "กำลังซ่อม": ["technician"], "กำลังสอบเทียบ": ["technician"], "ทดสอบหลังซ่อม": ["technician","qc"],
  "ผ่าน QC": ["qc"], "ส่งกลับแก้ไข": ["qc"], "พร้อมส่งคืน": ["cs"], "นัดส่งมอบแล้ว": ["cs"],
  "นัดรับเอง": ["delivery"], "จัดส่งทางขนส่ง": ["delivery"], "ส่งมอบแล้ว": ["delivery"],
  "ออกใบแจ้งหนี้แล้ว": ["finance"], "รอชำระเงิน": ["finance"], "รับชำระแล้ว": ["finance"], "ปิดงานแล้ว": ["finance"],
};
export const handoffAfter = ["ตรวจสภาพภายนอกแล้ว","อนุมัติราคาแล้ว","เบิกอะไหล่แล้ว","ผ่าน QC","นัดส่งมอบแล้ว","ส่งมอบแล้ว","รับชำระแล้ว"];
export const waitingStatus = (index: number) => "รอเริ่มขั้นตอน " + workflow[index].title;

export function canSet(actor: Operator, status: string) {
  return (rights[status] ?? []).some(role => actor.owner || actor.roles.includes(role));
}
export function canWork(actor: Operator, current: string) {
  if (actor.owner) return true;
  return current !== "ปิดงานแล้ว" && !!stageOf(current)?.options.some(status => canSet(actor,status));
}
export function allowedChange(actor: Operator, current: string | null, status: string) {
  if (!canSet(actor, status)) return false;
  if (!current) return stageOf(status) === workflow[0];
  return actor.owner || (current !== "ปิดงานแล้ว" && stageOf(current) === stageOf(status));
}
