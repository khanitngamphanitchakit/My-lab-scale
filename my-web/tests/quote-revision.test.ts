import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { approvedStatus, cancelledByCustomer, cancelledStatus, chargedStatus, keptQuoteKind } from "@/app/admin/repairs/model";
import { analysisStatus } from "@/app/admin/repairs/findings";
import { waitingStatus } from "@/app/admin/repairs/permissions";
import { readJobParts, requestParts } from "@/app/admin/repairs/parts-store";
import { calculateQuote, emptyLine, parseQuotation, quoteLabel, type Quotation } from "@/app/admin/repairs/quotation";
import { listJobs, readJob, repairDatabase, saveQuotation, saveRepair } from "@/app/admin/repairs/store";
import { handleRequest } from "@/app/admin/stock/store";
import { advance, history, intake, jobState, owner, priceQuotation, record, refused, team } from "./helpers";

let people: Awaited<ReturnType<typeof team>>;
beforeAll(async () => {
  people = await team();
  const db = await repairDatabase();
  for (const code of ["P-1", "P-2"]) {
    await db.execute({ sql: "INSERT INTO part_stock(code,name,on_hand,updated_at) VALUES (?,?,100,'2026-12-15')", args: [code, code] });
  }
});

const reason = { note: "พบอะไหล่เพิ่ม\nเหตุผล: โหลดเซลล์เสีย" };
const detailOf = async (job: number) => (await readJob(job))!;
const totalOf = (quote: Quotation) => calculateQuote(quote)!.total;

async function approvedJob() {
  const { cs, tech, sales } = people;
  const job = await intake(cs);
  await advance(tech, job, analysisStatus);
  await advance(sales, job, chargedStatus);
  await priceQuotation(sales, job);
  await advance(sales, job, approvedStatus);
  return job;
}

async function request(job: number, code: string) {
  const shownStock = Number((await (await repairDatabase()).execute({ sql: "SELECT on_hand FROM part_stock WHERE code=?", args: [code] })).rows[0].on_hand);
  return requestParts(people.tech, job, [{ code, quantity: 1, shownStock, key: randomUUID() }]);
}

/** Purchasing issues every open request of the job. */
async function issueAll(job: number) {
  const { rows } = await (await repairDatabase()).execute({
    sql: "SELECT r.request_key,s.on_hand FROM part_requests r JOIN part_stock s ON s.code=r.part_code WHERE r.job_id=? AND r.status='pending'", args: [job] });
  for (const row of rows) expect(await handleRequest(people.buyer, String(row.request_key), "issue", [], Number(row.on_hand), "")).toBe(null);
}

/** An approved job whose first part is issued and whose repair has begun. */
async function repairing() {
  const job = await approvedJob();
  expect(await request(job, "P-1")).toBe(null);
  await issueAll(job);
  await advance(people.tech, job, "กำลังซ่อม");
  return job;
}

/** Adds a line to the open revision, the way the quotation editor does. */
async function addLine(job: number, price: string) {
  const { quotation } = await detailOf(job);
  const quote = { ...quotation!.quote, lines: [...quotation!.quote.lines, { ...emptyLine(), description: "โหลดเซลล์", price }] };
  return saveQuotation(people.sales, job, { version: quotation!.version, quote });
}

async function answer(job: number, extra: { keepEarlier?: boolean; decisionVersion?: number }, actor = people.sales) {
  const { latest } = await jobState(job);
  return saveRepair({ job, latest, customer: "", equipment: "", serial: "", status: approvedStatus, note: "", key: randomUUID(),
    photos: [], kind: "", reference: "", ...extra }, actor, false, false);
}

