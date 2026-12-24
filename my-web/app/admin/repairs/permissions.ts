import { analysisStatus } from "./findings";
import { approvedStatus, cancelledStatus, chargedStatus, deliveredStatus, dispatchStatus, inspectingStatus, noChargeStatus, stageOf, workflow, billingStage, returnStage } from "./model";

export const roleNames = {
  cs: "บริการลูกค้า", technician: "ช่างเทคนิค", sales: "ฝ่ายขาย", purchasing: "จัดซื้อ",
  delivery: "จัดส่ง / รับมอบ", finance: "บัญชีและการเงิน",
  manager: "ผู้จัดการ",
};
export type Role = keyof typeof roleNames;
export const menuLabels = {
  dashboard: "แดชบอร์ด", mine: "หน้าที่ของฉัน", all: "งานทั้งหมด", closed: "ปิดแล้ว", overview: "ภาพรวมงานซ่อม",
  analysis: "วิเคราะห์อาการ", quotation: "ออกใบเสนอราคา", parts: "ขอเบิกอะไหล่", stock: "สต็อกอะไหล่", billing: "รอตอบรับ", handover: "รอส่งมอบ", profile: "บัญชีของฉัน", accounts: "ดูรายชื่อพนักงาน",
  review: "ข้อมูลสำหรับลูกค้าในใบงาน",
};
export const actionLabels = {
  intake: "รับเครื่องใหม่", editIntake: "แก้ไขข้อมูลรับเครื่อง", deleteJob: "ลบใบงาน",
  editQuote: "จัดทำและบันทึกใบเสนอราคา", exportQuote: "ดาวน์โหลดใบเสนอราคา Excel", printQuote: "พิมพ์ใบเสนอราคา",
  invoice: "บันทึกการออกบิล", updateJob: "บันทึกสถานะตามขั้นตอนของแผนก", handoff: "ส่งต่อขั้นตอน",
  photos: "ถ่ายรูปและแนบรูป", manageStock: "รับเข้า เบิก ตัดสต็อก และปรับยอดอะไหล่",
  orderParts: "สั่งซื้ออะไหล่", rollback: "ย้อนสถานะกรณีพิเศษ", history: "ดูประวัติงานซ่อม",
};
export type AccessKey = keyof typeof menuLabels | keyof typeof actionLabels;
export type AccessOverrides = Partial<Record<AccessKey, boolean>>;
export type Operator = { username: string; displayName?: string; owner: boolean; roles: Role[]; access?: AccessOverrides };

export function operatorName(actor: Operator) {
  return actor.displayName?.trim() || actor.username;
}

/** A job assessed as free that turns out to need paid work: sales (or the admin) sends it back to quotation,
 * so the customer approves the cost before the paid part is done. Only while in the parts or repair stage, before QC passes. */
export function canReportExtraCost(actor: Operator, status: string, quotationStatus: string | null) {
  const stage = stageOf(status);
  return quotationStatus === noChargeStatus && (stage === workflow[2] || stage === workflow[3]) && status !== repairDoneStatus &&
    hasAccess(actor, "updateJob") && canSet(actor, chargedStatus) && canOpenJob(actor, status);
}

/** An approved job that turns out to need more parts or cost: the technician, sales or the admin sends it back for a revised
 * quotation. Same stages as above; the approved version is kept and the customer answers again. */
export function canReviseApproved(actor: Operator, status: string, quotationStatus: string | null) {
  const stage = stageOf(status);
  return quotationLocked(quotationStatus) && (stage === workflow[2] || stage === workflow[3]) && status !== repairDoneStatus &&
    hasAccess(actor, "updateJob") && (actor.owner || actor.roles.some(role => role === "technician" || role === "sales")) && canOpenJob(actor, status);
}

/** Once the customer approved it, a quotation only changes through a revision the customer answers again. */
export const quotationLocked = (quotationStatus: string | null) => quotationStatus === approvedStatus;

export function canRequestParts(actor: Operator, status: string, quotationStatus: string | null) {
  // Parts are requested once the customer approved the quotation, or the job was assessed as free of charge.
  return [approvedStatus, noChargeStatus].includes(quotationStatus ?? status) && status !== "ปิดงานแล้ว" &&
    (actor.owner || actor.roles.includes("technician") || actor.roles.includes("purchasing")) && hasAccess(actor, "updateJob") && canOpenJob(actor, status);
}


