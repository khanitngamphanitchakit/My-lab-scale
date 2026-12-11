import Link from "next/link";
import { approvedStatus, cancelledStatus, jobNumber, stageLimitDays, stageOf, statusLabel, workflow } from "./model";
import { awaitsQuotationResponse, hasAccess, matchesQueue, type Operator } from "./permissions";
import { calculateQuote, money, type Quotation } from "./quotation";
import type { DashboardData, HistoryEntry, RepairJob } from "./store";
import "./workspace.css";
import "./dashboard.css";

const closedStatus = "ปิดงานแล้ว";
const zone = "Asia/Bangkok";
const monthKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit" }).format(new Date(iso));
const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(iso));
const longDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: zone });
const relative = new Intl.RelativeTimeFormat("th", { numeric: "auto" });
const day = 24 * 60 * 60 * 1000;

function ago(iso: string, now: number) {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60000);
  if (minutes > -60) return relative.format(minutes, "minute");
  if (minutes > -24 * 60) return relative.format(Math.round(minutes / 60), "hour");
  return relative.format(Math.round(minutes / (24 * 60)), "day");
}

// Timeliness against each stage's limit. A validated three-color order; every slice also carries its name and count.
const timeliness = [
  { key: "onTime", label: "ตรงเวลา", color: "var(--success)" },
  { key: "near", label: "ใกล้กำหนด (เหลือ 1 วัน)", color: "var(--warning)" },
  { key: "late", label: "เกินกำหนด", color: "var(--danger)" },
] as const;
type Timeliness = (typeof timeliness)[number]["key"];

const stageIndex = (status: string) => Math.max(0, workflow.indexOf(stageOf(status) ?? workflow[0]));

// When the job entered the stage it is in now: the first of its latest run of updates in that stage.
function stageEntered(entries: HistoryEntry[], stage: number) {
  let entered: string | undefined;
  for (let i = entries.length - 1; i >= 0 && stageIndex(entries[i].status) === stage; i--) entered = entries[i].created_at;
  return entered;
}

function Donut({ parts, total }: { parts: { label: string; color: string; count: number }[]; total: number }) {
  const radius = 42, circumference = 2 * Math.PI * radius, gap = parts.filter(p => p.count).length > 1 ? 1.2 : 0;
  let offset = 0;
  return <svg className="dash-donut" viewBox="0 0 100 100" role="img"
    aria-label={parts.map(p => `${p.label} ${p.count} เครื่อง`).join(", ")}>
    <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--paper)" strokeWidth="13" />
    {total > 0 && parts.map(part => {
      if (!part.count) return null;
      const length = (part.count / total) * circumference;
      const slice = <circle key={part.label} cx="50" cy="50" r={radius} fill="none" stroke={part.color} strokeWidth="13"
        strokeDasharray={`${Math.max(length - gap, 0.01)} ${circumference}`} strokeDashoffset={-offset} transform="rotate(-90 50 50)">
        <title>{`${part.label}: ${part.count} เครื่อง`}</title>
      </circle>;
      offset += length;
      return slice;
    })}
  </svg>;
}

function Goal({ title, remaining, done, unit, doneLabel }: { title: string; remaining: number; done: number; unit: string; doneLabel: string }) {
  const total = remaining + done;
  return <div className="dash-goal">
    <span>{title}</span>
    <strong>{total ? `เหลือ ${remaining} ${unit}` : "ไม่มีงานวันนี้"}</strong>
    <span className="dash-goal-meter" role="img" aria-label={`${doneLabel} ${done} จาก ${total}`}>
      <span style={{ width: total ? `${(done / total) * 100}%` : "0%" }} />
    </span>
    <small>{doneLabel} {done} จาก {total}</small>
  </div>;
}

