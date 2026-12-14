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