// Sales uses the technician's job menus. Status changes still use the assigned department.
export function jobMenuRoles(actor: Operator): Role[] {
  return actor.roles.includes("sales")
    ? actor.roles.map(role => role === "sales" ? "technician" : role)
    : actor.roles;
}

export function hasAccess(actor: Operator, key: AccessKey): boolean {
  if (actor.owner) return true;
  const override = actor.access?.[key];
  if (override !== undefined) return override;
  const roles = jobMenuRoles(actor);
  switch (key) {
    case "mine": return roles.some(role => role !== "manager");
    case "overview": case "rollback": return roles.includes("manager");
    // Purchasing works from the parts box and does not need the job history.
    case "history": return roles.some(role => role !== "purchasing");
    case "dashboard": return roles.includes("cs") || roles.includes("purchasing") || roles.includes("finance");
    // Opening a job (stage 1) is customer service's (owner's stage table, 2026-12-14);
    // every department may correct or delete one from the ⋮ menu (owner's call, same day).
    case "intake": return roles.includes("cs");
    case "editIntake": case "deleteJob": return roles.length > 0;
    case "exportQuote": return roles.includes("cs") || roles.includes("technician");
    // Technicians analyse; sales prepares quotations (and keeps the technician's job menus).
    case "analysis": return actor.roles.includes("technician");
    case "quotation": case "editQuote": return actor.roles.includes("sales");
    // Purchasing uses the same request form, e.g. to add a part the technician could not find.
    // Technicians still send part requests; sales does not (stage 3 is purchasing's).
    case "parts": return actor.roles.includes("technician") || roles.includes("purchasing");
    case "stock": return roles.some(role => role === "purchasing" || role === "manager");
    case "manageStock": return roles.includes("purchasing");
    case "orderParts": return roles.includes("purchasing") || roles.includes("technician");
    // Quotation answers: sales records them (owner's call 2026-12-14: technicians work from หน้าที่ของฉัน only).
    // Customer service handles the appointment and hand-over.
    case "billing": return actor.roles.includes("sales");
    case "handover": return roles.includes("cs") || roles.includes("delivery");
    case "invoice": return roles.includes("finance");
    case "accounts": case "review": return false;
    default: return true;
  }
}

// Earlier releases used the eight department names as shared account IDs.
export function legacyStaffId(username: string) {
  return username === "warehouse" || username === "qc" || (username !== "manager" && Object.hasOwn(roleNames, username));
}

export function canViewOverview(actor: Operator) {
  return hasAccess(actor, "overview");
}

export function canViewReceiving(actor: Operator) {
  return (actor.owner || actor.roles.includes("purchasing")) && hasAccess(actor, "stock");
}

/** The earlier steps a manager may send a job back to after a wrong press.
 * Not intake (its details are edited directly), and nothing once the tax invoice is issued: a job has only one.
 * A quotation sent by mistake may go back to the start of its own step.
 * A cancelled job skipped the parts and the repair, so it returns to the assessment or to the hand-over only. */
export function correctionTargets(current: string, quotationStatus: string | null = null) {
  const at = workflow.findIndex(stage => stage === stageOf(current));
  if (at < 1 || at === workflow.length - 1 || (at === billingStage && current !== waitingStatus(billingStage))) return [];
  return workflow.map((_, index) => index)
    .filter(index => index >= 1 && (index < at || (index === 1 && current === chargedStatus)))
    .filter(index => quotationStatus !== cancelledStatus || index === 1 || index >= returnStage)
    .map(waitingStatus);
}

const rights: Record<string, Role[]> = {
  "รับเครื่องแล้ว": ["cs", "technician"],
  "กำลังตรวจอาการ": ["technician"], "วิเคราะห์อาการแล้ว": ["technician"], "ประเมินเสร็จ ไม่มีค่าใช้จ่าย": ["sales","technician"], "รออนุมัติราคา": ["sales","technician"], [approvedStatus]: ["sales"], [cancelledStatus]: ["sales"],
  "ตรวจสต็อก": ["purchasing"], "ขอจัดซื้ออะไหล่": ["purchasing"], "รออะไหล่": ["purchasing"], "ได้รับอะไหล่แล้ว": ["purchasing"], "เบิกอะไหล่แล้ว": ["purchasing"],
  "กำลังซ่อม": ["technician"], "กำลังสอบเทียบ": ["technician"], "ทดสอบหลังซ่อม": ["technician"],
  "ผ่าน QC": ["technician"], "ส่งกลับแก้ไข": ["technician"], "พร้อมส่งคืน": ["cs"], "นัดส่งมอบแล้ว": ["cs"],
  "นัดรับเอง": ["cs"], "จัดส่งทางขนส่ง": ["cs"], [dispatchStatus]: ["cs"], [deliveredStatus]: ["cs", "delivery"],
  "ออกใบแจ้งหนี้แล้ว": ["finance"], "รอชำระเงิน": ["finance"], "รับชำระแล้ว": ["finance"], "ปิดงานแล้ว": ["finance"],
};
export const handoffAfter = ["รับเครื่องแล้ว","อนุมัติราคาแล้ว","เบิกอะไหล่แล้ว","ผ่าน QC","นัดส่งมอบแล้ว","ส่งมอบแล้ว","รับชำระแล้ว"];
export const waitingStatus = (index: number) => "รอเริ่มขั้นตอน " + workflow[index].title;

