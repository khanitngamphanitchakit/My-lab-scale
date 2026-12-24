import { describe, expect, it } from "vitest";
import { jobTimings, stageText, timingText } from "@/app/admin/repairs/dashboard-model";

const now = Date.UTC(2026, 11, 14, 5);
const hour = 3_600_000, day = 24 * hour;
const iso = (t: number) => new Date(t).toISOString();
const job = (status: string, updated = now) => ({ id: 1, status, updated: iso(updated) });
const entered = (status: string, at: number) => [{ job_id: 1, status, created_at: iso(at) }];

describe("stage timing", () => {
  it("a job 7 days into a 5-day stage reads เกิน 2 วัน (7 จาก 5 วัน)", () => {
    const t = jobTimings([job("กำลังซ่อม")], entered("กำลังซ่อม", now - 7 * day + hour), now)[1];
    expect(t.state).toBe("late");
    expect(timingText(t)).toBe("เกิน 2 วัน (7 จาก 5 วัน)");
  });

  it("half a day left reads เหลือ 1 วัน", () => {
    const t = jobTimings([job("พร้อมส่งคืน")], entered("พร้อมส่งคืน", now - 12 * hour), now)[1];
    expect(t.state).toBe("near");
    expect(timingText(t)).toBe("เหลือ 1 วัน");
  });

  it("on time reads days of limit", () => {
    const t = jobTimings([job("วิเคราะห์อาการแล้ว")], entered("วิเคราะห์อาการแล้ว", now - 26 * hour), now)[1];
    expect(t.state).toBe("onTime");
    expect(timingText(t)).toBe("1 จาก 3 วัน");
  });

  it("falls back to the job's last update when history has no entry in this stage", () => {
    const t = jobTimings([job("กำลังซ่อม", now - 2 * day)], [], now)[1];
    expect(timingText(t)).toBe("2 จาก 5 วัน");
  });

  it("closed jobs have no timing", () => {
    expect(jobTimings([job("ปิดงานแล้ว")], [], now)[1]).toBeUndefined();
    expect(timingText(undefined)).toBe("ปิดงานแล้ว");
  });

  it("stage text numbers the stage out of 8", () => {
    expect(stageText("กำลังซ่อม")).toBe("ซ่อมและควบคุมคุณภาพ (4/8)");
    expect(stageText("รับเครื่องแล้ว")).toBe("รับแจ้งและตรวจรับ (1/8)");
  });
});

describe("queue order", () => {
  it("late jobs come first, biggest overrun first, others keep their order", async () => {
    const { queueOrder } = await import("@/app/admin/repairs/queue-order");
    const t = (state: "onTime" | "near" | "late", overDays = 0) => ({ stage: 3, days: 0, limit: 5, state, overDays, daysLeft: 0, left: 0 });
    const timings = { 1: t("onTime"), 2: t("late", 1), 3: t("near"), 4: t("late", 5) };
    expect(queueOrder([1, 2, 3, 4, 5].map(id => ({ id })), timings).map(job => job.id)).toEqual([4, 2, 3, 1, 5]);
  });
});

describe("job page waiting panel", () => {
  it("waiting title", async () => {
    const { waitingTitle } = await import("@/app/admin/repairs/job-panel");
    expect(waitingTitle({ closed: true, waitingOn: null, role: "ช่างเทคนิค" })).toBe("ปิดงานแล้ว");
    expect(waitingTitle({ closed: false, waitingOn: { title: "รอฝ่ายบริการลูกค้าส่งมอบเครื่อง" }, role: "ช่างเทคนิค" })).toBe("รอฝ่ายบริการลูกค้าส่งมอบเครื่อง");
    expect(waitingTitle({ closed: false, waitingOn: null, role: "ช่างเทคนิค" })).toBe("รอช่างเทคนิค");
  });
});

describe("job page view", () => {
  it("an analysed job opened from the analysis menu shows the full job page", async () => {
    const { jobViewMode } = await import("@/app/admin/repairs/job-panel");
    expect(jobViewMode({ filter: "analysis", preAnalysis: false, customerReview: false })).toBe("default");
    expect(jobViewMode({ filter: "analysis", preAnalysis: true, customerReview: false })).toBe("menu");
    expect(jobViewMode({ filter: "quotation", preAnalysis: false, customerReview: false })).toBe("menu");
    expect(jobViewMode({ filter: "all", preAnalysis: false, customerReview: true })).toBe("review");
    expect(jobViewMode({ filter: "all", preAnalysis: false, customerReview: false })).toBe("default");
  });
});

describe("part requests in ต้องทำตอนนี้", () => {
  it("only while the job is in the parts stage, or in repair for the person repairing it", async () => {
    const { partsNow } = await import("@/app/admin/repairs/job-panel");
    const { waitingStatus } = await import("@/app/admin/repairs/permissions");
    const tech = { username: "t", owner: false, roles: ["technician" as const] };
    const buyer = { username: "b", owner: false, roles: ["purchasing" as const] };
    const admin = { username: "admin", owner: true, roles: [] };
    expect(partsNow(tech, waitingStatus(2))).toBe(true);
    expect(partsNow(buyer, waitingStatus(2))).toBe(true);
    expect(partsNow(tech, "กำลังซ่อม")).toBe(true);
    expect(partsNow(buyer, "กำลังซ่อม")).toBe(false);
    for (const status of [waitingStatus(4), waitingStatus(5), waitingStatus(6), "ออกใบแจ้งหนี้แล้ว"])
      for (const actor of [tech, buyer, admin]) expect(partsNow(actor, status), `${actor.username} ${status}`).toBe(false);
  });
});
