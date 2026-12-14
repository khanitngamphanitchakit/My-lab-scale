import { stageLimitDays, workflow } from "./repairs/model";

/** What one stage cell of the 8-stage scale shows. */
export type StageMark = { title: string; state: "done" | "current" | "todo"; ticks: number; lateTicks: number };

// A 30-day stage (billing) or a job months late would crowd a cell; ten marks are enough to read.
const maxTicks = 10;

/** One mark per workflow stage: small ticks = the stage's day limit, red ticks = days past it on the current stage. */
export function scaleMarks(stage: number, daysInStage: number, limits: readonly number[] = stageLimitDays): StageMark[] {
  const current = Math.min(Math.max(Math.trunc(stage), 0), workflow.length - 1);
  return workflow.map(({ title }, index) => {
    const limit = limits[index];
    const late = index === current && limit !== undefined ? Math.max(0, Math.floor(daysInStage) - limit) : 0;
    return {
      title,
      state: index < current ? "done" : index === current ? "current" : "todo",
      ticks: Math.min(limit ?? 0, maxTicks),
      lateTicks: Math.min(late, maxTicks),
    };
  });
}
