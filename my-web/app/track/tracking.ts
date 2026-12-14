import { randomInt } from "node:crypto";
import { approvedStatus, billingStage, cancelledStatus, jobNumber, stageOf, workflow } from "../admin/repairs/model";

/** Letters and digits customers cannot confuse (no 0/O, 1/I). */
export const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const codeLength = 6;
const closedStatus = "ปิดงานแล้ว";

export function generateCode(): string {
  let code = "";
  for (let i = 0; i < codeLength; i++) code += codeAlphabet[randomInt(codeAlphabet.length)];
  return code;
}

/** Uppercases and drops spaces and dashes; null unless it is a well-formed code. */
export function normalizeCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== codeLength || [...code].some(c => !codeAlphabet.includes(c))) return null;
  return code;
}

/** Accepts "MLS-00012", "mls12" or "12". */
export function parseJobNumber(input: string): number | null {
  const match = /^(?:mls-?)?(\d{1,9})$/i.exec(input.trim());
  const id = match ? Number(match[1]) : 0;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export const repairSteps = ["รับเครื่อง", "ตรวจและประเมินราคา", "จัดเตรียมอะไหล่", "ซ่อมและตรวจสอบคุณภาพ", "พร้อมส่งคืน", "ส่งมอบ", "ชำระเงิน", "เสร็จสิ้น"];
export const cancelledSteps = ["รับเครื่อง", "ตรวจและประเมินราคา", "ยกเลิกการซ่อม", "ส่งคืนเครื่อง", "ชำระค่าตรวจเช็ค", "เสร็จสิ้น"];

export type Progress = { steps: string[]; current: number; done: boolean };

/** Where the job stands for the customer, from its status history (oldest first). */
export function customerProgress(statuses: string[]): Progress {
  const latest = statuses.at(-1) ?? "";
  const stage = Math.max(0, workflow.indexOf(stageOf(latest)!));
  const done = latest === closedStatus;
  const cancelled = statuses.lastIndexOf(cancelledStatus) > statuses.lastIndexOf(approvedStatus);
  if (!cancelled) return { steps: repairSteps, current: stage, done };
  const current = done ? 5 : stage >= billingStage ? 4 : stage > 1 ? 3 : 2;
  return { steps: cancelledSteps, current, done };
}

export function trackUrl(origin: string, job: number, code: string): string {
  return `${origin}/track?job=${jobNumber(job)}&code=${code}`;
}
