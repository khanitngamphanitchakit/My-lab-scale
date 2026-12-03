"use server";

import sharp from "sharp";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAdmin } from "../session";
import { maxPhotoBytes, maxPhotos, stageOf, workflow } from "./model";
import { saveRepair } from "./store";

export async function recordRepair(form: FormData) {
  if (!await isAdmin()) redirect("/admin");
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
  if (!Number.isSafeInteger(job) || job < 0 || !Number.isSafeInteger(latest) || latest < 0 ||
      (job > 0 && !latest) || !/^[a-f0-9-]{36}$/i.test(key)) return { error: "กรุณาเปิดใบงานอีกครั้ง" };
  if (!job && (!customer || !equipment || customer.length > 150 || equipment.length > 150 || serial.length > 100)) {
    return { error: "กรุณาตรวจสอบชื่อลูกค้าและข้อมูลเครื่อง" };
  }
  if (!note || note.length > 3000 || !stage || (!job && stage !== workflow[0])) {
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
  const id = await saveRepair({ job, latest, customer, equipment, serial, status, note, key, photos, kind, reference });
  if (!id) return { error: "ใบงานนี้มีการอัปเดตจากอีกหน้าต่าง กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก" };
  revalidatePath("/admin");
  return { id };
}
