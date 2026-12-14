import type { CSSProperties } from "react";
import { timelinessLabels } from "./repairs/dashboard-model";
import { scaleMarks } from "./scale-model";
import "./scale.css";

/** The 8-stage scale: passed stages teal, an amber needle on the current one, a stage title under every cell. */
export function Scale({ stage, daysInStage = 0, animate = false, label }: { stage: number; daysInStage?: number; animate?: boolean; label?: string }) {
  const marks = scaleMarks(stage, daysInStage);
  const current = marks.findIndex(mark => mark.state === "current");
  const needle = { "--needle": `${((current + .5) / marks.length) * 100}%` } as CSSProperties;
  return <div className={animate ? "scale scale-animate" : "scale"} role="img" style={needle}
    aria-label={label ?? `ขั้นที่ ${current + 1} จาก ${marks.length}: ${marks[current].title}`}>
    <ol className="scale-cells">
      {marks.map(mark => <li key={mark.title} className={`scale-cell ${mark.state}`}>
        <span className="scale-ticks">
          {Array.from({ length: mark.ticks }, (_, i) => <i key={i} />)}
          {Array.from({ length: mark.lateTicks }, (_, i) => <i key={`late-${i}`} className="late" />)}
        </span>
        <span className="scale-title">{mark.title}</span>
      </li>)}
    </ol>
    <span className="scale-needle" />
  </div>;
}

type SummaryRow = { title: string; limit: number; onTime: number; near: number; late: number };

/** Open jobs per stage, split on time / near the limit / late, with the numbers written out (never colour alone). */
export function ScaleSummary({ rows }: { rows: SummaryRow[] }) {
  const widest = Math.max(1, ...rows.map(row => row.onTime + row.near + row.late));
  const totals = rows.reduce((sum, row) => ({ onTime: sum.onTime + row.onTime, near: sum.near + row.near, late: sum.late + row.late }), { onTime: 0, near: 0, late: 0 });
  const parts = (row: Pick<SummaryRow, "onTime" | "near" | "late">) => (["onTime", "near", "late"] as const)
    .filter(key => row[key] > 0).map(key => `${timelinessLabels[key]} ${row[key]}`).join(" · ");
  return <div className="scale-summary">
    <ol>{rows.map((row, index) => {
      const total = row.onTime + row.near + row.late;
      return <li key={row.title}>
        <span className="scale-summary-name">{index + 1}. {row.title}<small>เกณฑ์ {row.limit} วัน</small></span>
        <span className="scale-summary-bar" style={{ width: `${(total / widest) * 100}%` }} aria-hidden="true">
          {row.onTime > 0 && <i className="on-time" style={{ flexGrow: row.onTime }} />}
          {row.near > 0 && <i className="near" style={{ flexGrow: row.near }} />}
          {row.late > 0 && <i className="late" style={{ flexGrow: row.late }} />}
        </span>
        <span className="scale-summary-count"><b>{total}</b>{total > 0 && <small>{parts(row)}</small>}</span>
      </li>;
    })}</ol>
    <p className="scale-summary-legend">
      <span><i className="on-time" />{timelinessLabels.onTime} {totals.onTime}</span>
      <span><i className="near" />{timelinessLabels.near} {totals.near}</span>
      <span><i className="late" />{timelinessLabels.late} {totals.late}</span>
    </p>
  </div>;
}