export function canSet(actor: Operator, status: string) {
  if ((status === approvedStatus || status === cancelledStatus) && tracksQuotationResponses(actor)) return false;
  if (status === "รับเครื่องแล้ว") return hasAccess(actor, "intake");
  if (status === invoicedStatus) return hasAccess(actor, "invoice");
  if (status === chargedStatus && !canEditQuotation(actor)) return false;
  return (rights[status] ?? []).some(role => actor.owner || actor.roles.includes(role));
}

export function canManageIntake(actor: Operator) {
  return hasAccess(actor, "editIntake") || hasAccess(actor, "deleteJob");
}

export function canEditQuotation(actor: Operator) {
  return hasAccess(actor, "editQuote");
}
export function canPreviewQuotation(actor: Operator) {
  return actor.roles.includes("sales") || !tracksQuotationResponses(actor);
}
export function tracksQuotationResponses(actor: Operator) {
  return !actor.owner && actor.roles.includes("technician");
}
export function quotationResponseLabel(status: string, quotationStatus: string | null) {
  if (status === chargedStatus) return "รอตอบรับ";
  if ((quotationStatus ?? status) === approvedStatus) return "ได้รับการยืนยันแล้ว";
  return null;
}
/** Jobs still waiting for the technician's analysis. Nobody prices or assesses them until it is recorded. */
export function needsAnalysis(status: string) {
  return stageOf(status) === workflow[0] || status === waitingStatus(1) || status === "กำลังตรวจอาการ";
}
export function canAnalyse(actor: Operator, status: string) {
  return hasAccess(actor,"updateJob") && stageOf(status) === workflow[1] && needsAnalysis(status) &&
    availableStatuses(actor, status).includes(analysisStatus);
}
export function canAssessCharge(actor: Operator, current: string) {
  const statuses = availableStatuses(actor, current);
  return !needsAnalysis(current) && current !== chargedStatus && statuses.includes(noChargeStatus);
}
export function awaitsQuotationResponse(status: string) {
  return status === chargedStatus;
}
export function canDecideQuotation(actor: Operator, current: string) {
  return hasAccess(actor,"updateJob") && awaitsQuotationResponse(current) &&
    canSet(actor,approvedStatus) && canSet(actor,cancelledStatus);
}
export function availableStatuses(actor: Operator, current: string) {
  const stage = stageOf(current);
  if (!stage || (!actor.owner && current === "ปิดงานแล้ว")) return [];
  if (stage === workflow[returnStage]) {
    if (current === deliveredStatus) return [];
    if (current === dispatchStatus) return actor.owner || actor.roles.includes("delivery") ? [deliveredStatus] : [];
    if (!actor.owner && !actor.roles.includes("cs")) return [];
    return stage.options.filter(status => status !== dispatchStatus || hasAccess(actor, "handoff"));
  }
  if (actor.owner) return stage.options;
  let turn: Role[] = actor.roles;
  if (stage === workflow[1]) {
    // Once a quotation is pending, technicians can only track the customer's response.
    if (current === chargedStatus && tracksQuotationResponses(actor)) return [];
    turn = ["วิเคราะห์อาการแล้ว","รออนุมัติราคา","อนุมัติราคาแล้ว","ลูกค้ายกเลิกซ่อม"].includes(current) ? ["sales","technician"] : ["technician"];
  }
  let options = stage.options;
  // Analysis comes first in every case: before it, the only status is the analysis itself.
  if (stage === workflow[1] && needsAnalysis(current)) options = [analysisStatus];
  if (stage === workflow[2]) {
    const ordering = ["ขอจัดซื้ออะไหล่","รออะไหล่"].includes(current);
    options = options.filter(status => ["รออะไหล่","ได้รับอะไหล่แล้ว"].includes(status) === ordering);
  } else if (stage === workflow[3]) {
    const inspecting = ["ทดสอบหลังซ่อม","ผ่าน QC"].includes(current);
    options = options.filter(status => status === "ทดสอบหลังซ่อม" || ["ผ่าน QC","ส่งกลับแก้ไข"].includes(status) === inspecting);
  }
  return options.filter(status => {
    if (status === invoicedStatus || status === "รับเครื่องแล้ว") return canSet(actor,status);
    return canSet(actor, status) && rights[status]?.some(role => actor.roles.includes(role) && turn.includes(role));
  });
}
export function canWork(actor: Operator, current: string) {
  return actor.owner || (hasAccess(actor,"updateJob") && availableStatuses(actor,current).length > 0);
}

