import Link from "next/link";
import { jobNumber, statusLabel } from "./model";
import { buildDashboard } from "./dashboard-model";
import type { DashboardData, RepairJob } from "./store";
import { ScaleSummary } from "../scale";
import "./workspace.css";

const date = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" });

export function ManagerOverview({ jobs, data, showAll }: { jobs: RepairJob[]; data: DashboardData; showAll: boolean }) {
  // Only the per-stage split is used here; the range does not affect it.
  const { pipeline } = buildDashboard(jobs, data, "month");
  const open = jobs.filter(job => job.status !== "ปิดงานแล้ว").sort((a, b) => a.updated.localeCompare(b.updated));
  return <section className="repair-work">
    <header className="page-head"><h1>ภาพรวมงานซ่อม</h1>{showAll && <Link className="ghost-button" href="/admin?queue=all">ดูใบงานทั้งหมด</Link>}</header>
    <section className="surface">
      <h2>งานเปิดแยกตามขั้นตอน</h2>
      {open.length ? <ScaleSummary rows={pipeline} /> : <p>ยังไม่มีใบงานที่เปิดอยู่</p>}
    </section>
    <section className="surface"><h2>งานเปิดที่เว้นช่วงอัปเดตนานที่สุด</h2>
      {open.length ? <div className="queue-table"><table>
        <thead><tr><th>ใบงาน / เครื่องมือ</th><th>สถานะ</th><th>อัปเดตล่าสุด</th></tr></thead>
        <tbody>{open.slice(0, 10).map(job => <tr key={job.id}>
          <td><Link href={`/admin?job=${job.id}`}>{jobNumber(job.id)} · {job.equipment}</Link></td>
          <td data-label="สถานะ">{statusLabel(job.status)}</td><td data-label="อัปเดตล่าสุด">{date.format(new Date(job.updated))}</td>
        </tr>)}</tbody>
      </table></div> : <p>ไม่มีใบงานที่เปิดอยู่</p>}
    </section>
  </section>;
}
