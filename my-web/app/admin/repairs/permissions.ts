import { inspectionPending, stageOf, workflow } from "./model";

export const roleNames = {
  cs: "บริการลูกค้า", technician: "ช่างเทคนิค", sales: "ฝ่ายขาย", purchasing: "จัดซื้อ",
  warehouse: "คลังสินค้า", qc: "ควบคุมคุณภาพ (QC)", delivery: "จัดส่ง / รับมอบ", finance: "บัญชีและการเงิน",
  manager: "ผู้จัดการ",
};
export type Role = keyof typeof roleNames;
export type Operator = { username: string; displayName?: string; owner: boolean; roles: Role[] };

// Earlier releases used the eight department names as shared account IDs.
export function legacyStaffId(username: string) {
  return username !== "manager" && Object.hasOwn(roleNames, username);
}

export function canViewOverview(actor: Operator) {
  return actor.owner || actor.roles.includes("manager");
}

export function correctionTargets(current: string) {
  const stage = stageOf(current);
  if (!stage || current === "รับชำระแล้ว" || stage === workflow.at(-1)) return [];
  return workflow.slice(0, workflow.indexOf(stage)).map((_, index) => waitingStatus(index));
}

const rights: Record<string, Role[]> = {
  "รับเครื่องแล้ว": ["cs", "technician"],
  "กำลังตรวจอาการ": ["technician"], "วิเคราะห์อาการแล้ว": ["technician"], "รออนุมัติราคา": ["sales"], "อนุมัติราคาแล้ว": ["sales"],
  "ตรวจสต็อก": ["warehouse"], "ขอจัดซื้ออะไหล่": ["warehouse"], "รออะไหล่": ["purchasing"], "ได้รับอะไหล่แล้ว": ["purchasing"], "เบิกอะไหล่แล้ว": ["warehouse"],
  "กำลังซ่อม": ["technician"], "กำลังสอบเทียบ": ["technician"], "ทดสอบหลังซ่อม": ["technician","qc"],
  "ผ่าน QC": ["qc"], "ส่งกลับแก้ไข": ["qc"], "พร้อมส่งคืน": ["cs"], "นัดส่งมอบแล้ว": ["cs"],
  "นัดรับเอง": ["delivery"], "จัดส่งทางขนส่ง": ["delivery"], "ส่งมอบแล้ว": ["delivery"],
  "ออกใบแจ้งหนี้แล้ว": ["finance"], "รอชำระเงิน": ["finance"], "รับชำระแล้ว": ["finance"], "ปิดงานแล้ว": ["finance"],
};
export const handoffAfter = ["รับเครื่องแล้ว","อนุมัติราคาแล้ว","เบิกอะไหล่แล้ว","ผ่าน QC","นัดส่งมอบแล้ว","ส่งมอบแล้ว","รับชำระแล้ว"];
export const waitingStatus = (index: number) => "รอเริ่มขั้นตอน " + workflow[index].title;

export function canSet(actor: Operator, status: string) {
  return (rights[status] ?? []).some(role => actor.owner || actor.roles.includes(role));
}

export function canManageIntake(actor: Operator) {
  return actor.owner || actor.roles.includes("cs");
}

export function canEditQuotation(actor: Operator) {
  return actor.owner || actor.roles.some(role => ["cs", "technician", "sales"].includes(role));
}
export function availableStatuses(actor: Operator, current: string) {
  const stage = stageOf(current);
  if (!stage || (!actor.owner && current === "ปิดงานแล้ว")) return [];
  if (actor.owner) return stage.options;
  let turn: Role[] = actor.roles;
  if (stage === workflow[1]) {
    turn = ["วิเคราะห์อาการแล้ว","รออนุมัติราคา","อนุมัติราคาแล้ว"].includes(current) ? ["sales"] : ["technician"];
  } else if (stage === workflow[2]) {
    turn = ["ขอจัดซื้ออะไหล่","รออะไหล่"].includes(current) ? ["purchasing"] : ["warehouse"];
  } else if (stage === workflow[3]) {
    turn = ["ทดสอบหลังซ่อม","ผ่าน QC"].includes(current) ? ["qc"] : ["technician"];
  }
  return stage.options.filter(status => rights[status]?.some(role => actor.roles.includes(role) && turn.includes(role)));
}
export function canWork(actor: Operator, current: string) {
  return actor.owner || availableStatuses(actor,current).length > 0;
}

export function canRecordEstimate(actor: Operator, current: string, target: string) {
  if (stageOf(target) === workflow[0]) return false;
  if (actor.owner) return rights[target]?.includes("technician") ?? false;
  return actor.roles.includes("technician") &&
    availableStatuses({ ...actor, roles: ["technician"] }, current).includes(target);
}

export const invoicedStatus = "ออกใบแจ้งหนี้แล้ว";
export function awaitingQuoteDecision(status: string) {
  return stageOf(status) === workflow[1] && status !== "อนุมัติราคาแล้ว";
}

export function inspectionNextStatuses(status: string): string[] {
  if (status === inspectionPending) return [invoicedStatus];
  if (status === invoicedStatus) return ["รอชำระเงิน", "รับชำระแล้ว"];
  if (status === "รอชำระเงิน") return ["รับชำระแล้ว"];
  if (status === "รับชำระแล้ว" || status === waitingStatus(7)) return ["ปิดงานแล้ว"];
  return [];
}
export function canViewBilling(actor: Operator) {
  return actor.roles.includes("technician") || canSet(actor, invoicedStatus);
}

export type QueueFilter = "mine" | "all" | "quotation" | "billing" | "closed";

export function matchesQueue(actor: Operator, status: string, filter: QueueFilter) {
  switch (filter) {
    case "mine": return status !== "ปิดงานแล้ว" && canWork(actor, status);
    case "quotation": return canEditQuotation(actor);
    case "billing": return (status === waitingStatus(6) || status === inspectionPending) && canViewBilling(actor);
    case "closed": return status === "ปิดงานแล้ว";
    case "all": return true;
  }
}

export function visibleStage(actor: Operator, stage: (typeof workflow)[number]) {
  return actor.owner || stage.options.some(status => canSet(actor, status));
}

export function queueStatuses(actor: Operator) {
  return workflow.flatMap((stage,index) => [...stage.options,waitingStatus(index)]).filter(status => canWork(actor,status));
}
export function allowedChange(actor: Operator, current: string | null, status: string) {
  if (!canSet(actor,status)) return false;
  if (!current) return stageOf(status) === workflow[0];
  return actor.owner || availableStatuses(actor,current).includes(status);
}
