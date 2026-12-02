export const statuses = ["รับเครื่องแล้ว", "กำลังตรวจอาการ", "รออนุมัติราคา", "รออะไหล่", "กำลังซ่อม", "ทดสอบหลังซ่อม", "พร้อมส่งคืน", "ส่งมอบแล้ว"] as const;
export const maxPhotos = 4;
export const maxPhotoBytes = 700_000;

export function jobNumber(id: number) {
  return `MLS-${String(id).padStart(5, "0")}`;
}
