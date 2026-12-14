import type { ReactNode } from "react";
import { Scale } from "../scale";
import { timingText, type JobTiming } from "./dashboard-model";

/** Top of a job page (spec 6.4): the instrument, the 8-stage scale, who holds it and for how long. */
export function JobHeader({ serial, equipment, status, tone, timing, role, facts, views }: {
  serial: string; equipment: string; status: string; tone: string; timing: JobTiming | undefined; role: string; facts: ReactNode; views?: ReactNode;
}) {
  return <article className="job-summary job-header">
    <div className="job-summary-head">
      <div>
        {serial && <p className="job-number">S/N {serial}</p>}
        <h2>{equipment}</h2>
      </div>
      <span className={`status-pill ${tone}`}>{status}</span>
    </div>
    <Scale stage={timing?.stage ?? 7} daysInStage={timing?.days ?? 0} />
    <p className="job-header-line">
      <span>ผู้รับผิดชอบ: <b>{role}</b></span>
      <span className={`job-header-time ${timing?.state ?? ""}`}>{timing ? <>อยู่ขั้นนี้ {timingText(timing)}</> : timingText(timing)}</span>
    </p>
    {facts}
    {views}
  </article>;
}
