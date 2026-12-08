import Link from "next/link";
import { approvedStatus, cancelledStatus, jobNumber, stageOf, workflow } from "./model";
import { awaitsQuotationResponse, hasAccess, matchesQueue, type Operator } from "./permissions";
import { calculateQuote, money, type Quotation } from "./quotation";
import type { DashboardData, RepairJob } from "./store";
import "./workspace.css";
import "./dashboard.css";

const closedStatus = "ปิดงานแล้ว";
const zone = "Asia/Bangkok";
const monthKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit" }).format(new Date(iso));
const longDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: zone });
const monthName = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: zone });
const relative = new Intl.RelativeTimeFormat("th", { numeric: "auto" });
const day = 24 * 60 * 60 * 1000;

function ago(iso: string, now: number) {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60000);
  if (minutes > -60) return relative.format(minutes, "minute");
  if (minutes > -24 * 60) return relative.format(Math.round(minutes / 60), "hour");
  return relative.format(Math.round(minutes / (24 * 60)), "day");
}

// Four phases of the repair pipeline, in workflow order. Colors are a validated categorical order (fixed, never cycled).
const phases = [
  { name: "รับเครื่องและประเมินราคา", stages: [0, 1], color: "#257de0" },
  { name: "จัดการอะไหล่", stages: [2], color: "#f47230" },
  { name: "ซ่อมและตรวจคุณภาพ", stages: [3], color: "#00b894" },
  { name: "ส่งคืนและวางบิล", stages: [4, 5, 6], color: "#f2a600" },
];

