import { workflow, stageOf } from "./model";
import { canWork, type Operator } from "./permissions";

/** The "ต้องทำตอนนี้" panel's heading when this person has nothing to do on the job. */
export function waitingTitle({ closed, waitingOn, role }: { closed: boolean; waitingOn: { title: string } | null; role: string }) {
  if (closed) return "ปิดงานแล้ว";
  return waitingOn?.title ?? `รอ${role}`;
}

/**
 * Which layout a job page uses. The quotation, parts and billing menus keep their own page; the analysis
 * menu does only while the job still needs analysing (afterwards it showed the full page, as before).
 */
export function jobViewMode({ filter, preAnalysis, customerReview }: { filter: string; preAnalysis: boolean; customerReview: boolean }): "menu" | "review" | "default" {
  if (filter === "quotation" || filter === "billing" || filter === "parts" || (filter === "analysis" && preAnalysis)) return "menu";
  return customerReview ? "review" : "default";
}

/**
 * Whether the part-request form belongs in "ต้องทำตอนนี้": in the parts stage, or during repair for the person repairing.
 * Later on parts can still be requested, but the job waits for another department, so the form folds away.
 */
export function partsNow(actor: Operator, status: string): boolean {
  const stage = stageOf(status);
  return stage === workflow[2] || (stage === workflow[3] && canWork(actor, status));
}
