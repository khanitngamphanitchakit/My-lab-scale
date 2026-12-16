import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { approvedStatus, chargedStatus } from "@/app/admin/repairs/model";
import { analysisStatus } from "@/app/admin/repairs/findings";
import { waitingStatus } from "@/app/admin/repairs/permissions";
import { readJobParts, requestParts } from "@/app/admin/repairs/parts-store";
import { repairDatabase } from "@/app/admin/repairs/store";
import { handleRequest, receiveOrder, receiveStock } from "@/app/admin/stock/store";
import { createPurchaseOrder } from "@/app/admin/purchase/store";
import { advance, intake, jobState, priceQuotation, team } from "./helpers";

let people: Awaited<ReturnType<typeof team>>;
const rows = async (sql: string, args: (string | number)[] = []) => (await (await repairDatabase()).execute({ sql, args })).rows;
beforeAll(async () => {
  people = await team();
  for (const code of ["P-1", "P-2", "P-3"]) await rows("INSERT INTO part_stock(code,name,on_hand,updated_at) VALUES (?,?,100,'2026-12-15')", [code, code]);
});

const back = { correction: true, note: "เบิกผิดตัว" };
const onHand = async (code: string) => Number((await rows("SELECT on_hand FROM part_stock WHERE code=?", [code]))[0].on_hand);
const rounds = async (job: number) => (await readJobParts(people.tech, job, (await jobState(job)).status))!.rounds;
/** Sends one form with these parts. A later form must not share its timestamp. */
async function ask(job: number, ...codes: string[]) {
  await new Promise(done => setTimeout(done, 3));
  const lines = [];
  for (const code of codes) lines.push({ code, quantity: 1, shownStock: await onHand(code), key: randomUUID() });
  return requestParts(people.tech, job, lines);
}
/** Purchasing answers the open request for this part. */
async function answer(job: number, code: string, decision: "issue" | "reject") {
  const [row] = await rows("SELECT request_key FROM part_requests WHERE job_id=? AND part_code=? AND status='pending'", [job, code]);
  expect(await handleRequest(people.buyer, String(row.request_key), decision, [], await onHand(code), "")).toBe(null);
  return (await jobState(job)).status;
}
async function approvedJob() {
  const job = await intake(people.cs);
  await advance(people.tech, job, analysisStatus);
  await advance(people.sales, job, chargedStatus);
  await priceQuotation(people.sales, job);
  await advance(people.sales, job, approvedStatus);
  return job;
}
/** A job whose first part was issued and then sent back to the parts step. */
async function sentBack() {
  const job = await approvedJob();
  expect(await ask(job, "P-1")).toBe(null);
  expect(await answer(job, "P-1", "issue")).toBe(waitingStatus(3));
  await advance(people.manager, job, waitingStatus(2), back);
  return job;
}

describe("a later part request", () => {
  it("rejected in full keeps the job in the parts step, and the technician may ask again", async () => {
    const job = await sentBack();
    expect(await ask(job, "P-2")).toBe(null);
    expect(await answer(job, "P-2", "reject")).toBe(waitingStatus(2));
    expect(await ask(job, "P-3")).toBe(null);
    expect(await answer(job, "P-3", "issue")).toBe(waitingStatus(3));
  });
  it("issued in part sends the job on, whichever line is answered last", async () => {
    for (const order of [["issue", "reject"], ["reject", "issue"]] as const) {
      const job = await sentBack();
      expect(await ask(job, "P-2", "P-3")).toBe(null);
      expect(await answer(job, "P-2", order[0])).toBe(waitingStatus(2));
      expect(await answer(job, "P-3", order[1])).toBe(waitingStatus(3));
    }
  });
  it("after an approved extra cost is judged on its own too", async () => {
    const job = await approvedJob();
    await ask(job, "P-1");
    await answer(job, "P-1", "issue");
    await advance(people.tech, job, "กำลังซ่อม");
    await advance(people.tech, job, chargedStatus, { note: "พบอะไหล่เพิ่ม\nเหตุผล: บอร์ดเสีย" });
    await advance(people.sales, job, approvedStatus);
    expect(await ask(job, "P-2")).toBe(null);
    expect(await answer(job, "P-2", "reject")).toBe(waitingStatus(2));
  });
});

describe("the extra request after a step back", () => {
  it("is not created later by the first issue", async () => {
    const job = await approvedJob();
    await advance(people.buyer, job, "เบิกอะไหล่แล้ว", { handoff: true });
    await advance(people.manager, job, waitingStatus(2), back);
    expect(await rounds(job)).toBe(1);
    expect(await ask(job, "P-1")).toBe(null);
    await answer(job, "P-1", "issue");
    expect(await rounds(job)).toBe(1);
    expect(await ask(job, "P-2")).toContain("ส่งซ้ำไม่ได้");
  });
  it("is given once however often the job is sent back before it is used", async () => {
    const job = await sentBack();
    expect(await rounds(job)).toBe(2);
    await advance(people.buyer, job, "เบิกอะไหล่แล้ว", { handoff: true });
    await advance(people.manager, job, waitingStatus(2), back);
    expect(await rounds(job)).toBe(2);
  });
});

describe("receiving parts with serial numbers", () => {
  const input = { code: "P-3", quantity: 2, movedOn: "", handledBy: "", party: "", poNumber: "", sales: "", jobId: null, note: "", shownStock: 0 };
  it("refuses the same number twice in one form and changes nothing", async () => {
    const before = await onHand("P-3");
    expect(await receiveStock(people.buyer, { ...input, serials: ["SN-1", "SN-1"] })).toContain("SN-1");
    expect(await onHand("P-3")).toBe(before);
    expect(await receiveStock(people.buyer, { ...input, serials: ["SN-1", "SN-2"] })).toBe(null);
    expect(await onHand("P-3")).toBe(before + 2);
  });
  it("refuses it for an older order as well", async () => {
    await rows("INSERT INTO part_orders(id,part_code,part_name,quantity,status,ordered_by,ordered_at) VALUES (1,'P-2','P-2',2,'ordered','x','2026-12-15')");
    expect(await receiveOrder(people.buyer, 1, ["A", "A"], "", "", "")).toContain("A");
    expect((await rows("SELECT status FROM part_orders WHERE id=1"))[0].status).toBe("ordered");
  });
});

describe("saving a purchase order again after a lost answer", () => {
  const order = { supplier: "บริษัท ผู้ขาย จำกัด", attn: "", phone: "", fax: "", reference: "", deliveryDays: "7", creditDays: "30", discount: "", note: "",
    lines: [{ code: "P-1", quantity: "1", price: "10", discount: "" }] };
  it("returns the first order for the same key, and a new one for another key or none", async () => {
    const key = randomUUID();
    const first = await createPurchaseOrder(people.buyer, order, key);
    expect(first).toMatchObject({ id: expect.any(Number) });
    expect(await createPurchaseOrder(people.buyer, order, key)).toEqual(first);
    expect(await rows("SELECT id FROM purchase_orders")).toHaveLength(1);
    expect(await createPurchaseOrder(people.buyer, order, randomUUID())).not.toEqual(first);
    await createPurchaseOrder(people.buyer, order);
    await createPurchaseOrder(people.buyer, order);
    expect(await rows("SELECT id FROM purchase_orders")).toHaveLength(4);
  });
});
