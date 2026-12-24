import { describe, expect, it } from "vitest";
import { jpegPdf } from "@/app/admin/invoice/paper-pdf";

describe("invoice PDF file", () => {
  it("points every object and the table at the right byte", () => {
    const text = Buffer.from(jpegPdf(new Uint8Array([255, 216, 10, 0, 200, 255, 217]), 2, 3)).toString("latin1");
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe("xref");
    const offsets = [...text.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map(match => Number(match[1]));
    expect(offsets).toHaveLength(5);
    offsets.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj\n`)).toBe(true));
    expect(text).toContain("/Width 2 /Height 3");
  });
});
