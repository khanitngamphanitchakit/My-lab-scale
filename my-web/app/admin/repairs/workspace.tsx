import Link from "next/link";
import type { ReactNode } from "react";
import Image from "next/image";
import { RepairForm } from "./form";
import { QuotationPanel, QuotationProvider } from "./quotation-panel";
import { newQuotation, emptyLine, money } from "./quotation";
import { QuoteDecision } from "./quote-decision";
import { InspectionBill } from "./inspection-bill";
import { canEditQuotation, canViewBilling } from "./permissions";
import { inspectionPending, jobNumber, stageOf, workflow } from "./model";
import { canWork, canSet, canManageIntake, correctionTargets, invoicedStatus, matchesQueue, waitingStatus, type Operator, type QueueFilter } from "./permissions";
import { IntakeEditor } from "./intake-editor";
import { JobQueue } from "./job-queue";
import { CustomerReview } from "./customer-review";
import { readJob, type RepairJob } from "./store";
import { Icon } from "../shell";
import "./workspace.css";

const dayFormat = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium" });
const baht = new Intl.NumberFormat("th-TH", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const timeFormat = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" });
const stamp = (iso: string) => { const d = new Date(iso); return `${dayFormat.format(d)} · ${timeFormat.format(d)} น.`; };

const icons = {
  back: "M19 12H5m7 7-7-7 7-7",
  check: "M20 6 9 17l-5-5",
  clock: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l4 2",
};

function PageHead({ title, lead, back = true, children }: { title: string; lead: string; back?: boolean; children?: ReactNode }) {
  return <header className="page-head">
    <div><h1>{title}</h1><p>{lead}</p></div>
    <div className="page-actions">{children}{back && <Link className="ghost-button" href="/admin"><Icon d={icons.back} size={16} />กลับไปรายการ</Link>}</div>
  </header>;
}

export async function RepairWorkspace({ actor, jobs, filter, selected, customerReview, editIntake }: {
  actor: Operator; jobs: RepairJob[]; filter: QueueFilter; selected?: string; customerReview: boolean; editIntake: boolean;
}) {
  const canOpen = canSet(actor, "รับเครื่องแล้ว");
  const quotationMenu = filter === "quotation";
  if (selected === "new" && !canOpen) return <section className="repair-work"><PageHead title="บัญชีนี้เปิดใบงานไม่ได้" lead="ติดต่อผู้ดูแลระบบเพื่อขอสิทธิ์ฝ่ายบริการลูกค้า" /></section>;
  if (selected === "new") return <section className="repair-work">
    <PageHead title="รับเครื่องเข้าซ่อม" lead="กรอกข้อมูลลูกค้า เครื่อง และอาการที่แจ้ง ระบบจะออกเลข Job อัตโนมัติเมื่อบันทึกสำเร็จ" />
    <div className="surface form-card"><RepairForm actor={actor} /></div>
  </section>;

  if (selected) {
    const id = Number(selected);
    const detail = Number.isSafeInteger(id) && id > 0 ? await readJob(id) : null;
    if (!detail) return <section className="repair-work"><PageHead title="ไม่พบใบงานนี้" lead="ใบงานอาจถูกลบหรือเลขใบงานไม่ถูกต้อง" /></section>;
    const { job, entries, photos, revisions } = detail;
    const fee = job.inspection_satang;
    const inspection = fee != null;
    const bill = inspection ? entries.find(entry => entry.kind === "ใบแจ้งหนี้ค่าตรวจเช็ค") : undefined;
    if (filter === "billing" && (canSet(actor, invoicedStatus) || bill)) return <section className="repair-work">
      <PageHead title={`ออกบิล · ${jobNumber(id)}`} lead={`${job.customer} · ${job.equipment}`} back={false}>
        <Link className="ghost-button" href="/admin?queue=billing">กลับไปคิวออกบิล</Link>
      </PageHead>
      {bill && fee != null ? <InspectionBill number={bill.reference!} jobNumber={jobNumber(id)}
        company={detail.quotation?.quote.company || job.customer} equipment={job.equipment} date={bill.created_at} fee={fee} />
        : <div className="surface form-card">{inspection && <h2>ค่าตรวจเช็ค · {money(fee)} บาท</h2>}
          {matchesQueue(actor, job.status, "billing")
            ? <RepairForm key={entries[0].id} billing inspection={inspection} actor={actor} job={id} latest={entries[0].id} status={job.status} />
            : <p>ใบงานนี้อยู่นอกคิวออกบิล สถานะปัจจุบันคือ {job.status}</p>}</div>}
    </section>;
    const oldestFirst = [...entries].reverse();
    const first = oldestFirst[0];
    const current = stageOf(job.status) ?? workflow[0];
    const currentIndex = workflow.indexOf(current);
    const closed = job.status === "ปิดงานแล้ว";
    const waiting = job.status.startsWith("รอเริ่มขั้นตอน");
    const doneCount = closed ? workflow.length : currentIndex;
    const tone = closed ? "done" : waiting ? "waiting" : "active";
    const latest = entries[0];
    const estimate = entries.find(entry => entry.amount_satang !== null);
    const quotation = detail.quotation ?? {version:0, quote:newQuotation(job.customer,"QT-"+jobNumber(id),
      new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Bangkok"}).format(new Date()))};
    if (!detail.quotation && estimate && estimate.amount_satang !== null) {
      quotation.quote.lines.push({...emptyLine(), description:estimate.note, price:(estimate.amount_satang / 100).toFixed(2), vatEnabled:true});
    }
    const panel = <QuotationPanel job={id} editable={canEditQuotation(actor)} locked={inspection}>
      {canEditQuotation(actor) && <QuoteDecision job={job} />}
    </QuotationPanel>;

    return <QuotationProvider key={id} initial={quotation}><section className="repair-work">
      {quotationMenu ? <PageHead title="ออกใบเสนอราคา" lead={`เลข Job ${jobNumber(id)}`} back={false}>
        <Link className="ghost-button" href="/admin?queue=quotation">กลับไปเลือกใบงาน</Link>
      </PageHead> : <PageHead title={`เลข Job ${jobNumber(job.id)}`} lead={job.status === waitingStatus(1)
        ? "รับเครื่องแล้ว ส่งเข้าคิวช่างเทคนิคเพื่อตรวจอาการแล้ว" : "ติดตามความคืบหน้าและบันทึกสถานะงานซ่อม"} />}

      <article className="job-summary">
        <div className="job-summary-head">
          <div>
            {job.serial && <p className="job-number">S/N {job.serial}</p>}
            <h2>{job.equipment}</h2>
          </div>
          <span className={`status-pill ${tone}`}>{job.status}</span>
        </div>
        <dl className="job-facts">
          <div><dt>ลูกค้า</dt><dd>{job.customer}</dd></div>
          <div><dt>อาการที่แจ้ง</dt><dd title={first.note}>{first.note}</dd></div>
          <div><dt>ผู้รับผิดชอบขั้นตอนนี้</dt><dd>{job.status === waitingStatus(1) ? "ช่างเทคนิค" : closed ? "ปิดงานแล้ว" : current.role}</dd></div>
          <div><dt>วันที่รับแจ้ง</dt><dd><time dateTime={first.created_at}>{stamp(first.created_at)}</time></dd></div>
        </dl>
      </article>
      {inspection && <div className="info-note">ยกเลิกซ่อม · ค่าตรวจเช็ค {money(fee)} บาท{" "}
        {((bill && canViewBilling(actor)) || (job.status === inspectionPending && canSet(actor,invoicedStatus))) &&
          <Link className="repair-link" href={`/admin?queue=billing&job=${id}`}>{bill ? "ดูบิลค่าตรวจเช็ค" : "ออกบิลค่าตรวจเช็ค"}</Link>}
      </div>}

      {quotationMenu ? panel : <>
      {!customerReview && canManageIntake(actor) && <IntakeEditor key={job.id} job={job}
        open={editIntake} note={first.note} reference={first.reference ?? ""} />}

      {actor.owner && <nav className="job-views" aria-label="ข้อมูลใบงาน">
        <Link href={`/admin?job=${id}`} aria-current={!customerReview ? "page" : undefined}>บันทึกภายใน</Link>
        <Link href={`/admin?job=${id}&view=review`} aria-current={customerReview ? "page" : undefined}>ข้อมูลสำหรับลูกค้า</Link>
      </nav>}

      {customerReview ? <div className="surface">
        <CustomerReview key={`${id}-${revisions[0]?.id ?? 0}`} job={id} source={latest.id}
          internalStatus={job.status} revisions={revisions} photos={photos.map((photo, i) => ({
            id: photo.id, label: `รูปที่ ${i + 1} · ${entries.find(entry => entry.id === photo.update_id)?.status ?? ""}`,
          }))} />
      </div> : <div className="job-layout">
        {panel}
        <div className="job-main">
          {!inspection && <section className="surface">
            <div className="surface-head">
              <div><h2>ความคืบหน้างานซ่อม</h2><p>ติดตามสถานะตั้งแต่รับแจ้งจนถึงปิดงาน</p></div>
              <span className="count-pill">เสร็จแล้ว {doneCount} / {workflow.length} ขั้นตอน</span>
            </div>
            <div className="progress-bar" aria-hidden="true">
              {workflow.map((step, i) => <span key={step.title} className={i < doneCount ? "done" : i === currentIndex && !closed ? "current" : ""} />)}
            </div>
            <ol className="stepper" aria-label="ขั้นตอนของใบงาน">
              {workflow.map((step, i) => {
                const state = i < doneCount ? "done" : i === currentIndex ? "current" : "todo";
                const inStage = oldestFirst.filter(entry => stageOf(entry.status) === step);
                const when = state === "done" ? inStage.at(-1) : inStage[0];
                return <li key={step.title} className={state} aria-current={state === "current" ? "step" : undefined}>
                  <span className="step-dot">{state === "done" ? <Icon d={icons.check} size={14} /> : i + 1}</span>
                  <div className="step-body">
                    <strong>{step.title}</strong>
                    <small>{state === "todo" || !when ? step.role
                      : <>{state === "current" ? (waiting ? "รอเริ่ม · ส่งต่อเมื่อ " : "เริ่ม ") : ""}{stamp(when.created_at)}</>}</small>
                  </div>
                  <span className="step-state">{state === "done" ? "เสร็จแล้ว" : state === "current" ? "ขั้นตอนปัจจุบัน" : "ยังไม่เริ่ม"}</span>
                </li>;
              })}
            </ol>
          </section>}

          <section className="surface" id="history">
            <div className="surface-head"><div><h2>ประวัติงานซ่อม</h2><p>บันทึกทั้งหมด {entries.length} รายการ เรียงจากล่าสุด</p></div></div>
            <ol className="repair-timeline">{entries.map(entry => <li key={entry.id}>
              <div className="timeline-meta"><time dateTime={entry.created_at}>{stamp(entry.created_at)}</time>
                {entry.username && <span>· {entry.username}</span>}</div>
              <h3>{entry.status}</h3>{!!entry.is_override && <strong>ผู้จัดการย้อนสถานะ</strong>}<p>{entry.note}</p>
              {entry.amount_satang !== null && <p>จำนวนเงินสำหรับใบเสนอราคา {baht.format(entry.amount_satang / 100)} บาท</p>}
              {entry.reference && <p className="history-reference"><strong>{entry.kind}</strong> · {entry.reference}</p>}
              <div className="repair-thumbs">{photos.filter(p => p.update_id === entry.id).map((photo, i) =>
                <a key={photo.id} href={`/admin/photos?id=${photo.id}`} target="_blank" rel="noreferrer">
                  <Image unoptimized src={`/admin/photos?id=${photo.id}`} alt={`รูปประกอบ ${entry.status} ภาพที่ ${i + 1}`} width={110} height={84} />
                </a>)}</div>
            </li>)}</ol>
          </section>
        </div>

        <aside className="job-side">
          <section className="surface update-card">
            <h2>อัปเดตสถานะ</h2>
            <p className="surface-lead">เลือกสถานะของขั้นตอนนี้แล้วบันทึกผลการดำเนินงาน</p>
            {inspection && job.status === inspectionPending && canSet(actor,invoicedStatus)
              ? <Link className="button" href={`/admin?queue=billing&job=${id}`}>ออกบิลค่าตรวจเช็ค</Link>
              : canWork(actor, job.status) && !(inspection && closed)
              ? <RepairForm inspection={inspection} actor={actor} key={latest.id} job={id} latest={latest.id} status={job.status} />
              : <p className="info-note">ใบงานอยู่ในสถานะ “{job.status}” ผู้รับผิดชอบขั้นตอนนี้จะเป็นผู้บันทึกสถานะถัดไป</p>}
          </section>
          {!inspection && actor.roles.includes("manager") && correctionTargets(job.status).length > 0 && <section className="surface">
            <h2>ย้อนสถานะกรณีพิเศษ</h2>
            <RepairForm key={latest.id} correction actor={actor} job={id} latest={latest.id} status={job.status} />
          </section>}
          <section className="surface latest-card">
            <h2><Icon d={icons.history} size={18} />การอัปเดตล่าสุด</h2>
            <p><strong>เปลี่ยนสถานะเป็น “{latest.status}”</strong></p>
            <small>{latest.username ?? "ระบบ"} • {stamp(latest.created_at)}</small>
            <a className="text-link" href="#history">ดูประวัติทั้งหมด</a>
          </section>
        </aside>
      </div>}
      </>}
    </section></QuotationProvider>;
  }

  const manage = filter === "all" && canManageIntake(actor);
  const headings = {
    quotation: ["ออกใบเสนอราคา", "เลือกใบงานเพื่อจัดทำหรือพิมพ์ใบเสนอราคา"],
    billing: ["ออกบิล", "เลือกใบงานที่รอออกใบแจ้งหนี้เพื่อดูรายละเอียด"],
  };
  const [title, lead] = filter === "billing" || filter === "quotation" ? headings[filter]
    : manage ? ["จัดการใบงานทั้งหมด", "ค้นหาใบงานเพื่อแก้ไขข้อมูลรับเครื่องหรือลบออกจากคิว"]
    : ["รายการงานซ่อม", "เลือกใบงานเพื่อดูรายละเอียดและอัปเดตสถานะ"];
  return <section className="repair-work">
    <PageHead title={title} lead={lead} back={false}>
      {filter !== "billing" && !quotationMenu && canOpen && <Link className="button" href="/admin?job=new">+ เปิดใบงานซ่อม</Link>}
    </PageHead>
    <JobQueue key={filter} jobs={jobs.filter(job => matchesQueue(actor, job.status, filter))} actor={actor} filter={filter} manage={manage} />
  </section>;
}
