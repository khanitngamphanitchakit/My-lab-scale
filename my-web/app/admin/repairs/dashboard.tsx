import Link from "next/link";
import type { ReactNode } from "react";
import { buildDashboard, latestPerJob, ranges, type Range } from "./dashboard-model";
import { jobNumber, statusLabel } from "./model";
import { canOpenBillQueue, canOpenDeliverQueue, canOpenJob, hasAccess, type Operator } from "./permissions";
import { money } from "./quotation";
import type { DashboardData, RepairJob } from "./store";
import "./workspace.css";
import "./dashboard.css";

const zone = "Asia/Bangkok";
const clock = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeStyle: "short", timeZone: zone });
const relative = new Intl.RelativeTimeFormat("th", { numeric: "auto" });
const count = new Intl.NumberFormat("th-TH");

function ago(iso: string, now: number) {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60000);
  if (minutes > -60) return relative.format(minutes, "minute");
  if (minutes > -24 * 60) return relative.format(Math.round(minutes / 60), "hour");
  return relative.format(Math.round(minutes / (24 * 60)), "day");
}
const baht = (satang: number) => money(satang).replace(/\.00$/, "");

// Status colors always travel with an icon and a word, never alone.
const Late = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm-.75 3h1.5v4.25h-1.5Zm.75 7.25a.95.95 0 1 1 0-1.9.95.95 0 0 1 0 1.9Z" /></svg>;
const Near = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm.75 3v3.19l2.28 1.32-.75 1.3-3.03-1.75V4.5Z" /></svg>;
const Arrow = () => <svg className="dash-go" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" d="M6 3.5 10.5 8 6 12.5" /></svg>;

function Tile({ href, label, value, note, alert }: { href?: string; label: string; value: ReactNode; note: ReactNode; alert?: boolean }) {
  const body = <><span>{label}</span><strong>{value}</strong><small>{note}</small>{href && <Arrow />}</>;
  const className = `dash-kpi${alert ? " is-alert" : ""}`;
  return href ? <Link className={className} href={href}>{body}</Link> : <div className={className}>{body}</div>;
}

function Trend({ rows }: { rows: { month: string; label: string; received: number; closed: number }[] }) {
  const width = 400, height = 220, left = 30, right = 8, plotTop = 18, bottom = 30;
  const peak = Math.max(1, ...rows.flatMap(row => [row.received, row.closed]));
  const step = peak <= 5 ? 1 : peak <= 10 ? 2 : peak <= 25 ? 5 : Math.ceil(peak / 50) * 10;
  const top = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const plot = height - plotTop - bottom, slot = (width - left - right) / rows.length, bar = Math.min(18, slot / 3);
  const y = (value: number) => plotTop + plot - (value / top) * plot;
  const last = rows.length - 1;
  // Bars grow from the baseline with a 4px rounded data end.
  const shape = (x: number, value: number) => {
    const h = Math.max(0, (value / top) * plot), r = Math.min(4, h, bar / 2), base = plotTop + plot;
    return h === 0 ? "" : `M${x},${base}V${base - h + r}Q${x},${base - h} ${x + r},${base - h}H${x + bar - r}Q${x + bar},${base - h} ${x + bar},${base - h + r}V${base}Z`;
  };
  return <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={rows.map(row => `${row.label}: รับเข้า ${row.received} ปิดงาน ${row.closed}`).join(", ")}>
    {ticks.map(tick => <g key={tick}>
      <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} className={tick ? "dash-grid-line" : "dash-axis"} />
      <text x={left - 8} y={y(tick) + 4} textAnchor="end">{tick}</text>
    </g>)}
    {rows.map((row, i) => {
      const x = left + slot * i + (slot - bar * 2 - 2) / 2;
      return <g key={row.month} className="dash-trend-month">
        <title>{`${row.label}: รับเข้า ${row.received} · ปิดงาน ${row.closed}`}</title>
        <rect x={left + slot * i} y={plotTop} width={slot} height={plot} fill="transparent" />
        <path d={shape(x, row.received)} fill="#257de0" />
        <path d={shape(x + bar + 2, row.closed)} fill="#f47230" />
        {i === last && <>
          <text className="dash-value" x={x + bar / 2} y={y(row.received) - 5} textAnchor="middle">{row.received}</text>
          <text className="dash-value" x={x + bar * 1.5 + 2} y={y(row.closed) - 5} textAnchor="middle">{row.closed}</text>
        </>}
        <text x={left + slot * i + slot / 2} y={height - 9} textAnchor="middle">{row.label}</text>
      </g>;
    })}
  </svg>;
}

