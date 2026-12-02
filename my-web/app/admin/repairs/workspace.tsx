import Link from "next/link";
import Image from "next/image";
import { logout } from "../actions";
import { RepairForm } from "./form";
import { jobNumber } from "./model";
import { listJobs, readJob } from "./store";
import "./workspace.css";

const formatDate = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short",
});

export async function RepairWorkspace({ selected }: { selected?: string }) {
  if (selected === "new") return <section className="repair-work">
    <Link className="repair-back" href="/admin">กลับไปรายการงานซ่อม</Link>
    <h1>เปิดใบงานซ่อม</h1>
    <div className="repair-card form-card"><RepairForm /></div>
  </section>;

  if (selected) {
    const id = Number(selected);
    const detail = Number.isSafeInteger(id) && id > 0 ? await readJob(id) : null;
    if (!detail) return <section className="repair-work"><h1>ไม่พบใบงานนี้</h1><Link href="/admin">กลับไปรายการงานซ่อม</Link></section>;
    const { job, entries, photos } = detail;
    return <section className="repair-work">
      <Link className="repair-back" href="/admin">กลับไปรายการงานซ่อม</Link>
      <div className="job-heading"><div><p className="job-number">{jobNumber(id)}</p><h1>{job.equipment}</h1></div><span className="repair-status">{job.status}</span></div>
      <p className="job-meta">{job.customer}{job.serial && <> · หมายเลขเครื่อง {job.serial}</>}</p>
      <div className="job-columns">
        <section className="repair-card"><h2>อัปเดตงานซ่อม</h2><RepairForm key={entries[0].id} job={id} latest={entries[0].id} status={job.status} /></section>
        <section className="repair-card"><h2>ประวัติงานซ่อม</h2>
          <ol className="repair-timeline">{entries.map(entry => <li key={entry.id}>
            <time dateTime={entry.created_at}>{formatDate.format(new Date(entry.created_at))}</time>
            <h3>{entry.status}</h3><p>{entry.note}</p>
            <div className="repair-thumbs">{photos.filter(p => p.update_id === entry.id).map((photo, i) =>
              <a key={photo.id} href={`/admin/photos?id=${photo.id}`} target="_blank" rel="noreferrer">
                <Image unoptimized src={`/admin/photos?id=${photo.id}`} alt={`รูปประกอบ ${entry.status} ภาพที่ ${i+1}`} width={110} height={84} />
              </a>)}</div>
          </li>)}</ol>
        </section>
      </div>
    </section>;
  }

  const jobs = await listJobs();
  return <section className="repair-work">
    <div className="job-heading"><h1>รายการงานซ่อม</h1><div className="job-actions"><Link className="button" href="/admin?job=new">เปิดใบงานซ่อม</Link>
      <form action={logout}><button className="repair-link">ออกจากระบบ</button></form></div></div>
    <section className="repair-card job-index"><h2>ใบงานทั้งหมด ({jobs.length})</h2>
      {jobs.length === 0 ? <p className="repair-empty">ยังไม่มีใบงาน กด “เปิดใบงานซ่อม” เพื่อบันทึกรับเครื่องแรก</p>
        : <ul>{jobs.map(job => <li key={job.id}><Link href={`/admin?job=${job.id}`}>
          <div><span className="job-number">{jobNumber(job.id)}</span><h3>{job.equipment}</h3><p>{job.customer}</p></div>
          <div><span className="repair-status">{job.status}</span><time dateTime={job.updated}>{formatDate.format(new Date(job.updated))}</time></div>
        </Link></li>)}</ul>}
    </section>
  </section>;
}