export function Dashboard({ actor, jobs, data }: { actor: Operator; jobs: RepairJob[]; data: DashboardData }) {
  const { now } = data;
  const thisMonth = monthKey(new Date(now).toISOString());
  const today = dayKey(new Date(now).toISOString());
  const open = jobs.filter(job => job.status !== closedStatus);
  const closed = jobs.length - open.length;

  const perStage = workflow.slice(0, -1).map((stage, index) => ({ stage, count: open.filter(job => stageIndex(job.status) === index).length }));
  const widest = Math.max(1, ...perStage.map(row => row.count));

  const historyOf = new Map<number, HistoryEntry[]>();
  for (const entry of data.history) {
    const list = historyOf.get(Number(entry.job_id)) ?? [];
    list.push(entry);
    historyOf.set(Number(entry.job_id), list);
  }
  const statusOf = new Map<number, Timeliness>();
  for (const job of open) {
    const stage = stageIndex(job.status);
    const entered = stageEntered(historyOf.get(job.id) ?? [], stage) ?? job.updated;
    const left = new Date(entered).getTime() + (stageLimitDays[stage] ?? 30) * day - now;
    statusOf.set(job.id, left < 0 ? "late" : left <= day ? "near" : "onTime");
  }
  const parts = timeliness.map(t => ({ ...t, count: open.filter(job => statusOf.get(job.id) === t.key).length }));
  const onTime = parts[0].count;

  // Today's goals: what got done today plus what is still waiting for that step.
  const doneToday = (statuses: string[]) => new Set(data.history
    .filter(entry => statuses.includes(entry.status) && dayKey(entry.created_at) === today).map(entry => Number(entry.job_id))).size;
  const waitingFor = (statuses: string[]) => open.filter(job => statuses.includes(job.status)).length;
  const goals = [
    { title: "นัดส่งมอบวันนี้", unit: "เครื่อง", doneLabel: "ส่งแล้ว",
      done: doneToday(["ส่งมอบแล้ว"]), remaining: open.filter(job => stageIndex(job.status) === 5 && job.status !== "ส่งมอบแล้ว").length },
    { title: "ตรวจเช็กเครื่องใหม่", unit: "เครื่อง", doneLabel: "เสร็จ",
      done: doneToday(["รออนุมัติราคา", "ประเมินเสร็จ ไม่มีค่าใช้จ่าย", "วิเคราะห์อาการแล้ว"]),
      remaining: waitingFor(["รอเริ่มขั้นตอน ประเมินราคา", "กำลังตรวจอาการ"]) },
    { title: "QC วันนี้", unit: "เครื่อง", doneLabel: "ผ่าน", done: doneToday(["ผ่าน QC"]), remaining: waitingFor(["ทดสอบหลังซ่อม"]) },
    { title: "รับชำระเงิน", unit: "บิล", doneLabel: "รับแล้ว", done: doneToday(["รับชำระแล้ว"]), remaining: waitingFor(["ออกใบแจ้งหนี้แล้ว", "รอชำระเงิน"]) },
  ];

  const totals = new Map<number, number>();
  for (const { job_id, contents } of data.quotes) {
    try {
      const total = calculateQuote(JSON.parse(contents) as Quotation)?.total;
      if (total) totals.set(Number(job_id), total);
    } catch { /* A quotation that cannot be read is left out of the sums. */ }
  }
  const decidedThisMonth = (status: string) => data.dates.filter(row => row.decision === status && row.decided && monthKey(row.decided) === thisMonth);
  const accepted = decidedThisMonth(approvedStatus);
  const declined = decidedThisMonth(cancelledStatus);
  const acceptedSum = accepted.reduce((sum, row) => sum + (totals.get(Number(row.job_id)) ?? 0), 0);
  const waiting = open.filter(job => awaitsQuotationResponse(job.status));
  const waitingSum = waiting.reduce((sum, job) => sum + (totals.get(job.id) ?? 0), 0);
  const mine = hasAccess(actor, "mine") ? open.filter(job => matchesQueue(actor, job.status, "mine")).length : null;
  const stale = [...open].sort((a, b) => a.updated.localeCompare(b.updated)).slice(0, 4);
  const canList = hasAccess(actor, "all");

  return <section className="repair-work dashboard">
    <header className="page-head">
      <div><h1>แดชบอร์ด</h1><p>ภาพรวมงานซ่อม ณ วันที่ {longDate.format(now)}</p></div>
      <div className="page-actions">
        {mine !== null && <Link className="ghost-button" href="/admin?queue=mine">งานที่รอฝ่ายคุณ <span className="count-pill">{mine}</span></Link>}
        {canList && <Link className="ghost-button" href="/admin?queue=all">ดูใบงานทั้งหมด</Link>}
      </div>
    </header>

    <section className="surface dash-today" aria-labelledby="dash-today-title">
      <div className="dash-today-status">
        <h2 id="dash-today-title">สถานะงานวันนี้</h2>
        <p className="dash-sub">เทียบกับเกณฑ์งานค้างของแต่ละขั้น</p>
        <div className="dash-donut-row">
          <Donut parts={parts} total={open.length} />
          <div className="dash-donut-figure">
            <strong>{onTime}</strong>
            <span>เครื่องตรงเวลา</span>
            <small>จาก {open.length} เครื่องที่เปิดอยู่</small>
          </div>
        </div>
        <ul className="dash-legend">{parts.map(part => <li key={part.key}>
          <i style={{ background: part.color }} aria-hidden="true" />{part.label}<b>{part.count}</b>
        </li>)}</ul>
      </div>
      <div className="dash-today-goals">
        <h3>เป้าวันนี้</h3>
        <div className="dash-goals">{goals.map(goal => <Goal key={goal.title} {...goal} />)}</div>
      </div>
    </section>

    <div className="dash-grid">
      <section className="surface dash-stages" aria-labelledby="dash-stages-title">
        <div className="dash-total"><h2 id="dash-stages-title">งานเปิดอยู่</h2><strong>{open.length}</strong></div>
        <ol>{perStage.map(({ stage, count }, index) => <li key={stage.title} title={`${stage.title}: ${count} งาน · เกณฑ์ ${stageLimitDays[index]} วัน`}>
          <span className="dash-stage-name"><small>{index + 1}</small>{stage.title}</span>
          <span className="dash-stage-count">{count}</span>
          <span className="dash-meter" aria-hidden="true"><span style={{ width: `${(count / widest) * 100}%` }} /></span>
        </li>)}</ol>
        <div className="dash-total dash-closed"><span>ปิดงานแล้วทั้งหมด</span><strong>{closed}</strong></div>
      </section>

      <div className="dash-main">
        <div className="dash-row">
          <section className="surface dash-activity" aria-labelledby="dash-activity-title">
            <div className="dash-card-head"><h2 id="dash-activity-title">ความเคลื่อนไหวล่าสุด</h2></div>
            {data.recent.length ? <ul>{data.recent.map(item => <li key={item.id}>
              <Link href={`/admin?job=${item.job_id}`}>
                <span><strong>{item.equipment}</strong><small>{jobNumber(item.job_id)} · {item.customer}</small></span>
                <span className="dash-activity-meta"><em>{statusLabel(item.status)}</em><small>{item.username ?? "ระบบ"} · {ago(item.created_at, now)}</small></span>
              </Link>
            </li>)}</ul> : <p className="dash-empty">ยังไม่มีการบันทึก</p>}
          </section>

          <section className="surface dash-stale" aria-labelledby="dash-stale-title">
            <div className="dash-card-head"><h2 id="dash-stale-title">งานที่ไม่ได้อัปเดตนานที่สุด</h2></div>
            {stale.length ? <div className="dash-stale-grid">{stale.map(job => {
              const idle = Math.max(0, Math.floor((now - new Date(job.updated).getTime()) / day));
              const state = timeliness.find(t => t.key === statusOf.get(job.id)) ?? timeliness[0];
              return <Link key={job.id} href={`/admin?job=${job.id}`} className="dash-stale-card">
                <span className="dash-stale-top" title={state.label}><i style={{ background: state.color }} aria-hidden="true" />{idle === 0 ? "อัปเดตวันนี้" : `ค้าง ${idle} วัน`}</span>
                <strong>{job.equipment}</strong>
                <small>{jobNumber(job.id)} · {statusLabel(job.status)}</small>
              </Link>;
            })}</div> : <p className="dash-empty">ไม่มีงานที่เปิดอยู่</p>}
            {canList && <Link className="dash-more" href="/admin?queue=all">ดูใบงานทั้งหมด</Link>}
          </section>
        </div>

        <section className="surface dash-quotes" aria-labelledby="dash-quotes-title">
          <div className="dash-card-head"><h2 id="dash-quotes-title">ใบเสนอราคา · เดือนนี้</h2></div>
          <dl>
            <div><dt>ลูกค้ายืนยันแล้ว</dt><dd>{money(acceptedSum)} <small>บาท</small></dd><dd className="dash-note">{accepted.length} ใบ</dd></div>
            <div><dt>รอลูกค้าตอบ</dt><dd>{money(waitingSum)} <small>บาท</small></dd><dd className="dash-note">{waiting.length} ใบ</dd></div>
            <div><dt>ลูกค้ายกเลิก</dt><dd>{declined.length} <small>ใบ</small></dd><dd className="dash-note">คิดเฉพาะค่าตรวจเช็ค</dd></div>
          </dl>
        </section>
      </div>
    </div>
  </section>;
}
