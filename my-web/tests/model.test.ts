import { describe, expect, it } from "vitest";
import { approvedStatus, cancelledStatus, notifyContacts, notifyKindFor, contactChannelProblem } from "@/app/admin/repairs/model";
import { waitingStatus } from "@/app/admin/repairs/permissions";
import { customerProgress, ipBucket, normalizeCode, parseJobNumber, publicOrigin, splitTrackingRef, trackUrl, trackingRef } from "@/app/track/tracking";

describe("tracking reference", () => {
  it("joins and splits the job number and code", () => {
    expect(trackingRef(12, "K7QX4P")).toBe("MLS-00012-K7QX4P");
    expect(splitTrackingRef("MLS-00012-K7QX4P")).toEqual({ job: "MLS00012", code: "K7QX4P" });
    expect(splitTrackingRef(" mls 12 k7qx4p ")).toEqual({ job: "mls12", code: "k7qx4p" });
  });

  it("reads job numbers typed in different ways", () => {
    for (const typed of ["MLS-00012", "mls12", "12", " 12 "]) expect(parseJobNumber(typed), typed).toBe(12);
    for (const typed of ["", "0", "MLS-", "12a", "-5"]) expect(parseJobNumber(typed), typed).toBeNull();
  });

  it("accepts only codes made of the unambiguous letters and digits", () => {
    expect(normalizeCode("k7q-x4p")).toBe("K7QX4P");
    expect(normalizeCode("K7QX4")).toBeNull();
    expect(normalizeCode("K7QX0P")).toBeNull(); // 0 is left out so it is not read as O
    expect(normalizeCode("K7QX1P")).toBeNull();
  });

  it("builds the QR link from the public address when one is set", () => {
    expect(publicOrigin("https://track.example.com/", "192.168.1.124:3000", null)).toBe("https://track.example.com");
    expect(publicOrigin(undefined, "192.168.1.124:3000", null)).toBe("http://192.168.1.124:3000");
    expect(publicOrigin(undefined, "example.com", null)).toBe("https://example.com");
    expect(trackUrl("https://x.test", 12, "K7QX4P")).toBe("https://x.test/track?job=MLS-00012&code=K7QX4P");
  });

  it("groups an IPv6 visitor by its /64 so changing the last part does not reset the lock", () => {
    expect(ipBucket("2001:db8:1:2:aaaa::1")).toBe(ipBucket("2001:db8:1:2:bbbb::9"));
    expect(ipBucket("2001:db8:1:2::1")).not.toBe(ipBucket("2001:db8:1:3::1"));
    expect(ipBucket("::ffff:10.0.0.5")).toBe("10.0.0.5");
  });
});

const progressOf = (statuses: string[]) => customerProgress(statuses.map(status => ({ status, at: "2026-12-15T03:00:00.000Z" })));

describe("customer progress", () => {
  it("follows the repair steps", () => {
    expect(progressOf(["รับเครื่องแล้ว"]).current).toBe(0);
    expect(progressOf(["รับเครื่องแล้ว", waitingStatus(1)]).current).toBe(1);
    expect(progressOf([waitingStatus(3)]).current).toBe(2); // The technician has not started yet.
    for (const status of ["กำลังซ่อม", "กำลังสอบเทียบ", "ส่งกลับแก้ไข"]) expect(progressOf([status]).current, status).toBe(3);
    for (const status of ["ทดสอบหลังซ่อม", "ผ่าน QC"]) expect(progressOf([status]).current, status).toBe(4);
    expect(progressOf(["ผ่าน QC", waitingStatus(4)]).current).toBe(5);
    expect(progressOf(["ปิดงานแล้ว"])).toMatchObject({ current: 8, done: true });
    expect(progressOf([waitingStatus(5)]).steps[6]).toBe("ส่งมอบ");
  });

  it("switches to the return steps once the customer cancels, but not after a later approval", () => {
    const cancelled = progressOf(["รออนุมัติราคา", cancelledStatus, waitingStatus(5)]);
    expect(cancelled.steps).toContain("ส่งคืนเครื่อง");
    expect(cancelled.current).toBe(3);
    expect(progressOf([cancelledStatus, approvedStatus, waitingStatus(2)]).steps).not.toContain("ส่งคืนเครื่อง");
  });
});

