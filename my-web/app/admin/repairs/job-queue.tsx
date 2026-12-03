"use client";

import Link from "next/link";
import { useState } from "react";
import { canSet, canWork, type Operator } from "./permissions";
import { jobNumber, stageOf, workflow } from "./model";
import type { RepairJob } from "./store";

const date = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium" });

export function JobQueue({ jobs, actor }: { jobs: RepairJob[]; actor: Operator }) {
  const [selected, setSelected] = useState<number | null>(null);
  const [mine, setMine] = useState(!actor.owner);
  const [query, setQuery] = useState("");
  const stage = selected === null ? null : workflow[selected];
  const term = query.trim().toLowerCase();
  const queue = mine ? jobs.filter(job => canWork(actor, job.status)) : jobs;
  const visible = queue.filter(job => (!stage || stageOf(job.status) === stage) &&
    [jobNumber(job.id), job.customer, job.equipment, job.serial].some(value => value.toLowerCase().includes(term)));
  return <div className="workflow-dashboard">
    <nav className="workflow-rail" aria-label="กรองใบงานตามขั้นตอน">
      <h2>ขั้นตอนงานซ่อม</h2>
      {!actor.owner && <label><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} /> งานที่ฝ่ายฉันต้องทำ</label>}
      <button type="button" aria-pressed={selected === null} onClick={() => setSelected(null)}>
        <span>ใบงานทั้งหมด</span><b>{queue.length}</b>
      </button>
      {workflow.map((item, i) => <button key={item.title} type="button" aria-pressed={selected === i} onClick={() => setSelected(i)}>
        <span><small>{i + 1}</small>{item.title}</span><b>{queue.filter(job => stageOf(job.status) === item).length}</b>
      </button>)}
    </nav>
    <section className="queue-panel">
      {stage && <div className="queue-guide">
        <div><strong>{stage.role}</strong><p>{stage.activity}</p></div>
        <p><b>เอกสาร / ระบบ</b> {stage.records.join(" · ")}</p>
      </div>}
      <div className="queue-toolbar"><h2>{stage?.title ?? "ใบงานทั้งหมด"} <small>{visible.length}</small></h2>
        <input type="search" aria-label="ค้นหาใบงาน" placeholder="ค้นหาเลขงาน ลูกค้า รุ่น หรือ S/N" value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      {visible.length ? <div className="queue-table"><table>
        <thead><tr><th>ใบงาน / เครื่องมือ</th><th>ลูกค้า</th><th>สถานะล่าสุด</th><th>อัปเดต</th></tr></thead>
        <tbody>{visible.map(job => <tr key={job.id}>
          <td><Link href={`/admin?job=${job.id}`}><span className="job-number">{jobNumber(job.id)}</span><strong>{job.equipment}</strong></Link></td>
          <td>{job.customer}</td><td><span className="repair-status">{job.status}</span></td>
          <td><time dateTime={job.updated}>{date.format(new Date(job.updated))}</time></td>
        </tr>)}</tbody>
      </table></div> : <div className="queue-empty">
        <h3>{term ? "ไม่พบใบงานที่ค้นหา" : stage ? "ยังไม่มีใบงานในขั้นตอนนี้" : "ยังไม่มีใบงานซ่อม"}</h3>
        {term ? <button className="repair-link" onClick={() => setQuery("")}>ล้างคำค้นหา</button>
          : !stage && canSet(actor,"รับเครื่องแล้ว") && <Link className="repair-link" href="/admin?job=new">เปิดใบงานซ่อมใบแรก</Link>}
      </div>}
    </section>
  </div>;
}