describe("an approved quotation", () => {
  it("is locked until a revision is started", async () => {
    const job = await approvedJob();
    const before = await detailOf(job);
    expect(await addLine(job, "500.00")).toContain("แก้ไขโดยตรงไม่ได้");
    const changed = { version: before.quotation!.version, quote: { ...before.quotation!.quote, notes: "x" } };
    const { latest } = await jobState(job);
    expect(await saveRepair({ job, latest, customer: "", equipment: "", serial: "", status: "ตรวจสต็อก", note: "", key: randomUUID(),
      photos: [], kind: "", reference: "", quotation: changed }, owner, false, false)).toBe("forbidden");
    expect((await detailOf(job)).quotation).toEqual(before.quotation);
  });

  it("can be sent back by the technician, sales or the admin, with a reason, until QC passes", async () => {
    const { cs, buyer, delivery, finance, manager, tech, sales } = people;
    const job = await repairing();
    for (const other of [cs, buyer, delivery, finance, manager]) await refused(other, job, chargedStatus, reason);
    await refused(tech, job, chargedStatus, { note: "  " });
    for (const actor of [tech, sales, owner]) {
      const open = await repairing();
      expect((await advance(actor, open, chargedStatus, reason)).status).toBe(chargedStatus);
    }
    await advance(tech, job, "ทดสอบหลังซ่อม");
    await advance(tech, job, "ผ่าน QC");
    await refused(tech, job, chargedStatus, reason);
  });
});

describe("a revision the customer accepts", () => {
  it("keeps the number and the old version, and allows one more part request", async () => {
    const { tech, sales } = people;
    const job = await repairing();
    const first = (await detailOf(job)).quotation!.quote;
    expect(await request(job, "P-2")).toContain("ส่งซ้ำไม่ได้");
    await advance(tech, job, chargedStatus, reason);

    const open = await detailOf(job);
    expect(open.quotation!.quote.lines).toEqual(first.lines);
    expect(quoteLabel(open.quotation!.quote)).toBe(`${first.number} แก้ไขครั้งที่ 1`);
    expect(open.quoteRevisions).toMatchObject([{ revision: 0, state: "approved", resume: "กำลังซ่อม", quote: first }]);
    // No work and no parts while the customer decides.
    await refused(tech, job, "ผ่าน QC");
    expect(await request(job, "P-2")).toContain("ขอเบิกได้เฉพาะ");

    expect(await addLine(job, "500.00")).toBe(null);
    expect((await advance(sales, job, approvedStatus)).status).toBe(waitingStatus(2));
    const done = await detailOf(job);
    expect(totalOf(done.quotation!.quote)).toBe(totalOf(first) + 53500); // 500 plus VAT, which new lines carry
    expect(done.quoteRevisions).toMatchObject([{ revision: 0, resume: null }]);
    expect(await addLine(job, "1.00")).toContain("แก้ไขโดยตรงไม่ได้");

    expect(await request(job, "P-2")).toBe(null);
    expect(await request(job, "P-1")).toContain("ส่งซ้ำไม่ได้");
    await issueAll(job);
    expect((await jobState(job)).status).toBe(waitingStatus(3));
  });

  it("counts up with every revision", async () => {
    const { tech, sales } = people;
    const job = await repairing();
    for (const n of [1, 2]) {
      await advance(tech, job, chargedStatus, reason);
      expect((await detailOf(job)).quotation!.quote.revision).toBe(n);
      expect(await addLine(job, "100.00")).toBe(null);
      await advance(sales, job, approvedStatus);
      expect(await request(job, "P-2")).toBe(null);
      await issueAll(job);
      await advance(tech, job, "กำลังซ่อม");
    }
    expect((await detailOf(job)).quoteRevisions.map(item => [item.revision, item.state, item.quote.lines.length]))
      .toEqual([[1, "approved", 2], [0, "approved", 1]]);
  });

  it("does not let the browser choose the revision or change the number", async () => {
    const job = await repairing();
    await advance(people.tech, job, chargedStatus, reason);
    const { quotation } = await detailOf(job);
    expect(await saveQuotation(people.sales, job, { version: quotation!.version, quote: { ...quotation!.quote, revision: 9, number: "QT-OTHER" } })).toBe(null);
    expect((await detailOf(job)).quotation!.quote).toMatchObject({ revision: 1, number: quotation!.quote.number });
  });
});

