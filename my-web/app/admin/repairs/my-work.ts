import { appointedStatus, stageOf, workflow } from "./model";
import {
  awaitsPartRequest, awaitsQuotationResponse, canAssessCharge, canOpenBillQueue, canRecordHandover, canSet, hasAccess, matchesQueue,
  technicianQueueInMine, waitingStatus, type Operator, type Role,
} from "./permissions";
import type { RepairJob } from "./store";

type QueueJob = Pick<RepairJob, "id" | "status" | "quotationStatus">;
/** One button in หน้าที่ของฉัน: a step of this person's department, and which of their jobs it lists. */
export type Duty = { key: string; label: string; stage: number; match: (job: Pick<QueueJob, "status" | "quotationStatus">) => boolean };

const stageNumber = (status: string) => { const stage = stageOf(status); return stage ? workflow.indexOf(stage) : -1; };

/**
 * The step buttons of หน้าที่ของฉัน, per department (owner's call 2026-12-14: each department works from this one page;
 * the separate queue tabs it replaces listed the same jobs).
 */
export function myDuties(actor: Operator): Duty[] {
  const has = (role: Role) => actor.roles.includes(role);
  // Jobs of one stage that this role records the next step on.
  const recordsAs = (role: Role, stage: number) => (job: Pick<QueueJob, "status" | "quotationStatus">) =>
    stageNumber(job.status) === stage && matchesQueue({ ...actor, roles: [role] }, job.status, "mine", job.quotationStatus);
  const duties: (Duty | false)[] = [
    canSet(actor, "รับเครื่องแล้ว") && { key: "intake", label: "รับแจ้งและตรวจรับเครื่อง", stage: 0, match: job => stageNumber(job.status) === 0 },
    has("cs") && { key: "notify", label: "แจ้งซ่อมเสร็จ / นัดส่งมอบ", stage: 4, match: recordsAs("cs", 4) },
    has("technician") && { key: "analysis", label: "ตรวจและวิเคราะห์อาการ", stage: 1, match: recordsAs("technician", 1) },
    has("technician") && technicianQueueInMine(actor) && hasAccess(actor, "parts") &&
      { key: "parts", label: "ขอเบิกอะไหล่", stage: 2, match: job => awaitsPartRequest(actor, job.status, job.quotationStatus) },
    has("technician") && { key: "repair", label: "ซ่อม สอบเทียบและตรวจคุณภาพ", stage: 3, match: recordsAs("technician", 3) },
    has("sales") && { key: "quote", label: "ทำใบเสนอราคา", stage: 1, match: job => canAssessCharge(actor, job.status) },
    has("sales") && { key: "answer", label: "รอลูกค้าตอบ", stage: 1, match: job => awaitsQuotationResponse(job.status) },
    has("purchasing") && { key: "stock", label: "ตรวจสต็อก จัดซื้อและเบิกอะไหล่", stage: 2, match: recordsAs("purchasing", 2) },
    has("cs") && { key: "deliver", label: "ส่งมอบเครื่อง", stage: 5, match: recordsAs("cs", 5) },
    has("delivery") && { key: "dispatch", label: "งานนำส่งเครื่อง", stage: 5, match: recordsAs("delivery", 5) },
    has("finance") && { key: "bill", label: "วางบิล", stage: 6, match: job => job.status === waitingStatus(6) },
    has("finance") && { key: "pay", label: "รับชำระเงิน", stage: 6, match: job => stageNumber(job.status) === 6 && job.status !== waitingStatus(6) },
    has("finance") && { key: "close", label: "ปิดงาน", stage: 7, match: job => stageNumber(job.status) === 7 && job.status !== "ปิดงานแล้ว" },
  ];
  return duties.filter((duty): duty is Duty => !!duty);
}

/** The row button the old notify / deliver / bill queues had, now shown in หน้าที่ของฉัน. */
export function stepLink(actor: Operator, job: QueueJob): { label: string; href: string } | null {
  const stage = stageNumber(job.status), at = (anchor: string) => `/admin?job=${job.id}#${anchor}`;
  if (stage === 4 && canSet(actor, appointedStatus)) return { label: "แจ้งลูกค้า / นัดส่งมอบ", href: at("handover") };
  if (canRecordHandover(actor, job.status)) return { label: "ส่งมอบเครื่อง", href: at("handover") };
  if (canOpenBillQueue(actor)) {
    if (job.status === waitingStatus(6)) return { label: "วางบิล", href: at("billing") };
    if (stage === 6) return { label: "รับชำระเงิน", href: at("closing") };
    if (stage === 7 && job.status !== "ปิดงานแล้ว") return { label: "ปิดงาน", href: at("closing") };
  }
  return null;
}
