import QRCode from "qrcode";
import { readTrackingCode } from "../../track/tracking-store";
import { trackUrl } from "../../track/tracking";
import { siteOrigin } from "../../track/origin";
import { jobNumber } from "./model";
import { canRegenerateTracking, type Operator } from "./permissions";
import { TrackingActions } from "./tracking-actions";

/** The code and link staff give the customer so they can follow the job on /track. */
export async function TrackingCard({ job, actor }: { job: number; actor: Operator }) {
  const code = await readTrackingCode(job);
  const url = trackUrl(await siteOrigin(), job, code);
  const qr = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return <details className="surface tracking-card">
    <summary>ติดตามงานซ่อมสำหรับลูกค้า <span className="tracking-code-inline">รหัส {code}</span></summary>
    <div className="tracking-body">
      <div className="tracking-qr" role="img" aria-label={`QR สำหรับติดตามงาน ${jobNumber(job)}`} dangerouslySetInnerHTML={{ __html: qr }} />
      <div className="tracking-info">
        <dl>
          <div><dt>เลข Job</dt><dd>{jobNumber(job)}</dd></div>
          <div><dt>รหัสติดตาม</dt><dd className="tracking-code">{code}</dd></div>
        </dl>
        <p className="surface-lead">ลูกค้ากรอกเลข Job และรหัสนี้ที่หน้า /track หรือสแกน QR เพื่อดูความคืบหน้าที่อนุมัติแล้ว</p>
        <TrackingActions job={job} url={url} canRegenerate={canRegenerateTracking(actor)} />
      </div>
    </div>
  </details>;
}
