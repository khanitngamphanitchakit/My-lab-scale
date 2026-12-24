import { toCanvas } from "html-to-image";

/** A one-page A4 PDF holding a single JPEG that fills the page. */
export function jpegPdf(jpeg: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [], offsets: number[] = [];
  let size = 0;
  const add = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    parts.push(bytes);
    size += bytes.length;
  };
  const object = (body: string, stream?: Uint8Array) => {
    offsets.push(size);
    add(`${offsets.length} 0 obj\n${body}\n`);
    if (stream) { add("stream\n"); add(stream); add("\nendstream\n"); }
    add("endobj\n");
  };
  const draw = encoder.encode("q 595.28 0 0 841.89 0 0 cm /Paper Do Q");
  add("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Paper 4 0 R >> >> /Contents 5 0 R >>");
  object(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  object(`<< /Length ${draw.length} >>`, draw);
  const start = size;
  add(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n` + offsets.map(at => `${String(at).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  const file = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { file.set(part, at); at += part.length; }
  return file;
}

/** Saves the issued tax invoice on this page as a PDF file. The browser draws the paper, so Thai letters look exactly as printed. */
export async function downloadInvoicePdf(number: string) {
  const paper = document.querySelector<HTMLElement>("#invoice .iv-paper");
  if (!paper) throw new Error("Invoice paper not found");
  // A full-size A4 copy outside the screen: the paper on the page may be folded away, or narrower on a phone.
  const stage = document.createElement("div");
  stage.className = "po-preview iv-pdf";
  stage.setAttribute("aria-hidden", "true");
  const sheet = paper.cloneNode(true) as HTMLElement;
  stage.append(sheet);
  document.body.append(stage);
  try {
    await Promise.all([...sheet.querySelectorAll("img")].map(image => image.decode()));
    const canvas = await toCanvas(sheet, { pixelRatio: 3, backgroundColor: "#ffffff", skipFonts: true });
    const jpeg = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Cannot draw the invoice")), "image/jpeg", 0.93));
    const pdf = jpegPdf(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height);
    const url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${number}.pdf`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } finally { stage.remove(); }
}
