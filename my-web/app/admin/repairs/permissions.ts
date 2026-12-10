import { approvedStatus, cancelledStatus, chargedStatus, legacyChargedStatus, noChargeStatus, stageOf, workflow } from "./model";

export const roleNames = {
  cs: "บริการลูกค้า", technician: "ช่างเทคนิค", sales: "ฝ่ายขาย", purchasing: "จัดซื้อ",
  delivery: "จัดส่ง / รับมอบ", finance: "บัญชีและการเงิน",
  manager: "ผู้จัดการ",
};
export type Role = keyof typeof roleNames;
export const menuLabels = {
  dashboard: "แดชบอร์ด", mine: "หน้าที่ของฉัน", all: "งานทั้งหมด", closed: "ปิดแล้ว", overview: "ภาพรวมงานซ่อม",
  quotation: "ออกใบเสนอราคา", parts: "ขอเบิกอะไหล่", stock: "สต็อกอะไหล่", billing: "รอตอบรับ", profile: "บัญชีของฉัน", accounts: "ดูรายชื่อพนักงาน",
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

export function canRequestParts(actor: Operator, status: string, quotationStatus: string | null) {
  return quotationStatus === approvedStatus && status !== "ปิดงานแล้ว" &&
    (actor.owner || actor.roles.includes("technician")) && hasAccess(actor, "updateJob") && canOpenJob(actor, status);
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
    case "editIntake": case "deleteJob":
    case "intake": case "exportQuote": return roles.includes("cs") || roles.includes("technician");
    case "quotation": case "editQuote": case "parts": return roles.includes("technician");
    case "stock": return roles.some(role => role === "technician" || role === "purchasing" || role === "manager");
    case "manageStock": return roles.includes("purchasing");
    case "orderParts": return roles.includes("purchasing") || roles.includes("technician");
    case "billing": return roles.includes("technician") || roles.includes("finance");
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

export function correctionTargets(current: string) {
  const stage = stageOf(current);
  if (!stage || current === "รับชำระแล้ว" || stage === workflow.at(-1)) return [];
  return workflow.slice(0, workflow.indexOf(stage)).map((_, index) => waitingStatus(index));
}

const rights: Record<string, Role[]> = {
  "รับเครื่องแล้ว": ["cs", "technician"],
  "กำลังตรวจอาการ": ["technician"], "วิเคราะห์อาการแล้ว": ["technician"], "ประเมินเสร็จ ไม่มีค่าใช้จ่าย": ["sales","technician"], "รออนุมัติราคา": ["sales","technician"], "อนุมัติราคาแล้ว": ["sales","technician"], "ลูกค้ายกเลิกซ่อม": ["sales","technician"],
  "ตรวจสต็อก": ["purchasing"], "ขอจัดซื้ออะไหล่": ["purchasing"], "รออะไหล่": ["purchasing"], "ได้รับอะไหล่แล้ว": ["purchasing"], "เบิกอะไหล่แล้ว": ["purchasing"],
  "กำลังซ่อม": ["technician"], "กำลังสอบเทียบ": ["technician"], "ทดสอบหลังซ่อม": ["technician"],
  "ผ่าน QC": ["technician"], "ส่งกลับแก้ไข": ["technician"], "พร้อมส่งคืน": ["cs"], "นัดส่งมอบแล้ว": ["cs"],
  "นัดรับเอง": ["delivery"], "จัดส่งทางขนส่ง": ["delivery"], "ส่งมอบแล้ว": ["delivery"],
  "ออกใบแจ้งหนี้แล้ว": ["finance"], "รอชำระเงิน": ["finance"], "รับชำระแล้ว": ["finance"], "ปิดงานแล้ว": ["finance"],
};
export const handoffAfter = ["รับเครื่องแล้ว","อนุมัติราคาแล้ว","เบิกอะไหล่แล้ว","ผ่าน QC","นัดส่งมอบแล้ว","ส่งมอบแล้ว","รับชำระแล้ว"];
export const waitingStatus = (index: number) => "รอเริ่มขั้นตอน " + workflow[index].title;

export function canSet(actor: Operator, status: string) {
  if (status === "รับเครื่องแล้ว") return hasAccess(actor, "intake");
  if (status === invoicedStatus) return hasAccess(actor, "invoice");
  return (rights[status] ?? []).some(role => actor.owner || actor.roles.includes(role));
}

export function canManageIntake(actor: Operator) {
  return hasAccess(actor, "editIntake") || hasAccess(actor, "deleteJob");
}

export function canEditQuotation(actor: Operator) {
  return hasAccess(actor, "editQuote");
}
export function canAssessCharge(actor: Operator, current: string) {
  const statuses = availableStatuses(actor, current);
  return current !== chargedStatus && statuses.includes(chargedStatus) && statuses.includes(noChargeStatus);
}
export function awaitsQuotationResponse(status: string) {
  return status === chargedStatus || status === legacyChargedStatus;
}
export function canDecideQuotation(actor: Operator, current: string) {
  return hasAccess(actor,"updateJob") && awaitsQuotationResponse(current) &&
    canSet(actor,approvedStatus) && canSet(actor,cancelledStatus);
}
export function availableStatuses(actor: Operator, current: string) {
  const stage = stageOf(current);
  if (!stage || (!actor.owner && current === "ปิดงานแล้ว")) return [];
  if (actor.owner) return stage.options;
  let turn: Role[] = actor.roles;
  let options = stage.options;
  if (stage === workflow[1]) {
    // Sales assesses the cost (free / warranty / charged) and records the customer's answer, like the technician.
    turn = ["sales","technician"];
    const answering = ["วิเคราะห์อาการแล้ว","รออนุมัติราคา","อนุมัติราคาแล้ว","ลูกค้ายกเลิกซ่อม"].includes(current);
    // Before the analysis is recorded, sales may only make the cost assessment.
    if (!answering && !actor.roles.includes("technician")) options = options.filter(status => status === noChargeStatus || status === chargedStatus);
  }
  if (stage === workflow[2]) {
    const ordering = ["ขอจัดซื้ออะไหล่","รออะไหล่"].includes(current);
    options = options.filter(status => ["รออะไหล่","ได้รับอะไหล่แล้ว"].includes(status) === ordering);
  } else if (stage === workflow[3]) {
    const inspecting = ["ทดสอบหลังซ่อม","ผ่าน QC"].includes(current);
    options = options.filter(status => status === "ทดสอบหลังซ่อม" || ["ผ่าน QC","ส่งกลับแก้ไข"].includes(status) === inspecting);
  }
  return options.filter(status => {
    if (status === invoicedStatus || status === "รับเครื่องแล้ว") return canSet(actor,status);
    return rights[status]?.some(role => actor.roles.includes(role) && turn.includes(role));
  });
}
export function canWork(actor: Operator, current: string) {
  return actor.owner || (hasAccess(actor,"updateJob") && availableStatuses(actor,current).length > 0);
}

export function canRecordEstimate(actor: Operator, current: string, target: string) {
  if (stageOf(target) === workflow[0] || ["ผ่าน QC","ส่งกลับแก้ไข"].includes(target) || !rights[target]?.includes("technician")) return false;
  if (!actor.owner && ["ทดสอบหลังซ่อม","ผ่าน QC"].includes(current)) return false;
  if (actor.owner) return true;
  const roles = actor.roles.filter(role => role === "technician" || role === "sales");
  return roles.length > 0 && availableStatuses({ ...actor, roles }, current).includes(target);
}

export const invoicedStatus = "ออกใบแจ้งหนี้แล้ว";

export type QueueFilter = "mine" | "all" | "quotation" | "parts" | "billing" | "closed";

export function matchesQueue(actor: Operator, status: string, filter: QueueFilter) {
  switch (filter) {
    case "mine": return status !== "ปิดงานแล้ว" && (actor.owner || availableStatuses({...actor, roles: jobMenuRoles(actor)},status).length > 0);
    case "quotation": return hasAccess(actor, "quotation");
    case "parts": return hasAccess(actor, "parts");
    case "billing": return hasAccess(actor, "billing") && awaitsQuotationResponse(status);
    case "closed": return status === "ปิดงานแล้ว";
    case "all": return true;
  }
}

export function canOpenJob(actor: Operator, status: string) {
  return hasAccess(actor,"all") || hasAccess(actor,"overview") || hasAccess(actor,"quotation") ||
    (hasAccess(actor,"mine") && matchesQueue(actor,status,"mine")) ||
    (hasAccess(actor,"closed") && matchesQueue(actor,status,"closed")) || matchesQueue(actor,status,"billing") ||
    (hasAccess(actor,"billing") && hasAccess(actor,"invoice") && status === waitingStatus(6));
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
