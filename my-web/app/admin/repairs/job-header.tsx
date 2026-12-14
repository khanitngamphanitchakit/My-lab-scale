import type { ReactNode } from "react";
import { stageText, timingText, type JobTiming } from "./dashboard-model";

/** Top of a job page: the instrument, its stage in words, who holds it and for how long (owner asked to drop the scale, 2026-12-14). */
export function JobHeader({ serial, equipment, status, rawStatus, tone, timing, role, facts, views }: {
  serial: string; equipment: string; status: string; rawStatus: string; tone: string; timing: JobTiming | undefined; role: string; facts: ReactNode; views?: ReactNode;
}) {
  return <article className="job-summary job-header">
    <div className="job-summary-head">
      <div>
        {serial && <p className="job-number">S/N {serial}</p>}
        <h2>{equipment}</h2>
      </div>
      <span className={`status-pill ${tone}`}>{status}</span>
    </div>
    <p className="job-header-line">
      <span>ขั้นตอน: <b>{stageText(rawStatus)}</b></span>
      <span>ผู้รับผิดชอบ: <b>{role}</b></span>
      <span className={`job-header-time ${timing?.state ?? ""}`}>{timing ? <>อยู่ขั้นนี้ {timingText(timing)}</> : timingText(timing)}</span>
    </p>
    {facts}
    {views}
  </article>;
}