export function canRecordEstimate(actor: Operator, current: string, target: string) {
  if (stageOf(target) === workflow[0] || ["ผ่าน QC","ส่งกลับแก้ไข"].includes(target) || !rights[target]?.some(role => role === "technician" || role === "sales")) return false;
  if (!actor.owner && ["ทดสอบหลังซ่อม","ผ่าน QC"].includes(current)) return false;
  if (actor.owner) return true;
  const roles = actor.roles.filter(role => role === "technician" || role === "sales");
  return roles.length > 0 && availableStatuses({ ...actor, roles }, current).includes(target);
}

export const invoicedStatus = "ออกใบแจ้งหนี้แล้ว";

export type QueueFilter = "mine" | "all" | "analysis" | "quotation" | "parts" | "billing" | "handover" | "notify" | "deliver" | "bill" | "closed";
/** Customer service works both the notification and delivery queues. */
export const canOpenNotifyQueue = (actor: Operator) => hasAccess(actor, "handover") && (actor.owner || actor.roles.includes("cs"));
export const canOpenDeliverQueue = (actor: Operator) => hasAccess(actor, "handover") &&
  (actor.owner || actor.roles.includes("cs") || actor.roles.includes("delivery"));

export function canRecordHandover(actor: Operator, current: string) {
  return hasAccess(actor, "updateJob") && stageOf(current) === workflow[returnStage] && availableStatuses(actor, current).includes(deliveredStatus);
}
/** Finance's side-menu button: jobs to bill, and paid jobs to close. */
export const canOpenBillQueue = (actor: Operator) => hasAccess(actor, "invoice");

/** Jobs awaiting customer notification or hand-over. */
export function awaitsHandover(status: string) {
  const stage = stageOf(status);
  return stage === workflow[4] || (stage === workflow[5] && status !== "ส่งมอบแล้ว");
}

export function matchesQueue(actor: Operator, status: string, filter: QueueFilter, quotationStatus: string | null = null) {
  switch (filter) {
    // Each person's own steps only (sales no longer borrows the technician's repair steps here).
    case "mine": return status !== "ปิดงานแล้ว" && (actor.owner || canDecideQuotation(actor, status) || availableStatuses(actor, status).length > 0);
    case "analysis": return canAnalyse(actor, status);
    case "quotation": return hasAccess(actor, "quotation");
    case "parts": return hasAccess(actor, "parts");
    case "billing": return hasAccess(actor, "billing") && (tracksQuotationResponses(actor)
      ? quotationResponseLabel(status, quotationStatus) !== null : awaitsQuotationResponse(status));
    case "handover": return hasAccess(actor, "handover") && awaitsHandover(status) &&
      (actor.owner || !actor.roles.includes("delivery") || actor.roles.includes("cs") || status === dispatchStatus);
    case "notify": return canOpenNotifyQueue(actor) && stageOf(status) === workflow[4];
    case "bill": return canOpenBillQueue(actor) && (stageOf(status) === workflow[6] || (stageOf(status) === workflow[7] && status !== "ปิดงานแล้ว"));
    case "deliver": return canOpenDeliverQueue(actor) && stageOf(status) === workflow[returnStage] && availableStatuses(actor, status).length > 0;
    case "closed": return status === "ปิดงานแล้ว";
    case "all": return true;
  }
}

/** Purchasing with no other role: หน้าที่ของฉัน shows the technicians' part requests instead of jobs. */
export const worksFromRequests = (actor: Operator) => !actor.owner && actor.roles.length > 0 && actor.roles.every(role => role === "purchasing") && hasAccess(actor, "stock");