describe("telling the customer the job is done", () => {
  it("picks the channel the customer used at intake", () => {
    expect(notifyKindFor("โทรศัพท์")).toBe("บันทึกการโทรศัพท์");
    expect(notifyKindFor("มาที่บริษัท")).toBe("บันทึกการโทรศัพท์");
    expect(notifyKindFor("อีเมล")).toBe("บันทึกการแจ้งทางอีเมล");
    expect(notifyKindFor(undefined)).toBe("บันทึกการแจ้งทาง LINE");
  });

  it("shows the phone from the quotation first, otherwise from intake", () => {
    const quote = { phone: "", email: "" };
    expect(notifyContacts({ channel: "โทรศัพท์", detail: "081-234-5678", via: "" }, quote).phone).toBe("081-234-5678");
    expect(notifyContacts({ channel: "โทรศัพท์", detail: "081-234-5678", via: "" }, { ...quote, phone: "02-111-2222" }).phone).toBe("02-111-2222");
    expect(notifyContacts({ channel: "LINE", detail: "@mylab", via: "" }, quote)).toEqual({ phone: "", details: { "บันทึกการแจ้งทาง LINE": "@mylab" } });
    expect(notifyContacts(null, quote)).toEqual({ phone: "", details: {} });
  });

  it("checks the intake contact detail", () => {
    expect(contactChannelProblem("โทรศัพท์", "081-234-5678")).toBeNull();
    expect(contactChannelProblem("โทรศัพท์", "abc")).not.toBeNull();
    expect(contactChannelProblem("อีเมล", "a@b")).not.toBeNull();
    expect(contactChannelProblem("อื่น ๆ", "081-234-5678")).not.toBeNull(); // must name the channel
    expect(contactChannelProblem("อื่น ๆ", "081-234-5678", "Instagram")).toBeNull();
    expect(contactChannelProblem("แฟกซ์", "x")).not.toBeNull();
  });
});

describe("notify channel choices", () => {
  it("offers only the channel the customer used at intake", async () => {
    const { notifyOptions } = await import("@/app/admin/repairs/model");
    expect(notifyOptions({ channel: "LINE", detail: "@Lnwwave777", via: "" }).map(option => option.label)).toEqual(["LINE"]);
    expect(notifyOptions({ channel: "มาที่บริษัท", detail: "081-234-5678", via: "" }).map(option => option.label)).toEqual(["โทรศัพท์"]);
  });
  it("offers every channel for older jobs without an intake channel", async () => {
    const { notifyOptions, notifyChannels } = await import("@/app/admin/repairs/model");
    expect(notifyOptions(null)).toEqual(notifyChannels);
  });
});

describe("inspection fee on a cancelled job", () => {
  it("bills the same total as the quotation when some lines are without VAT", async () => {
    const { invoiceTotals, linesFromQuotation } = await import("@/app/admin/invoice/model");
    const { calculateQuote, emptyLine, newQuotation } = await import("@/app/admin/repairs/quotation");
    const line = (price: string, vatEnabled: boolean | undefined, more = {}) => ({ ...emptyLine(), description: "x", price, vatEnabled, ...more });
    const quote = { ...newQuotation("a", "b", "2026-12-15"), discount: "100.33" };
    for (const lines of [
      [line("1000", true), line("500", false)],
      [line("333.33", false, { quantity: "3", percent: "7.5" }), line("799.99", true, { quantity: "0", discount: "10" })],
      [line("1000", false)],
    ]) {
      const billed = linesFromQuotation({ ...quote, lines });
      expect(billed.map(l => l.vat)).toEqual(lines.map(l => l.vatEnabled));
      expect(invoiceTotals(billed, quote.discount)!.total).toBe(calculateQuote({ ...quote, lines })!.total);
    }
    // Older quotations set VAT once for the whole document.
    expect(linesFromQuotation({ ...quote, vatEnabled: false, lines: [line("1000", undefined)] })[0].vat).toBe(false);
    // Invoices issued before this choice existed charged VAT on every line, and must keep printing that.
    expect(invoiceTotals([{ description: "x", quantity: "1", unit: "งาน", price: "1000", discount: "" }], "")!.total).toBe(107000);
  });
  it("shows the customer's total with the same VAT as the invoice", async () => {
    const { feeWithVat } = await import("@/app/admin/repairs/quotation");
    const { invoiceTotals } = await import("@/app/admin/invoice/model");
    expect(feeWithVat("500")).toBe(53500);
    for (const price of ["0", "333.33", "1234.56"])
      expect(feeWithVat(price)).toBe(invoiceTotals([{ description: "ค่าตรวจเช็ค", quantity: "1", unit: "งาน", price, discount: "" }], "")!.total);
    for (const bad of ["", "-5", "1.234", "abc"]) expect(feeWithVat(bad)).toBe(null);
  });
  it("billing reads back the fee sales recorded", async () => {
    const { cancelNote, inspectionFeeFrom } = await import("@/app/admin/repairs/quotation");
    expect(inspectionFeeFrom(cancelNote("QT-1", 50000))).toBe("500.00");
    expect(inspectionFeeFrom(cancelNote("QT-1", 123456750) + "\nเหตุผล: คิดค่าตรวจเช็ค 9.00 บาท")).toBe("1234567.50");
    expect(inspectionFeeFrom(cancelNote("QT-1", null) + "\nเหตุผล: แพง")).toBe("0.00");
    expect(inspectionFeeFrom("ลูกค้ายกเลิกการซ่อม")).toBe("");
  });
});
