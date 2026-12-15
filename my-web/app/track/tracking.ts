import { randomInt } from "node:crypto";
import { approvedStatus, billingStage, cancelledStatus, inspectingStatus, jobNumber, stageOf, workflow } from "../admin/repairs/model";
import { waitingStatus } from "../admin/repairs/permissions";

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

export const repairSteps = ["รับเครื่อง", "ตรวจและประเมินราคา", "จัดเตรียมอะไหล่", "ซ่อม", "ตรวจสอบคุณภาพ", "พร้อมส่งคืน", "ส่งมอบ", "ชำระเงิน", "เสร็จสิ้น"];
export const cancelledSteps = ["รับเครื่อง", "ตรวจและประเมินราคา", "ยกเลิกการซ่อม", "ส่งคืนเครื่อง", "ชำระค่าตรวจเช็ค", "เสร็จสิ้น"];

/** The step, on either path, where the instrument goes back to the customer. */
export const deliverySteps = ["ส่งมอบ", "ส่งคืนเครื่อง"];

/** The customer's step for a status. The repair stage is two steps for the customer, so the ones after it move by one.
 * Until the technician presses "เริ่มซ่อม" the job still shows as preparing parts. */
function repairStep(status: string): number {
  if (status === waitingStatus(3)) return 2;
  const stage = Math.max(0, workflow.indexOf(stageOf(status)!));
  return stage > 3 || (stage === 3 && (status === inspectingStatus || status === "ผ่าน QC")) ? stage + 1 : stage;
}

/** times: when each passed step was finished and when the current one began; null for steps skipped or still to come. */
export type Progress = { steps: string[]; current: number; done: boolean; times: (string | null)[] };
export type HistoryEntry = { status: string; at: string };

/** Walks the history step by step. Going back to an earlier step forgets the times after it, so they are counted again. */
function stepTimes(entries: { step: number; at: string }[], length: number, current: number, done: boolean): (string | null)[] {
  const began: (string | null)[] = Array(length).fill(null), finished: (string | null)[] = Array(length).fill(null);
  for (const { step, at } of entries) {
    for (let i = 0; i < length; i++) {
      if (i < step && began[i] && !finished[i]) finished[i] = at;
      if (i > step) began[i] = null;
      if (i >= step) finished[i] = null;
    }
    began[step] ??= at;
  }
  return began.map((start, i) => i < current ? finished[i] : i === current ? (done ? entries.at(-1)?.at ?? start : start) : null);
}

/** Where the job stands for the customer, from its status history (oldest first). */
export function customerProgress(history: HistoryEntry[]): Progress {
  const statuses = history.map(entry => entry.status);
  const latest = statuses.at(-1) ?? "";
  const stage = Math.max(0, workflow.indexOf(stageOf(latest)!));
  const done = latest === closedStatus;
  const cancelled = statuses.lastIndexOf(cancelledStatus) > statuses.lastIndexOf(approvedStatus);
  const stageAt = (status: string) => Math.max(0, workflow.indexOf(stageOf(status)!));
  if (!cancelled) {
    const entries = history.map(({ status, at }) => ({ step: repairStep(status), at }));
    const current = repairStep(latest);
    return { steps: repairSteps, current, done, times: stepTimes(entries, repairSteps.length, current, done) };
  }
  const current = done ? 5 : stage >= billingStage ? 4 : stage > 1 ? 3 : 2;
  const from = statuses.lastIndexOf(cancelledStatus);
  const entries = history.map(({ status, at }, i) => {
    const s = stageAt(status);
    // Before the cancellation the job only went through intake and assessment, whatever it did after an earlier approval.
    return { at, step: i < from ? Math.min(s, 1) : status === closedStatus ? 5 : s >= billingStage ? 4 : s > 1 ? 3 : 2 };
  });
  return { steps: cancelledSteps, current, done, times: stepTimes(entries, cancelledSteps.length, current, done) };
}

/** What the customer types in the one lookup box, e.g. "MLS-00012-K7QX4P". */
export function trackingRef(job: number, code: string): string {
  return `${jobNumber(job)}-${code}`;
}

/** Splits a typed reference: the last 6 letters/digits are the code, the rest is the job number. */
export function splitTrackingRef(input: string): { job: string; code: string } {
  const compact = input.replace(/[^0-9a-z]/gi, "");
  return { job: compact.slice(0, -codeLength), code: compact.slice(-codeLength) };
}

/** Rate-limit bucket for an address: IPv4 as is, IPv6 by its /64 (one household or server gets a whole /64). */
export function ipBucket(ip: string): string {
  const address = ip.trim().toLowerCase();
  if (!address.includes(":")) return address;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mapped) return mapped[1];
  const [head, tail = ""] = address.split("::");
  const left = head ? head.split(":") : [], right = tail ? tail.split(":") : [];
  const groups = address.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return groups.slice(0, 4).map(g => parseInt(g, 16).toString(16)).join(":") + "::/64";
}

/** Origin for links customers open: PUBLIC_SITE_URL when set, otherwise the request's own host. */
export function publicOrigin(configured: string | undefined, host: string, proto: string | null): string {
  if (configured?.trim()) return configured.trim().replace(/\/+$/, "");
  const scheme = proto?.split(",")[0].trim() || (/^(localhost|127\.|192\.168\.|10\.)/.test(host) ? "http" : "https");
  return `${scheme}://${host.split(",")[0].trim()}`;
}

export function trackUrl(origin: string, job: number, code: string): string {
  return `${origin}/track?job=${jobNumber(job)}&code=${code}`;
}