/** Technicians work from หน้าที่ของฉัน only: their analyses are already there, and part requests join them (owner's call, 2026-12-14). */
export function technicianQueueInMine(actor: Operator) {
  return !actor.owner && actor.roles.includes("technician") && hasAccess(actor, "mine");
}
/** A job in the parts stage whose parts this person may request (once repair starts, extra parts are requested from the job page). */
export function awaitsPartRequest(actor: Operator, status: string, quotationStatus: string | null) {
  return stageOf(status) === workflow[2] && canRequestParts(actor, status, quotationStatus);
}
/** The parts tab: jobs in the parts stage whose request has not been sent yet; a newly approved price puts the job back. */
export function awaitsFirstRequest(actor: Operator, job: { status: string; quotationStatus: string | null; partRounds?: number }) {
  return awaitsPartRequest(actor, job.status, job.quotationStatus) && Number(job.partRounds ?? 1) > 0;
}
/** หน้าที่ของฉัน: the jobs this person records the next step on, plus (technicians) jobs ready for a part request. */
export function inMyQueue(actor: Operator, status: string, quotationStatus: string | null) {
  return matchesQueue(actor, status, "mine", quotationStatus) ||
    (technicianQueueInMine(actor) && hasAccess(actor, "parts") && awaitsPartRequest(actor, status, quotationStatus)) ||
    (!actor.owner && actor.roles.includes("sales") && hasAccess(actor, "mine") && (canAssessCharge(actor, status) || awaitsQuotationResponse(status)));
}

export function canOpenJob(actor: Operator, status: string) {
  return hasAccess(actor,"all") || hasAccess(actor,"overview") || hasAccess(actor,"quotation") ||
    (hasAccess(actor,"mine") && matchesQueue(actor,status,"mine")) ||
    (hasAccess(actor,"closed") && matchesQueue(actor,status,"closed")) || matchesQueue(actor,status,"billing") || matchesQueue(actor,status,"handover") ||
    (hasAccess(actor,"invoice") && status === waitingStatus(6));
}

export function allowedChange(actor: Operator, current: string | null, status: string) {
  if (!canSet(actor,status)) return false;
  if (!current) return stageOf(status) === workflow[0];
  if (status === repairStartStatus && isBeginnable(current)) return true;
  return actor.owner || availableStatuses(actor,current).includes(status);
}

export const repairStartStatus = "กำลังซ่อม";
export const repairDoneStatus = "ผ่าน QC";
export const reworkStatus = "ส่งกลับแก้ไข";
const repairingStatuses = [repairStartStatus, "กำลังสอบเทียบ", reworkStatus];
// Work starts only once purchasing has issued the parts and handed the job back.
function isBeginnable(status: string) {
  return status === waitingStatus(3);
}
/** "เริ่มการทำงาน": parts are issued and work has not started yet. */
export function canBeginWork(actor: Operator, status: string) {
  return hasAccess(actor, "updateJob") && isBeginnable(status) && canSet(actor, repairStartStatus);
}
/** "ซ่อมเสร็จ เริ่มตรวจ QC": the repair is done and the checking begins (owner's call 2026-12-15: two presses, so each has its time). */
export function canStartInspection(actor: Operator, status: string) {
  return hasAccess(actor, "updateJob") && repairingStatuses.includes(status) && canSet(actor, inspectingStatus);
}
/** "ผ่าน QC": records the pass and hands the job to customer service; the same person may send it back for more repair instead. */
export function canFinishWork(actor: Operator, status: string) {
  return hasAccess(actor, "updateJob") && hasAccess(actor, "handoff") && status === inspectingStatus && canSet(actor, repairDoneStatus);
}

/** Parts are ready and the job is back with the technician: one press records the start of the repair. */
export function canStartRepair(actor: Operator, status: string) {
  return status === waitingStatus(3) && hasAccess(actor, "updateJob") && availableStatuses(actor, status).includes("กำลังซ่อม");
}

/** Purchasing gets its own "สั่งซื้ออะไหล่" button in the side menu; others who may order use the stock menu's tab. */
export const hasOrderButton = (actor: Operator) =>
  hasAccess(actor, "stock") && hasAccess(actor, "orderParts") && (actor.owner || actor.roles.includes("purchasing"));

/** Replacing a customer's tracking code: customer service or the owner. */
export function canRegenerateTracking(actor: Operator) {
  return actor.owner || actor.roles.includes("cs");
}
