import { approvedStatus, cancelledStatus, stageLimitDays, stageOf, statusLabel, workflow } from "./model";
import { awaitsQuotationResponse } from "./permissions";
import { calculateQuote, type Quotation } from "./quotation";
import type { DashboardData, HistoryEntry, RepairJob } from "./store";

const closedStatus = "ปิดงานแล้ว";
const zone = "Asia/Bangkok";
const day = 24 * 60 * 60 * 1000;
export const dayKey = (time: number | string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(time));
const monthKey = (time: number | string) => dayKey(time).slice(0, 7);

export const ranges = { week: "สัปดาห์นี้", month: "เดือนนี้", quarter: "ไตรมาสนี้" } as const;
export type Range = keyof typeof ranges;
export const parseRange = (value: unknown): Range => value === "week" || value === "quarter" ? value : "month";

/** First Bangkok calendar day of the range that contains `now`, as YYYY-MM-DD. Weeks start on Monday. */
export function rangeStart(range: Range, now: number) {
  const today = dayKey(now);
  const [year, month] = today.split("-").map(Number);
  if (range === "month") return `${today.slice(0, 7)}-01`;
  if (range === "quarter") return `${year}-${String(Math.floor((month - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  return dayKey(new Date(`${today}T12:00:00Z`).getTime() - weekday * day);
}

export type Timeliness = "onTime" | "near" | "late";
export const timelinessLabels: Record<Timeliness, string> = { onTime: "ตรงเวลา", near: "ใกล้กำหนด", late: "เกินกำหนด" };

export const stageIndex = (status: string) => Math.max(0, workflow.indexOf(stageOf(status) ?? workflow[0]));

// When the job entered the stage it is in now: the first of its latest run of updates in that stage.
function stageEntered(entries: Pick<HistoryEntry, "status" | "created_at">[], stage: number) {
  let entered: string | undefined;
  for (let i = entries.length - 1; i >= 0 && stageIndex(entries[i].status) === stage; i--) entered = entries[i].created_at;
  return entered;
}

export type JobTiming = { stage: number; days: number; limit: number; state: Timeliness; overDays: number; daysLeft: number; left: number };

/** How long each open job has been in its current stage, against that stage's day limit. Closed jobs are left out. */
export function jobTimings(jobs: Pick<RepairJob, "id" | "status" | "updated">[], history: Pick<HistoryEntry, "job_id" | "status" | "created_at">[], now: number): Record<number, JobTiming> {
  const historyOf = new Map<number, Pick<HistoryEntry, "job_id" | "status" | "created_at">[]>();
  for (const entry of history) {
    const list = historyOf.get(Number(entry.job_id)) ?? [];
    list.push(entry);
    historyOf.set(Number(entry.job_id), list);
  }
  const timings: Record<number, JobTiming> = {};
  for (const job of jobs) {
    if (job.status === closedStatus) continue;
    const stage = stageIndex(job.status);
    const limit = stageLimitDays[stage] ?? 30;
    const entered = stageEntered(historyOf.get(job.id) ?? [], stage) ?? job.updated;
    const left = new Date(entered).getTime() + limit * day - now;
    const state: Timeliness = left < 0 ? "late" : left <= day ? "near" : "onTime";
    const overDays = state === "late" ? Math.ceil(-left / day) : 0;
    timings[job.id] = { stage, limit, state, left, overDays,
      daysLeft: left > 0 ? Math.max(1, Math.ceil(left / day)) : 0,
      days: state === "late" ? limit + overDays : Math.max(0, Math.floor((now - new Date(entered).getTime()) / day)) };
  }
  return timings;
}

/** The stage a status belongs to, numbered out of 8, e.g. "ซ่อมและควบคุมคุณภาพ (4/8)". */
export function stageText(status: string) {
  const index = stageIndex(status);
  return `${workflow[index].title} (${index + 1}/${workflow.length})`;
}

/** The time a job has spent in its stage, in words (the colour dot is only decoration). */
export function timingText(timing: JobTiming | undefined) {
  if (!timing) return "ปิดงานแล้ว";
  if (timing.state === "late") return `เกิน ${timing.overDays} วัน (${timing.days} จาก ${timing.limit} วัน)`;
  if (timing.state === "near") return `เหลือ ${timing.daysLeft} วัน`;
  return `${timing.days} จาก ${timing.limit} วัน`;
}

export type AttentionItem = { id: number; equipment: string; customer: string; stage: string; status: string;
  state: "late" | "near"; overdueDays: number; hoursLeft: number; idleDays: number };

export type DashboardView = {
  range: Range;
  open: number; closed: number; receivedInRange: number; closedInRange: number;
  counts: Record<Timeliness, number>;
  deliveries: { remaining: number; done: number };
  quotesWaiting: { count: number; satang: number };
  awaitingPayment: { count: number; satang: number };
  money: { accepted: { count: number; satang: number }; declined: number; paid: { count: number; satang: number }; averageDays: number | null; acceptance: number | null };
  attention: AttentionItem[];
  pipeline: { title: string; limit: number; onTime: number; near: number; late: number }[];
  trend: { month: string; label: string; received: number; closed: number }[];
};

const shortMonth = new Intl.DateTimeFormat("th-TH", { month: "short", timeZone: "UTC" });

export function buildDashboard(jobs: RepairJob[], data: DashboardData, range: Range): DashboardView {
  const { now } = data;
  const today = dayKey(now), start = rangeStart(range, now);
  const inRange = (iso: string | null) => !!iso && dayKey(iso) >= start;
  const open = jobs.filter(job => job.status !== closedStatus);

  // Timeliness against each stage's limit; near = due within a day.
  const timing = new Map(Object.entries(jobTimings(open, data.history, now)).map(([id, t]) => [Number(id), t]));
  const counts = { onTime: 0, near: 0, late: 0 };
  for (const { state } of timing.values()) counts[state]++;

  const attention = open.flatMap(job => {
    const t = timing.get(job.id)!;
    if (t.state === "onTime") return [];
    return [{ id: job.id, equipment: job.equipment, customer: job.customer, stage: workflow[t.stage].title, status: statusLabel(job.status),
      state: t.state, overdueDays: t.left < 0 ? Math.ceil(-t.left / day) : 0, hoursLeft: t.left > 0 ? Math.ceil(t.left / 3_600_000) : 0,
      idleDays: Math.max(0, Math.floor((now - new Date(job.updated).getTime()) / day)) } satisfies AttentionItem];
  }).sort((a, b) => a.state === b.state ? (b.overdueDays - a.overdueDays || a.hoursLeft - b.hoursLeft) : a.state === "late" ? -1 : 1);

  // Amounts: the invoice when one was issued, otherwise the quotation total.
  const quoted = new Map<number, number>();
  for (const { job_id, contents } of data.quotes) {
    try {
      const total = calculateQuote(JSON.parse(contents) as Quotation)?.total;
      if (total) quoted.set(Number(job_id), total);
    } catch { /* A quotation that cannot be read is left out of the sums. */ }
  }
  const invoiced = new Map(data.invoices.map(row => [Number(row.job_id), Number(row.total_satang)]));
  const amount = (id: number) => invoiced.get(id) ?? quoted.get(id) ?? 0;
  const sum = (ids: number[]) => ({ count: ids.length, satang: ids.reduce((total, id) => total + amount(id), 0) });

  const waiting = open.filter(job => awaitsQuotationResponse(job.status)).map(job => job.id);
  const unpaid = open.filter(job => job.status === "ออกใบแจ้งหนี้แล้ว" || job.status === "รอชำระเงิน").map(job => job.id);
  const decided = (status: string) => data.dates.filter(row => row.decision === status && inRange(row.decided)).map(row => Number(row.job_id));
  const accepted = decided(approvedStatus), declined = decided(cancelledStatus);
  const paidIds = [...new Set(data.history.filter(entry => entry.status === "รับชำระแล้ว" && inRange(entry.created_at)).map(entry => Number(entry.job_id)))];
  const closedRows = data.dates.filter(row => inRange(row.closed));
  const averageDays = closedRows.length
    ? Math.round(closedRows.reduce((total, row) => total + (new Date(row.closed!).getTime() - new Date(row.opened).getTime()) / day, 0) / closedRows.length * 10) / 10
    : null;

  const doneToday = (status: string) => new Set(data.history.filter(entry => entry.status === status && dayKey(entry.created_at) === today).map(entry => Number(entry.job_id))).size;

  const pipeline = workflow.slice(0, -1).map((stage, index) => {
    const here = [...timing.values()].filter(t => t.stage === index);
    return { title: stage.title, limit: stageLimitDays[index] ?? 30,
      onTime: here.filter(t => t.state === "onTime").length, near: here.filter(t => t.state === "near").length, late: here.filter(t => t.state === "late").length };
  });

  const [year, month] = today.split("-").map(Number);
  const trend = Array.from({ length: 6 }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 6 + i, 1));
    const key = date.toISOString().slice(0, 7);
    return { month: key, label: shortMonth.format(date),
      received: data.dates.filter(row => monthKey(row.opened) === key).length,
      closed: data.dates.filter(row => row.closed && monthKey(row.closed) === key).length };
  });

  return {
    range, open: open.length, closed: jobs.length - open.length,
    receivedInRange: data.dates.filter(row => inRange(row.opened)).length, closedInRange: closedRows.length,
    counts,
    deliveries: { done: doneToday("ส่งมอบแล้ว"), remaining: open.filter(job => stageIndex(job.status) === 5 && job.status !== "ส่งมอบแล้ว").length },
    quotesWaiting: sum(waiting), awaitingPayment: sum(unpaid),
    money: { accepted: sum(accepted), declined: declined.length, paid: sum(paidIds), averageDays,
      acceptance: accepted.length + declined.length ? Math.round((accepted.length / (accepted.length + declined.length)) * 100) : null },
    attention, pipeline, trend,
  };
}

/** One row per job, newest first: the job's latest recorded step. */
export function latestPerJob<T extends { job_id: number }>(rows: T[], limit: number) {
  const seen = new Set<number>();
  return rows.filter(row => !seen.has(Number(row.job_id)) && seen.add(Number(row.job_id))).slice(0, limit);
}
