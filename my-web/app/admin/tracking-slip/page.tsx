import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { currentOperator } from "../session";
import { readJob } from "../repairs/store";
import { canOpenJob } from "../repairs/permissions";
import { jobNumber } from "../repairs/model";
import { safeTrackingCode } from "../../track/tracking-store";
import { trackingRef, trackUrl } from "../../track/tracking";
import { siteOrigin } from "../../track/origin";
import { PrintOnLoad } from "./print-on-load";
import "../repairs/tracking.css";

export const metadata: Metadata = { title: "ใบติดตามงานซ่อม | My Lab Scale", robots: { index: false, follow: false } };

async function Slip({ searchParams }: PageProps<"/admin/tracking-slip">) {
  const actor = await currentOperator();
  if (!actor) redirect("/admin");
  const id = Number((await searchParams).job);
  const data = Number.isSafeInteger(id) && id > 0 ? await readJob(id) : null;
  if (!data || !canOpenJob(actor, data.job.status)) return <p className="tracking-slip-missing">ไม่พบใบงานนี้</p>;
  const origin = await siteOrigin();
  const code = await safeTrackingCode(id);
  if (!code) return <p className="tracking-slip-missing">ระบบติดตามงานสำหรับลูกค้ายังไม่พร้อมใช้งาน กรุณาแจ้งผู้ดูแลระบบ</p>;
  const qr = await QRCode.toString(trackUrl(origin, id, code), { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return <article className="tracking-slip">
    <header>
      <Image src="/logo.png" alt="My Lab Scale" width={104} height={40} />
      <h1>ใบติดตามงานซ่อม</h1>
    </header>
    <div className="tracking-slip-body">
      <div className="tracking-qr" role="img" aria-label="QR สำหรับติดตามงานซ่อม" dangerouslySetInnerHTML={{ __html: qr }} />
      <dl>
        <div><dt>เลข Job</dt><dd>{jobNumber(id)}</dd></div>
        <div><dt>อุปกรณ์</dt><dd>{data.job.equipment}{data.job.serial && ` · S/N ${data.job.serial}`}</dd></div>
        <div><dt>รหัสติดตาม</dt><dd className="tracking-code">{trackingRef(id, code)}</dd></div>
      </dl>
    </div>
    <p>สแกน QR หรือเข้า <b>{origin}/track</b> แล้วกรอกรหัสติดตามด้านบน เพื่อดูความคืบหน้างานซ่อม</p>
    <p className="tracking-slip-note">โปรดเก็บรหัสนี้ไว้เป็นความลับ ผู้ที่มีรหัสจะเห็นความคืบหน้าของงานนี้</p>
    <PrintOnLoad />
  </article>;
}

export default function TrackingSlipPage(props: PageProps<"/admin/tracking-slip">) {
  return <Suspense fallback={null}><Slip {...props} /></Suspense>;
}