export function Dashboard({ actor, jobs, data }: { actor: Operator; jobs: RepairJob[]; data: DashboardData }) {
  const now = Date.now();
  const thisMonth = monthKey(new Date(now).toISOString());
  const stageIndex = (status: string) => Math.max(0, workflow.indexOf(stageOf(status) ?? workflow[0]));
  const open = jobs.filter(job => job.status !== closedStatus);
  const closed = jobs.length - open.length;

  const perStage = workflow.slice(0, -1).map((stage, index) => ({ stage, count: open.filter(job => stageIndex(job.status) === index).length }));
  const widest = Math.max(1, ...perStage.map(row => row.count));
  const perPhase = phases.map(phase => ({ ...phase, count: perStage.filter((_, index) => phase.stages.includes(index)).reduce((sum, row) => sum + row.count, 0) }));

  const totals = new Map<number, number>();
  for (const { job_id, contents } of data.quotes) {
    try {
      const total = calculateQuote(JSON.parse(contents) as Quotation)?.total;
      if (total) totals.set(Number(job_id), total);
    } catch { /* A quotation that cannot be read is left out of the sums. */ }
  }
  const openedThisMonth = data.dates.filter(row => row.opened && monthKey(row.opened) === thisMonth).length;
  const closedThisMonth = data.dates.filter(row => row.closed && monthKey(row.closed) === thisMonth).length;
  const decidedThisMonth = (status: string) => data.dates.filter(row => row.decision === status && row.decided && monthKey(row.decided) === thisMonth);
  const accepted = decidedThisMonth(approvedStatus);
  const declined = decidedThisMonth(cancelledStatus);
  const acceptedSum = accepted.reduce((sum, row) => sum + (totals.get(Number(row.job_id)) ?? 0), 0);
  const waiting = open.filter(job => awaitsQuotationResponse(job.status));
  const waitingSum = waiting.reduce((sum, job) => sum + (totals.get(job.id) ?? 0), 0);
  const mine = hasAccess(actor, "mine") ? open.filter(job => matchesQueue(actor, job.status, "mine")) : null;
  const stale = [...open].sort((a, b) => a.updated.localeCompare(b.updated)).slice(0, 4);
  const canList = hasAccess(actor, "all");

  return <section className="repair-work dashboard">
    <header className="page-head">
      <div><h1>แดชบอร์ด</h1><p>ภาพรวมงานซ่อม ณ วันที่ {longDate.format(now)}</p></div>
      {canList && <Link className="ghost-button" href="/admin?queue=all">ดูใบงานทั้งหมด</Link>}
    </header>

    <div className="dash-grid">
      <section className="surface dash-stages" aria-labelledby="dash-stages-title">
        <div className="dash-total"><h2 id="dash-stages-title">งานเปิดอยู่</h2><strong>{open.length}</strong></div>
        <ol>{perStage.map(({ stage, count }, index) => <li key={stage.title} title={`${stage.title}: ${count} งาน`}>
          <span className="dash-stage-name"><small>{index + 1}</small>{stage.title}</span>
          <span className="dash-stage-count">{count}</span>
          <span className="dash-meter" aria-hidden="true"><span style={{ width: `${(count / widest) * 100}%` }} /></span>
        </li>)}</ol>
        <div className="dash-total dash-closed"><span>ปิดงานแล้วทั้งหมด</span><strong>{closed}</strong></div>
      </section>

      <div className="dash-main">
        <section className="surface dash-hero" aria-labelledby="dash-hero-title">
          <div className="dash-hero-figure">
            <h2 id="dash-hero-title">งานซ่อม · {monthName.format(now)}</h2>
            <p className="dash-big">{open.length}<span> งานกำลังดำเนินการ</span></p>
            <p className="dash-sub">รับเข้าเดือนนี้ {openedThisMonth} งาน · ปิดงานเดือนนี้ {closedThisMonth} งาน</p>
            {open.length > 0 && <>
              <div className="dash-split" role="img" aria-label={perPhase.map(p => `${p.name} ${p.count} งาน`).join(", ")}>
                {perPhase.filter(p => p.count).map(p => <span key={p.name} title={`${p.name}: ${p.count} งาน`}
                  style={{ flexGrow: p.count, background: p.color }} />)}
              </div>
              <ul className="dash-legend">{perPhase.map(p => <li key={p.name}>
                <i style={{ background: p.color }} aria-hidden="true" />{p.name}<b>{p.count}</b>
                <small>{Math.round((p.count / open.length) * 100)}%</small>
              </li>)}</ul>
            </>}
          </div>
          <div className="dash-tiles">
            <Link className="dash-tile" href={hasAccess(actor, "billing") ? "/admin?queue=billing" : canList ? "/admin?queue=all" : "/admin"}>
              <span>รอลูกค้ายืนยันใบเสนอราคา</span>
              <strong>{waiting.length} ใบ</strong>
              <small>ยอดรวม {money(waitingSum)} บาท</small>
            </Link>
            {mine && <Link className="dash-tile dash-tile-accent" href="/admin?queue=mine">
              <span>งานที่รอฝ่ายคุณ</span>
              <strong>{mine.length} งาน</strong>
              <small>เปิดเมนูหน้าที่ของฉัน</small>
            </Link>}
          </div>
        </section>

        <div className="dash-row">
          <section className="surface dash-activity" aria-labelledby="dash-activity-title">
            <div className="dash-card-head"><h2 id="dash-activity-title">ความเคลื่อนไหวล่าสุด</h2></div>
            {data.recent.length ? <ul>{data.recent.map(item => <li key={item.id}>
              <Link href={`/admin?job=${item.job_id}`}>
                <span><strong>{item.equipment}</strong><small>{jobNumber(item.job_id)} · {item.customer}</small></span>
                <span className="dash-activity-meta"><em>{item.status}</em><small>{item.username ?? "ระบบ"} · {ago(item.created_at, now)}</small></span>
              </Link>
            </li>)}</ul> : <p className="dash-empty">ยังไม่มีการบันทึก</p>}
          </section>

          <section className="surface dash-stale" aria-labelledby="dash-stale-title">
            <div className="dash-card-head"><h2 id="dash-stale-title">งานที่ไม่ได้อัปเดตนานที่สุด</h2></div>
            {stale.length ? <div className="dash-stale-grid">{stale.map(job => {
              const idle = Math.max(0, Math.floor((now - new Date(job.updated).getTime()) / day));
              const phase = phases.find(p => p.stages.includes(stageIndex(job.status))) ?? phases[0];
              return <Link key={job.id} href={`/admin?job=${job.id}`} className="dash-stale-card">
                <span className="dash-stale-top"><i style={{ background: phase.color }} aria-hidden="true" />{idle === 0 ? "อัปเดตวันนี้" : `ค้าง ${idle} วัน`}</span>
                <strong>{job.equipment}</strong>
                <small>{jobNumber(job.id)} · {job.status}</small>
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
