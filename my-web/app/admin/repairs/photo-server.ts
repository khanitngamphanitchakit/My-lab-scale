import "server-only";
import sharp from "sharp";
import { maxPhotoBytes } from "./model";

/** One JPEG photo, re-encoded the same way as the repair photos. */
export async function cleanPhoto(file: FormDataEntryValue | null): Promise<Buffer | string> {
  if (!(file instanceof File) || !file.size || file.size > maxPhotoBytes) return "กรุณาถ่ายรูปอะไหล่ 1 รูป";
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), {limitInputPixels: 16_000_000});
    if ((await image.metadata()).format !== "jpeg") return "รูปภาพไม่ใช่ JPEG ที่อ่านได้";
    return await image.rotate().resize({width: 1600, height: 1600, fit: "inside", withoutEnlargement: true}).jpeg({quality: 84}).toBuffer();
  } catch { return "อ่านรูปภาพไม่ได้ กรุณาถ่ายรูปอีกครั้ง"; }
}
