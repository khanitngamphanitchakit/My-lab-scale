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