export function Dashboard({ actor, jobs, data, range }: { actor: Operator; jobs: RepairJob[]; data: DashboardData; range: Range }) {
  const view = buildDashboard(jobs, data, range);
  const { now } = data;
  const period = ranges[range];
  const statusOf = new Map(jobs.map(job => [job.id, job.status]));
  const jobLink = (id: number) => { const status = statusOf.get(id); return status && canOpenJob(actor, status) ? `/admin?job=${id}` : undefined; };
  const recent = latestPerJob(data.recent, 6);
  const widest = Math.max(1, ...view.pipeline.map(row => row.onTime + row.near + row.late));
  const { money: cash } = view;
  const late = view.attention.filter(item => item.state === "late").length;
  // At most ten of each kind on the page; the full lists live in the queues.
  const shown = [...view.attention.filter(item => item.state === "late").slice(0, 10), ...view.attention.filter(item => item.state === "near").slice(0, 10)];
  const decided = cash.accepted.count + cash.declined;

  return <section className="repair-work dashboard">
    <header className="dash-head">
      <div><h1>แดชบอร์ด</h1><p>อัปเดตล่าสุด {clock.format(now)} น.</p></div>
      <nav className="dash-range" aria-label="ช่วงเวลา">
        {(Object.keys(ranges) as Range[]).map(key => <Link key={key} href={`/admin?view=dashboard&range=${key}`} aria-current={key === range ? "page" : undefined}>{ranges[key]}</Link>)}
      </nav>
    </header>

    <div className="dash-kpis">
      <Tile href={hasAccess(actor, "all") ? "/admin?queue=all" : undefined} label="งานเปิดอยู่" value={count.format(view.open)}
        note={<>รับเข้า{period} <b>+{view.receivedInRange}</b> · ปิดไป <b>{view.closedInRange}</b></>} />
      <Tile href={view.attention.length ? "#attention" : undefined} label="เกินกำหนด" value={count.format(view.counts.late)} alert={view.counts.late > 0}
        note={<>ใกล้กำหนดอีก <b>{view.counts.near}</b> งาน</>} />
      <Tile href={canOpenDeliverQueue(actor) ? "/admin?queue=deliver" : undefined} label="นัดส่งมอบวันนี้" value={count.format(view.deliveries.remaining + view.deliveries.done)}
        note={<>ส่งแล้ว <b>{view.deliveries.done}</b> จาก {view.deliveries.remaining + view.deliveries.done}</>} />
      <Tile href={hasAccess(actor, "billing") ? "/admin?queue=billing" : undefined} label="รอลูกค้าตอบใบเสนอราคา" value={count.format(view.quotesWaiting.count)}
        note={<>มูลค่า <b>{baht(view.quotesWaiting.satang)}</b> บาท</>} />
      <Tile href={canOpenBillQueue(actor) ? "/admin?queue=bill" : undefined} label="รอรับชำระ" value={count.format(view.awaitingPayment.count)}
        note={<>ยอด <b>{baht(view.awaitingPayment.satang)}</b> บาท</>} />
    </div>

    <div className="dash-pair">
      <section className="surface dash-card dash-attention" id="attention" aria-labelledby="dash-attention-title">
        <div className="dash-card-head"><h2 id="dash-attention-title">ต้องจัดการ</h2>{hasAccess(actor, "all") && <Link href="/admin?queue=all">ดูใบงานทั้งหมด</Link>}</div>
        {view.attention.length ? <>
          <div className="dash-filter" role="radiogroup" aria-label="กรองรายการ">
            <input type="radio" name="dash-filter" id="dash-f-all" defaultChecked /><label htmlFor="dash-f-all">ทั้งหมด {view.attention.length}</label>
            <input type="radio" name="dash-filter" id="dash-f-late" /><label htmlFor="dash-f-late">เกินกำหนด {late}</label>
            <input type="radio" name="dash-filter" id="dash-f-near" /><label htmlFor="dash-f-near">ใกล้กำหนด {view.attention.length - late}</label>
          </div>
          <ul className="dash-list">{shown.map(item => {
            const href = jobLink(item.id);
            const body = <>
              <span className="dash-job">{jobNumber(item.id)}</span>
              <span className="dash-what"><strong>{item.equipment}</strong><small>{item.customer} · {item.stage}</small></span>
              <span className="dash-side">
                {item.state === "late"
                  ? <span className="dash-chip is-late"><Late />เกิน {item.overdueDays} วัน</span>
                  : <span className="dash-chip is-near"><Near />{item.hoursLeft <= 24 ? `เหลือ ${item.hoursLeft} ชม.` : "เหลือ 1 วัน"}</span>}
                <small>{item.idleDays ? `ค้าง ${item.idleDays} วัน` : "อัปเดตวันนี้"}</small>
              </span>
            </>;
            return <li key={item.id} data-state={item.state}>{href ? <Link href={href}>{body}</Link> : <div>{body}</div>}</li>;
          })}</ul>
          {shown.length < view.attention.length && <p className="dash-footnote">แสดง {shown.length} จาก {view.attention.length} งาน เรียงจากเกินกำหนดนานที่สุด</p>}
        </> : <p className="dash-empty">ไม่มีงานเกินหรือใกล้กำหนด</p>}
      </section>

      <section className="surface dash-card dash-money" aria-labelledby="dash-money-title">
        <div className="dash-card-head"><h2 id="dash-money-title">เงิน · {period}</h2></div>
        <div>
          <span className="dash-label">ลูกค้ายืนยันใบเสนอราคา</span>
          <p className="dash-big">{baht(cash.accepted.satang)} <small>บาท · {cash.accepted.count} ใบ</small></p>
        </div>
        <dl>
          <div><dt>รับชำระแล้ว</dt><dd>{baht(cash.paid.satang)} <small>บาท · {cash.paid.count} งาน</small></dd></div>
          <div><dt>รอรับชำระ</dt><dd>{baht(view.awaitingPayment.satang)} <small>บาท · {view.awaitingPayment.count} งาน</small></dd></div>
          <div><dt>รอลูกค้าตอบ</dt><dd>{baht(view.quotesWaiting.satang)} <small>บาท · {view.quotesWaiting.count} ใบ</small></dd></div>
          <div><dt>เวลาซ่อมเฉลี่ย</dt><dd>{cash.averageDays ?? "–"} <small>{cash.averageDays === null ? `ยังไม่มีงานปิด${period}` : "วัน (รับเข้าถึงปิดงาน)"}</small></dd></div>
        </dl>
        <div className="dash-rate">
          <span className="dash-label">อัตราลูกค้ายืนยันใบเสนอราคา {cash.acceptance === null ? "" : <b>{cash.acceptance}%</b>}</span>
          {decided ? <>
            <div className="dash-rate-bar" role="img" aria-label={`ยืนยัน ${cash.accepted.count} ใบ ยกเลิก ${cash.declined} ใบ`}>
              {cash.accepted.count > 0 && <i style={{ flexGrow: cash.accepted.count, background: "#257de0" }} title={`ยืนยัน ${cash.accepted.count} ใบ`} />}
              {cash.declined > 0 && <i style={{ flexGrow: cash.declined, background: "#f47230" }} title={`ยกเลิก ${cash.declined} ใบ`} />}
            </div>
            <div className="dash-legend"><span><i style={{ background: "#257de0" }} />ยืนยัน {cash.accepted.count}</span><span><i style={{ background: "#f47230" }} />ยกเลิก {cash.declined}</span></div>
          </> : <small className="dash-empty">ยังไม่มีลูกค้าตอบ{period}</small>}
        </div>
        <p className="dash-footnote">ยอดเงินใช้ยอดใบแจ้งหนี้ ถ้ายังไม่ออกใช้ยอดใบเสนอราคา</p>
      </section>
    </div>

    <div className="dash-pair">
      <section className="surface dash-card" aria-labelledby="dash-pipe-title">
        <div className="dash-card-head"><h2 id="dash-pipe-title">งานเปิดแยกตามขั้นตอน</h2></div>
        <ol className="dash-pipe">{view.pipeline.map((row, index) => {
          const total = row.onTime + row.near + row.late;
          return <li key={row.title} title={`${row.title}: ตรงเวลา ${row.onTime} · ใกล้กำหนด ${row.near} · เกินกำหนด ${row.late}`}>
            <span className="dash-pipe-name">{index + 1}. {row.title}<small>เกณฑ์ {row.limit} วัน</small></span>
            <span className="dash-bar" style={{ width: `${(total / widest) * 100}%` }} aria-hidden="true">
              {row.onTime > 0 && <i style={{ flexGrow: row.onTime, background: "#0aac23" }} />}
              {row.near > 0 && <i style={{ flexGrow: row.near, background: "#fbb315" }} />}
              {row.late > 0 && <i style={{ flexGrow: row.late, background: "#dc3c3d" }} />}
            </span>
            <b>{total}</b>
          </li>;
        })}</ol>
        <div className="dash-legend">
          <span><i style={{ background: "#0aac23" }} />ตรงเวลา {view.counts.onTime}</span>
          <span><i style={{ background: "#fbb315" }} />ใกล้กำหนด {view.counts.near}</span>
          <span><i style={{ background: "#dc3c3d" }} />เกินกำหนด {view.counts.late}</span>
          <span>ปิดงานแล้วทั้งหมด {view.closed}</span>
        </div>
      </section>

      <section className="surface dash-card dash-trend" aria-labelledby="dash-trend-title">
        <div className="dash-card-head"><h2 id="dash-trend-title">รับเข้า เทียบ ปิดงาน · 6 เดือน</h2></div>
        <Trend rows={view.trend} />
        <div className="dash-legend"><span><i style={{ background: "#257de0" }} />รับเข้า</span><span><i style={{ background: "#f47230" }} />ปิดงาน</span></div>
      </section>
    </div>

    <section className="surface dash-card" aria-labelledby="dash-activity-title">
      <div className="dash-card-head"><h2 id="dash-activity-title">ความเคลื่อนไหวล่าสุด</h2></div>
      {recent.length ? <ul className="dash-list dash-activity">{recent.map(item => {
        const href = jobLink(Number(item.job_id));
        const body = <>
          <span className="dash-what"><strong>{item.equipment}</strong><small>{jobNumber(item.job_id)} · {item.customer}</small></span>
          <span className="dash-side"><span className="dash-chip">{statusLabel(item.status)}</span><small>{item.username ?? "ระบบ"} · {ago(item.created_at, now)}</small></span>
        </>;
        return <li key={item.id}>{href ? <Link href={href}>{body}</Link> : <div>{body}</div>}</li>;
      })}</ul> : <p className="dash-empty">ยังไม่มีการบันทึก</p>}
    </section>
  </section>;
}