describe("a revision the customer turns down", () => {
  it("puts the approved quotation back and carries on where the job was, without another part request", async () => {
    const { tech } = people;
    const job = await repairing();
    const first = (await detailOf(job)).quotation!.quote;
    await advance(tech, job, chargedStatus, reason);
    await addLine(job, "500.00");
    expect(await answer(job, { keepEarlier: true })).toBe(job);

    expect((await jobState(job)).status).toBe("กำลังซ่อม");
    const after = await detailOf(job);
    expect(after.quotation!.quote).toEqual(first);
    expect(after.job.quotationStatus).toBe(approvedStatus);
    expect(after.quoteRevisions.map(item => [item.revision, item.state, item.resume])).toEqual([[1, "declined", null], [0, "approved", null]]);
    expect(after.entries.find(entry => entry.status === approvedStatus)).toMatchObject({ kind: keptQuoteKind, reference: first.number });
    expect((await readJobParts(tech, job, "กำลังซ่อม"))!.rounds).toBe(1);
    expect(await request(job, "P-2")).toContain("ส่งซ้ำไม่ได้");

    // The next one does not reuse the number the customer already saw.
    await advance(tech, job, chargedStatus, reason);
    expect((await detailOf(job)).quotation!.quote).toMatchObject({ revision: 2, lines: first.lines });
    expect((await advance(people.sales, job, approvedStatus)).status).toBe(waitingStatus(2));
    expect((await readJobParts(tech, job, waitingStatus(2)))!.rounds).toBe(2);
  });

  it("is only for the person who records answers, and only while a revision is open", async () => {
    const { tech, sales } = people;
    const fresh = await intake(people.cs);
    await advance(tech, fresh, analysisStatus);
    await advance(sales, fresh, chargedStatus);
    await priceQuotation(sales, fresh);
    expect(await answer(fresh, { keepEarlier: true })).toBe("forbidden");

    const job = await repairing();
    expect(await answer(job, { keepEarlier: true })).toBe("forbidden");
    await advance(tech, job, chargedStatus, reason);
    expect(await answer(job, { keepEarlier: true }, tech)).toBe("forbidden");
    // A list page opened before the quotation changed.
    expect(await answer(job, { keepEarlier: true, decisionVersion: 1 })).toBe(null);
    expect((await jobState(job)).status).toBe(chargedStatus);
  });

  it("goes to the technician when the last part was issued in the meantime", async () => {
    const job = await approvedJob();
    expect(await request(job, "P-1")).toBe(null);
    await advance(people.tech, job, chargedStatus, reason);
    await issueAll(job);
    expect((await jobState(job)).status).toBe(chargedStatus);
    await answer(job, { keepEarlier: true });
    expect((await jobState(job)).status).toBe(waitingStatus(3));
  });

  it("stays in the parts stage when the parts are still waiting", async () => {
    const job = await approvedJob();
    expect(await request(job, "P-1")).toBe(null);
    await advance(people.tech, job, chargedStatus, reason);
    await answer(job, { keepEarlier: true });
    expect((await jobState(job)).status).toBe(waitingStatus(2));
  });
});

describe("cancelling the whole job from a revision", () => {
  it("returns the instrument and closes the open part requests", async () => {
    const job = await approvedJob();
    expect(await request(job, "P-1")).toBe(null);
    await advance(people.tech, job, chargedStatus, reason);
    expect((await advance(people.sales, job, cancelledStatus)).status).toBe(waitingStatus(5));
    const { rows } = await (await repairDatabase()).execute({ sql: "SELECT status,handled_by FROM part_requests WHERE job_id=?", args: [job] });
    expect(rows.map(row => [row.status, row.handled_by])).toEqual([["rejected", cancelledByCustomer]]);
    expect((await detailOf(job)).quoteRevisions.every(item => item.resume === null)).toBe(true);
  });
});

