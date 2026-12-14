import type { JobTiming } from "./dashboard-model";

const rank = { late: 0, near: 1, onTime: 2 } as const;

/** Late jobs first (biggest overrun first), then near the limit, then the rest in the order they came. */
export function queueOrder<T extends { id: number }>(jobs: T[], timings: Record<number, JobTiming>): T[] {
  const key = (job: T) => { const t = timings[job.id]; return t ? rank[t.state] : 2; };
  return [...jobs].sort((a, b) => key(a) - key(b) || (timings[b.id]?.overDays ?? 0) - (timings[a.id]?.overDays ?? 0));
}
