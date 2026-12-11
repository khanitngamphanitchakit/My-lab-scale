import Link from "next/link";
import { jobNumber, statusLabel } from "./model";
import type { RepairJob } from "./store";
import "./workspace.css";

const date = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" });

export function ManagerOverview({ jobs, showAll }: { jobs: RepairJob[]; showAll: boolean }) {
  const counts = new Map<string, number>();
  for (const job of jobs) counts.set(job.status, (counts.get(job.status) ?? 0) + 1);
  const open = jobs.filter(job => job.status !== "ปิดงานแล้ว").sort((a, b) => a.updated.localeCompare(b.updated));
  return <section className="repair-work">
    <header className="page-head"><h1>ภาพรวมงานซ่อม</h1>{showAll && <Link className="ghost-button" href="/admin?queue=all">ดูใบงานทั้งหมด</Link>}</header>
    <section className="surface">
      <h2>จำนวนใบงานตามสถานะ</h2>
      {counts.size ? <dl className="job-facts">{Array.from(counts, ([status, count]) =>
        <div key={status}><dt>{statusLabel(status)}</dt><dd>{count}</dd></div>)}</dl> : <p>ยังไม่มีใบงานซ่อม</p>}
    </section>
    <section className="surface"><h2>งานเปิดที่เว้นช่วงอัปเดตนานที่สุด</h2>
      {open.length ? <div className="queue-table"><table>
        <thead><tr><th>ใบงาน / เครื่องมือ</th><th>สถานะ</th><th>อัปเดตล่าสุด</th></tr></thead>
        <tbody>{open.slice(0, 10).map(job => <tr key={job.id}>
          <td><Link href={`/admin?job=${job.id}`}>{jobNumber(job.id)} · {job.equipment}</Link></td>
          <td>{statusLabel(job.status)}</td><td>{date.format(new Date(job.updated))}</td>
        </tr>)}</tbody>
      </table></div> : <p>ไม่มีใบงานที่เปิดอยู่</p>}
    </section>
  </section>;
}
