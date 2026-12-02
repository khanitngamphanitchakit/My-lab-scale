import { maxPhotoBytes } from "./model";

export function drawPhoto(canvas: HTMLCanvasElement, source: CanvasImageSource, width: number, height: number) {
  if (!width || !height) throw new Error("Empty image");
  const scale = Math.min(1, 1500 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
}

export async function encodePhoto(canvas: HTMLCanvasElement) {
  for (const quality of [0.84, 0.68, 0.48]) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= maxPhotoBytes) return new File([blob], "repair.jpg", { type: "image/jpeg" });
  }
  throw new Error("Image too large");
}

export async function preparePhoto(file: File) {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    drawPhoto(canvas, image, image.naturalWidth, image.naturalHeight);
    return await encodePhoto(canvas);
  } finally {
    URL.revokeObjectURL(source);
  }
}
