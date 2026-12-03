import Link from "next/link";
import Image from "next/image";
import { logout } from "../actions";
import { RepairForm } from "./form";
import { jobNumber, stageOf, workflow } from "./model";
import { canWork, canSet, roleNames, type Operator } from "./permissions";
import { JobQueue } from "./job-queue";
import { CustomerReview } from "./customer-review";
import { listJobs, readJob } from "./store";
import "./workspace.css";

const formatDate = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short",
});

export async function RepairWorkspace({ actor, selected, customerReview }: { actor: Operator; selected?: string; customerReview: boolean }) {
  const canOpen = canSet(actor,"รับเครื่องแล้ว");
  if (selected === "new" && !canOpen) return <section className="repair-work"><h1>บัญชีนี้เปิดใบงานไม่ได้</h1><Link href="/admin">กลับไปรายการงานซ่อม</Link></section>;
  if (selected === "new") return <section className="repair-work">
    <Link className="repair-back" href="/admin">กลับไปรายการงานซ่อม</Link>
    <h1>เปิดใบงานซ่อม</h1>
    <div className="repair-card form-card"><RepairForm actor={actor} /></div>
  </section>;

  if (selected) {
    const id = Number(selected);
    const detail = Number.isSafeInteger(id) && id > 0 ? await readJob(id) : null;
    if (!detail) return <section className="repair-work"><h1>ไม่พบใบงานนี้</h1><Link href="/admin">กลับไปรายการงานซ่อม</Link></section>;
    const { job, entries, photos, revisions } = detail;
    const current = stageOf(job.status);
    return <section className="repair-work">
      <Link className="repair-back" href="/admin">กลับไปรายการงานซ่อม</Link>
      <div className="job-heading"><div><p className="job-number">{jobNumber(id)}</p><h1>{job.equipment}</h1></div><span className="repair-status">{job.status}</span></div>
      <p className="job-meta">{job.customer}{job.serial && <> · หมายเลขเครื่อง {job.serial}</>}</p>
      <ol className="job-progress" aria-label="ขั้นตอนของใบงาน">
        {workflow.map((step, index) => <li key={step.title} aria-current={step === current ? "step" : undefined}
          className={entries.some(entry => step.options.includes(entry.status)) ? "visited" : ""}>
          <span>{index + 1}</span>{step.title}
        </li>)}
      </ol>
      <nav className="job-views" aria-label="ข้อมูลใบงาน">
        <Link href={`/admin?job=${id}`} aria-current={!customerReview ? "page" : undefined}>บันทึกภายใน</Link>
        {actor.owner && <Link href={`/admin?job=${id}&view=review`} aria-current={customerReview ? "page" : undefined}>ข้อมูลสำหรับลูกค้า</Link>}
      </nav>
      {customerReview ? <CustomerReview key={`${id}-${revisions[0]?.id ?? 0}`} job={id} source={entries[0].id}
        internalStatus={job.status} revisions={revisions} photos={photos.map((photo,i) => ({
          id: photo.id, label: `รูปที่ ${i+1} · ${entries.find(entry => entry.id === photo.update_id)?.status ?? ""}`,
        }))} /> : <div className="job-columns">
        <section className="repair-card"><h2>อัปเดตงานซ่อม</h2>{canWork(actor,job.status) ? <RepairForm actor={actor} key={entries[0].id} job={id} latest={entries[0].id} status={job.status} /> : <p>ใบงานอยู่ในสถานะ “{job.status}” บัญชีนี้ดูประวัติได้</p>}</section>
        <section className="repair-card"><h2>ประวัติงานซ่อม</h2>
          <ol className="repair-timeline">{entries.map(entry => <li key={entry.id}>
            <time dateTime={entry.created_at}>{formatDate.format(new Date(entry.created_at))}</time>
            {entry.username && <small className="review-author">ผู้บันทึก · {entry.username}</small>}<h3>{entry.status}</h3><p>{entry.note}</p>
            {entry.reference && <p className="history-reference"><strong>{entry.kind}</strong> · {entry.reference}</p>}
            <div className="repair-thumbs">{photos.filter(p => p.update_id === entry.id).map((photo, i) =>
              <a key={photo.id} href={`/admin/photos?id=${photo.id}`} target="_blank" rel="noreferrer">
                <Image unoptimized src={`/admin/photos?id=${photo.id}`} alt={`รูปประกอบ ${entry.status} ภาพที่ ${i+1}`} width={110} height={84} />
              </a>)}</div>
          </li>)}</ol>
        </section>
      </div>}
    </section>;
  }

  const jobs = await listJobs();
  return <section className="repair-work">
    <header className="desk-header">
      <div><h1>รายการงานซ่อม</h1><p>{actor.username} · {actor.owner ? "ผู้ดูแลระบบ" : actor.roles.map(r => roleNames[r]).join(" / ")}</p></div>
      <div className="job-actions">{canOpen && <Link className="button" href="/admin?job=new">เปิดใบงานซ่อม</Link>}{actor.owner && <Link href="/admin?view=accounts">บัญชีพนักงาน</Link>}
        <form action={logout}><button className="repair-link">ออกจากระบบ</button></form>
      </div>
    </header>
    <JobQueue jobs={jobs} actor={actor} />
  </section>;
}