describe("a manager moving an approved job back", () => {
  it("keeps the approved version before the quotation opens for editing", async () => {
    const { manager, sales, tech } = people;
    const job = await repairing();
    await advance(manager, job, waitingStatus(1), { correction: true, note: "ช่างวิเคราะห์ผิด" });
    expect((await detailOf(job)).quoteRevisions).toMatchObject([{ revision: 0, state: "approved", resume: null }]);
    await advance(tech, job, analysisStatus);
    await advance(sales, job, chargedStatus);
    expect(await answer(job, { keepEarlier: true })).toBe("forbidden");
    expect(await addLine(job, "500.00")).toBe(null);
    await advance(sales, job, approvedStatus);
    await advance(sales, job, chargedStatus, reason);
    expect((await detailOf(job)).quotation!.quote.revision).toBe(2);
  });

  it("changes nothing when the step back stays after the approval", async () => {
    const job = await repairing();
    const before = (await detailOf(job)).quotation;
    await advance(people.manager, job, waitingStatus(2), { correction: true, note: "เบิกผิด" });
    const after = await detailOf(job);
    expect(after.quotation).toEqual(before);
    expect(after.quoteRevisions).toEqual([]);
  });
});

describe("older jobs priced by an estimate", () => {
  it("turns the estimate into the first version", async () => {
    const { cs, tech, sales } = people;
    const job = await intake(cs);
    await advance(tech, job, analysisStatus);
    const { latest } = await jobState(job);
    expect(await saveRepair({ job, latest, customer: "", equipment: "", serial: "", status: chargedStatus, note: "ค่าซ่อม", key: randomUUID(),
      photos: [], kind: "", reference: "", estimateSatang: 100000 }, sales, false, false)).toBe(job);
    await advance(sales, job, approvedStatus);
    await advance(tech, job, chargedStatus, reason);
    const detail = await detailOf(job);
    expect(detail.quoteRevisions).toMatchObject([{ revision: 0, quote: { lines: [{ description: "ค่าซ่อม", price: "1000.00" }] } }]);
    expect(detail.quotation!.quote).toMatchObject({ revision: 1, lines: [{ price: "1000.00" }] });
  });
});

describe("the revision on the document", () => {
  it("follows the number and survives the editor's check", () => {
    const quote = { ...parseQuotation(JSON.stringify({ version: 0, quote: { ...blank(), revision: 2 } }))!.quote };
    expect(quote.revision).toBe(2);
    expect(quoteLabel(quote)).toBe("QT-1 แก้ไขครั้งที่ 2");
    expect(quoteLabel({ number: "QT-1" })).toBe("QT-1");
    expect(parseQuotation(JSON.stringify({ version: 0, quote: { ...blank(), revision: -1 } }))).toBe(null);
  });
});

function blank() {
  const text = Object.fromEntries(["recipient", "department", "address", "phone", "email", "author", "seller", "validity", "payment",
    "delivery", "promotion", "warranty", "notes", "discount"].map(key => [key, ""]));
  return { ...text, company: "บริษัททดสอบ", number: "QT-1", date: "2026-12-15", lines: [] };
}

it("records the whole round trip in the history", async () => {
  const job = await repairing();
  const before = await history(job);
  await advance(people.tech, job, chargedStatus, reason);
  expect(await record(people.sales, job, approvedStatus)).toBe(job);
  expect(await history(job)).toEqual([...before, chargedStatus, approvedStatus, waitingStatus(2)]);
});

describe("a job sent back to the parts step because the wrong part was issued", () => {
  const back = { correction: true, note: "เบิกผิดตัว" };
  it("lets the technician send one more request, and only one", async () => {
    const { tech, manager } = people;
    const job = await repairing();
    await advance(manager, job, waitingStatus(2), back);
    expect((await listJobs()).find(item => item.id === job)!.partRounds).toBe(1);
    expect(await request(job, "P-2")).toBe(null);
    expect(await request(job, "P-1")).toContain("ส่งซ้ำไม่ได้");
    await issueAll(job);
    expect((await jobState(job)).status).toBe(waitingStatus(3));
    expect((await readJobParts(tech, job, waitingStatus(3)))!.rounds).toBe(2);
  });
  it("allows no extra request when nothing was issued yet", async () => {
    const { buyer, manager } = people;
    const job = await approvedJob();
    await advance(buyer, job, "เบิกอะไหล่แล้ว", { handoff: true });
    await advance(manager, job, waitingStatus(2), back);
    expect(await request(job, "P-1")).toBe(null);
    expect(await request(job, "P-2")).toContain("ส่งซ้ำไม่ได้");
  });
});
