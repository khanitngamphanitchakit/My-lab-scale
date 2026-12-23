import { beforeAll, describe, expect, it } from "vitest";
import { chargedStatus } from "@/app/admin/repairs/model";
import { analysisStatus } from "@/app/admin/repairs/findings";
import { depositRemark, emptyLine, newQuotation, parseQuotation, quotationProblem, quoteDeposit, receivedDeposit } from "@/app/admin/repairs/quotation";
import { jobQuotation, readJob, saveQuotation } from "@/app/admin/repairs/store";
import { advance, intake, team } from "./helpers";

const raw = (deposit?: string, depositMethod?: string) => JSON.stringify({ version: 0, quote: {
  ...newQuotation("ลูกค้า", "QT-1", "2026-12-23"), lines: [{ ...emptyLine(), description: "ซ่อม", price: "1000" }], deposit, depositMethod } });

describe("deposit in the quotation", () => {
  it("keeps cash and credit, and only cash is deducted from the bill", () => {
    const cash = quoteDeposit(parseQuotation(raw("500", "เงินสด"))!.quote);
    const credit = quoteDeposit(parseQuotation(raw("500.50", "เครดิต"))!.quote);
    expect(cash).toEqual({ amount_satang: 50000, method: "เงินสด" });
    expect(credit).toEqual({ amount_satang: 50050, method: "เครดิต" });
    expect(receivedDeposit(cash)).toBe(50000);
    expect(receivedDeposit(credit)).toBeNull();
  });
  it("is optional", () => {
    for (const [amount, method] of [[undefined, undefined], ["", "เงินสด"], ["0", "เครดิต"]]) {
      const quote = parseQuotation(raw(amount, method))!.quote;
      expect(quoteDeposit(quote)).toBeNull();
      expect(quote).not.toHaveProperty("depositMethod");
    }
  });
  it("refuses a deposit above the net total (1,070), another method, or no number", () => {
    expect(parseQuotation(raw("1070", "เงินสด"))).not.toBeNull();
    for (const [amount, method, text] of [["1070.01", "เงินสด", "ไม่เกินยอดสุทธิ"], ["100", "โอน", "เงินสดหรือเครดิต"], ["-5", "เงินสด", "ตัวเลข"]]) {
      expect(parseQuotation(raw(amount, method))).toBeNull();
      expect(quotationProblem(raw(amount, method))).toContain(text);
    }
  });
  it("prints what is left to pay, or what to give back", () => {
    expect(depositRemark(50000, 107000)).toContain("คงเหลือชำระ 570.00 บาท");
    expect(depositRemark(150000, 53500)).toContain("ต้องคืนเงินลูกค้า 965.00 บาท");
  });
});

describe("a saved deposit", () => {
  let people: Awaited<ReturnType<typeof team>>;
  beforeAll(async () => { people = await team(); });
  it("comes back with the job", async () => {
    const job = await intake(people.cs);
    await advance(people.tech, job, analysisStatus);
    await advance(people.sales, job, chargedStatus);
    const { version } = jobQuotation((await readJob(job))!);
    const data = parseQuotation(raw("300", "เครดิต"))!;
    expect(await saveQuotation(people.sales, job, { ...data, version })).toBeFalsy();
    expect(quoteDeposit(jobQuotation((await readJob(job))!).quote)).toEqual({ amount_satang: 30000, method: "เครดิต" });
  });
});
