import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import { trackJob, type TrackedJob } from "./tracking-store";
import { visitorKey } from "./client-ip";
import { splitTrackingRef } from "./tracking";
import "./track.css";

export const metadata: Metadata = {
  title: "ติดตามงานซ่อม | My Lab Scale",
  description: "ตรวจสอบความคืบหน้างานซ่อมด้วยเลข Job และรหัสติดตาม",
  robots: { index: false, follow: false },
};

const notFoundText = "ไม่พบงานซ่อม กรุณาตรวจสอบเลข Job และรหัสติดตาม";
const lockedText = "กรอกผิดหลายครั้ง กรุณาลองใหม่ในอีก 15 นาที";
const thaiDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "Asia/Bangkok" });
const thaiTime = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const first = (value: string | string[] | undefined) => String(Array.isArray(value) ? value[0] : value ?? "").slice(0, 40);

/** The company's contact channels, the same ones printed on the quotation. */
function Contact() {
  return <section className="track-contact" aria-labelledby="track-contact-title">
    <h2 id="track-contact-title">ติดต่อสอบถาม</h2>
    <dl>
      <div><dt>โทร.</dt><dd><a href="tel:+66863243620">086-324-3620</a><a href="tel:+66882553287">088-255-3287</a></dd></div>
      <div><dt>ไลน์</dt><dd><a href="https://line.me/R/ti/p/%40mylab" target="_blank" rel="noreferrer">@mylab</a></dd></div>
      <div><dt>อีเมล</dt><dd><a href="mailto:ko0878718915@gmail.com">ko0878718915@gmail.com</a><a href="mailto:salesmylabscale@gmail.com">salesmylabscale@gmail.com</a></dd></div>
      <div><dt>เว็บไซต์</dt><dd><a href="https://www.mylabscale.com" target="_blank" rel="noreferrer">www.mylabscale.com</a></dd></div>
      <div><dt>เฟซบุ๊ก</dt><dd>มาย แล็บ สเกล</dd></div>
      <div><dt>ยูทูป</dt><dd>MLS Official</dd></div>
      <div><dt>ที่อยู่</dt><dd>999/71 หมู่ 1 ตำบลสุรนารี อำเภอเมืองนครราชสีมา จังหวัดนครราชสีมา 30000</dd></div>
    </dl>
  </section>;
}

function LookupForm({ value }: { value: string }) {
  return <form className="track-form" action="/track" method="get">
    <label><span className="sr-only">เลข Job และรหัสติดตาม</span><input name="ref" defaultValue={value}
      placeholder="เช่น MLS-00001-XXXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} required /></label>
    <button className="button" type="submit">ดูสถานะ</button>
  </form>;
}

function Result({ job, query }: { job: TrackedJob; query: string }) {
  const { steps, current, done } = job.progress;
  const latest = job.updates[0];
  return <section className="track-result" aria-labelledby="track-job">
    <header className="track-job">
      <p>เลข Job</p>
      <h2 id="track-job">{job.jobNo}</h2>
      <p className="track-equipment">{job.equipment}{job.serial && <> · S/N {job.serial}</>}</p>
    </header>
    <ol className="track-steps" aria-label="ขั้นตอนงานซ่อม">
      {steps.map((step, i) => {
        const state = i < current || (done && i === current) ? "done" : i === current ? "current" : "todo";
        return <li key={step} className={state} aria-current={i === current ? "step" : undefined}>
          <span className="track-dot" aria-hidden="true">{state === "done" ? "✓" : i + 1}</span>
          <span>{step}</span>
        </li>;
      })}
    </ol>
    <p className="track-now">{done ? "งานซ่อมเสร็จสิ้นแล้ว ขอบคุณที่ใช้บริการ" : <>ขณะนี้อยู่ขั้นตอน <b>{steps[current]}</b></>}</p>
    <h3>ความคืบหน้า</h3>
    {latest ? <ol className="track-updates">
      {job.updates.map(update => <li key={update.recorded_at + update.status} className="track-update">
        <time dateTime={update.recorded_at}>{thaiTime.format(new Date(update.recorded_at))}</time>
        <strong>{update.status}</strong>
        {update.message && <p>{update.message}</p>}
        {update.next_step && <p><b>ขั้นตอนถัดไป</b> {update.next_step}</p>}
        {update.next_date && <p><b>วันนัดหรืออัปเดตครั้งถัดไป</b> {thaiDate.format(new Date(update.next_date + "T00:00:00Z"))}</p>}
        {update.photoIds.length > 0 && <div className="track-photos">
          {update.photoIds.map((id, i) => <Image key={id} unoptimized src={`/track/photo?${query}&id=${id}`}
            alt={`รูปประกอบ ${i + 1}`} width={160} height={120} />)}
        </div>}
      </li>)}
    </ol> : <p className="track-empty">รับเรื่องแล้ว เจ้าหน้าที่จะอัปเดตความคืบหน้าที่นี่</p>}
    <p className="track-again"><a className="track-again-button" href="/track"><span aria-hidden="true">←</span> ค้นหางานอื่น</a></p>
  </section>;
}

async function Lookup({ searchParams }: PageProps<"/track">) {
  const params = await searchParams;
  // One typed box ("ref"), or job + code from a QR link.
  const ref = first(params.ref);
  const { job, code } = ref ? splitTrackingRef(ref) : { job: first(params.job), code: first(params.code) };
  const typed = ref || (job && code ? `${job}-${code}` : "");
  if (!typed) return <LookupForm value="" />;
  const result = await trackJob(job, code, await visitorKey());
  if (result.kind === "ok") {
    const query = new URLSearchParams({ job, code }).toString();
    return <Result job={result.job} query={query} />;
  }
  return <>
    <p className="track-error" role="alert">{result.kind === "locked" ? lockedText : notFoundText}</p>
    <LookupForm value={typed} />
  </>;
}

export default function TrackPage(props: PageProps<"/track">) {
  return <main className="track">
    <h1>ติดตามงานซ่อม</h1>
    <p className="track-lead">กรอกรหัสติดตามจากใบติดตามงานซ่อม หรือสแกน QR บนใบนั้น</p>
    <Suspense fallback={<p className="track-loading" aria-busy="true">กำลังโหลด…</p>}><Lookup {...props} /></Suspense>
    <Contact />
  </main>;
}
