import Link from "next/link";
import { redirect } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import Image from "next/image";
import { RepairForm } from "./form";
import { QuotationPanel, QuotationProvider } from "./quotation-panel";
import { canEditQuotation, canOpenJob, canPreviewQuotation, canRequestParts, hasAccess, operatorName, quotationResponseLabel, tracksQuotationResponses } from "./permissions";
import { readJobParts } from "./parts-store";
import { PartsPanel } from "./parts-panel";
import { appointedStatus, appointmentPrefix, approvedStatus, billingStage, cancelledStatus, deliveredStatus, dispatchStatus, jobNumber, noChargeStatus, partsStage, stageOf, statusLabel, workflow } from "./model";
import { DeliverStep, DispatchStep, HandoverHead, NotifyStep } from "./handover";
import { ExtraCost } from "./extra-cost";
import { QuoteDecision } from "./quote-decision";
import { StartRepair } from "./start-repair";
import { WorkStep } from "./work-step";
import { inMyQueue } from "./permissions";
import { availableStatuses, canRecordHandover, canAssessCharge, canDecideQuotation, canFinishWork, canStartInspection, canStartRepair, canSet, canManageIntake, canWork, correctionTargets, invoicedStatus, matchesQueue, waitingStatus, type Operator, type QueueFilter } from "./permissions";
import { IntakeEditor } from "./intake-editor";
import { JobQueue, type RequestsMenu } from "./job-queue";
import { CustomerReview } from "./customer-review";
import { jobQuotation, quoteRevisionsReady, readJob, readStockChoices, type RepairJob } from "./store";
import { latestFindings } from "./findings";
import { canAnalyse, canBeginWork, canReportExtraCost, canReviseApproved, needsAnalysis, quotationLocked } from "./permissions";
import { Icon } from "../shell";
import { isTabKey, queueTabs } from "../shell-links";
import { InvoiceBilling, InvoiceDocument, InvoiceIssued } from "../invoice/view";
import { SkipInvoice } from "../invoice/skip-invoice";
import { invoicesReady, noBillNote } from "../invoice/store";
import { TrackingCard } from "./tracking-card";
import { JobHeader } from "./job-header";
import { billsNothing, creditDeposit, inspectionFeeFrom, quoteDeposit, receivedDeposit } from "./quotation";
import { jobViewMode, partsNow, waitingTitle } from "./job-panel";
import type { JobTiming } from "./dashboard-model";
import "./workspace.css";
import "./tracking.css";

const dayFormat = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium" });
const baht = new Intl.NumberFormat("th-TH", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const timeFormat = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" });
const stamp = (iso: string) => { const d = new Date(iso); return `${dayFormat.format(d)} · ${timeFormat.format(d)} น.`; };

const icons = {
  back: "M19 12H5m7 7-7-7 7-7",
  clock: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l4 2",
};

function PageHead({ title, lead, back = true, children }: { title: string; lead: string; back?: boolean; children?: ReactNode }) {
  return <header className="page-head">
    <div><h1>{title}</h1><p>{lead}</p></div>
    <div className="page-actions">{children}{back && <Link className="ghost-button" href="/admin"><Icon d={icons.back} size={16} />กลับไปรายการ</Link>}</div>
  </header>;
}

export async function RepairWorkspace({ actor, jobs, filter, selected, customerReview, editIntake, requests, waitingRequests, timings }: {
  actor: Operator; jobs: RepairJob[]; filter: QueueFilter; selected?: string; customerReview: boolean; editIntake: boolean; requests?: RequestsMenu; waitingRequests?: number;
  timings: Record<number, JobTiming>;
}) {
  const canOpen = canSet(actor, "รับเครื่องแล้ว");
  const quotationMenu = filter === "quotation";
  const awaitingResponse = filter === "billing";
  const statusOnly = awaitingResponse && tracksQuotationResponses(actor);
  if (statusOnly && selected) redirect("/admin?queue=billing");
  const partsMenu = filter === "parts";
  const analysisMenu = filter === "analysis";
  if (selected === "new" && !canOpen) return <section className="repair-work"><PageHead title="บัญชีนี้เปิดใบงานไม่ได้" lead="ติดต่อผู้ดูแลระบบเพื่อขอสิทธิ์ฝ่ายบริการลูกค้า" /></section>;
  if (selected === "new") return <section className="repair-work intake-create">
    <PageHead title="รับเครื่องเข้าซ่อม" lead="กรอกข้อมูลลูกค้า เครื่อง และรายละเอียดงานที่ต้องเปลี่ยน ระบบจะออกเลข Job อัตโนมัติเมื่อบันทึกสำเร็จ" />
    <div className="surface form-card"><RepairForm actor={actor} /></div>
  </section>;

  if (selected) {
    const id = Number(selected);
    const detail = Number.isSafeInteger(id) && id > 0 ? await readJob(id) : null;
    if (!detail) return <section className="repair-work"><PageHead title="ไม่พบใบงานนี้" lead="ใบงานอาจถูกลบหรือเลขใบงานไม่ถูกต้อง" /></section>;
    const { job, entries, photos, revisions, contactChannel } = detail;
    const quotation = jobQuotation(detail);
    const deposit = quoteDeposit(quotation.quote) ?? detail.deposit;
    const depositText = deposit && `${baht.format(deposit.amount_satang / 100)} บาท (${deposit.method})`;
    const responseLabel = tracksQuotationResponses(actor) && quotationResponseLabel(job.status, job.quotationStatus);
    const findings = latestFindings(detail.findings);
    if (!canOpenJob(actor,job.status)) return <section className="repair-work"><PageHead title="ไม่มีสิทธิ์เปิดใบงานนี้" lead="เลือกใบงานจากเมนูที่ได้รับอนุญาต" /></section>;
    const decided = entries.find(entry => [approvedStatus, cancelledStatus, noChargeStatus].includes(entry.status));
    const inspectionOnly = decided?.status === cancelledStatus ? decided : undefined;
    const nothingToBill = billsNothing(decided) && await invoicesReady();
    const onCredit = deposit?.method === creditDeposit;
    const creditNote = onCredit && !nothingToBill && <p className="info-note">มัดจำ {depositText} ยังไม่ได้รับเงิน บิลจึงเรียกเก็บเต็มยอด ตรวจว่าลูกค้าชำระครบตามบิลก่อนปิดงาน</p>;
    const history = <section className="surface" id="history">
        <div className="surface-head"><div><h2>ประวัติงานซ่อม</h2><p>บันทึกทั้งหมด {entries.length} รายการ เรียงจากล่าสุด</p></div></div>
        <ol className="repair-timeline">{entries.map(entry => <li key={entry.id}>
          <div className="timeline-meta"><time dateTime={entry.created_at}>{stamp(entry.created_at)}</time>
            {entry.username && <span>· {entry.username}</span>}</div>
          <h3>{statusLabel(entry.status)}</h3>{!!entry.is_override && <strong>ผู้จัดการย้อนสถานะ</strong>}<p>{entry.note}</p>
          {detail.findings.some(f => f.update_id === entry.id) && <ul className="history-findings">{detail.findings.filter(f => f.update_id === entry.id)
            .map(f => <li key={f.position}>{f.description}{f.part_code && ` (${f.part_code})`} × {f.quantity}</li>)}</ul>}
          {entry.amount_satang !== null && <p>จำนวนเงินสำหรับใบเสนอราคา {baht.format(entry.amount_satang / 100)} บาท</p>}
          {entry.reference && <p className="history-reference"><strong>{entry.kind}</strong> · {entry.reference}</p>}
          <div className="repair-thumbs">{photos.filter(p => p.update_id === entry.id).map((photo, i) =>
            <a key={photo.id} href={`/admin/photos?id=${photo.id}`} target="_blank" rel="noreferrer">
              <Image unoptimized src={`/admin/photos?id=${photo.id}`} alt={`รูปประกอบ ${entry.status} ภาพที่ ${i + 1}`} width={110} height={84} />
            </a>)}</div>
        </li>)}</ol>
      </section>;
    const oldestFirst = [...entries].reverse();
    const first = oldestFirst[0];
    const current = stageOf(job.status) ?? workflow[0];
    const closed = job.status === "ปิดงานแล้ว";
    const waiting = job.status.startsWith("รอเริ่มขั้นตอน");
    const tone = closed ? "done" : waiting ? "waiting" : "active";
    const latest = entries[0];
    const locked = quotationLocked(job.quotationStatus);
    const versions = { locked, revisions: detail.quoteRevisions };
    // A new key per revision: a draft typed on one version must not carry over to another.
    const quoteKey = `${id}-${quotation.quote.revision ?? 0}`;
    const author = canEditQuotation(actor) && !locked ? operatorName(actor) : "";
    const parts = !customerReview && !quotationMenu && !awaitingResponse ? await readJobParts(actor, id, job.status) : null;
    const requestAllowed = canRequestParts(actor, job.status, job.quotationStatus);
    // Customer service needs the latest appointment and a summary of repair and QC.
    const appointment = entries.find(entry => entry.reference?.startsWith(appointmentPrefix))?.reference ?? null;
    const returning = (job.quotationStatus ?? decided?.status) === cancelledStatus;
    const summary = [
      ...findings.map(f => `อะไหล่ที่เปลี่ยน: ${f.description}${f.part_code ? ` (${f.part_code})` : ""} × ${f.quantity}`),
      ...oldestFirst.filter(entry => stageOf(entry.status) === workflow[3]).map(entry => `${statusLabel(entry.status)}: ${entry.note}`),
    ].slice(-8);
    // Outside the quotation pages the quotation is only for reference, so it starts folded.
    // It stays open when it carries the customer's approve / cancel buttons.
    const foldQuote = (title: string, panel: ReactNode) => <details className="surface quote-fold">
      <summary>{title} <small>กดเพื่อดู</small></summary>
      {panel}
    </details>;
    // Someone in the hand-over queue who cannot act on this step yet sees who the job is waiting for.
    const notifies = hasAccess(actor,"updateJob") && canSet(actor, appointedStatus);
    const delivers = canRecordHandover(actor, job.status);
    const waitingOn = !hasAccess(actor,"handover") || closed ? null
      : current === workflow[4] && !notifies ? {title: "รอฝ่ายบริการลูกค้านัดส่งมอบ",
        lead: appointment ? "ฝ่ายบริการลูกค้านัดวันส่งมอบกับลูกค้าแล้ว"
          : "ฝ่ายบริการลูกค้าจะติดต่อลูกค้าเพื่อนัดวันส่งมอบ"}
      : job.status === dispatchStatus && !delivers ? {title: dispatchStatus, lead: "ฝ่ายจัดส่งจะยืนยันเมื่อส่งเครื่องให้ลูกค้าแล้ว"}
      : current === workflow[5] && job.status !== deliveredStatus && !delivers ? {title: "รอฝ่ายบริการลูกค้าส่งมอบเครื่อง",
        lead: "ฝ่ายบริการลูกค้าจะบันทึกวิธีส่งมอบเมื่อส่งเครื่องคืนให้ลูกค้า"}
      : null;
    // The technician records the analysis and the parts to replace; sales then prices them.
    const preAnalysis = needsAnalysis(job.status);
    const analysing = !customerReview && canAnalyse(actor, job.status);

    const analysisForm = analysing && <section key="analysis" className="surface form-card" id="analysis">
      <h2>วิเคราะห์อาการ</h2>
      <RepairForm key={latest.id} analysis stock={await readStockChoices()} actor={actor} job={id} latest={latest.id} status={job.status} />
    </section>;
    // Before the analysis there is no quotation yet: the technician's form, or a note for everyone else.
    const beforeQuotation = analysisForm || <section className="surface" id="analysis">
      <h2>รอช่างวิเคราะห์อาการ</h2>
      <p className="surface-lead">ใบเสนอราคาจะเปิดให้ทำได้หลังช่างเทคนิคบันทึกผลวิเคราะห์และรายการอะไหล่ที่ต้องเปลี่ยน</p>
    </section>;

    const decision = canDecideQuotation(actor, job.status) ? <QuoteDecision step="customer" job={id} latest={latest.id} allowApprove={hasAccess(actor,"handoff")}
        earlier={detail.quoteRevisions.find(item => item.resume)?.quote} />
      : canAssessCharge(actor, job.status) ? <QuoteDecision step="assess" job={id} latest={latest.id} allowCharge={canEditQuotation(actor)} /> : undefined;

    const mode = jobViewMode({ filter, preAnalysis, customerReview });
    const menuMode = mode === "menu";
    const role = job.status === waitingStatus(1) ? "ช่างเทคนิค" : closed ? "ปิดงานแล้ว" : job.status === dispatchStatus ? "ฝ่ายจัดส่ง" : current.role;
    const views = hasAccess(actor,"review") && <nav className="job-views" aria-label="ข้อมูลใบงาน">
      <Link href={`/admin?job=${id}`} aria-current={!customerReview ? "page" : undefined}>บันทึกภายใน</Link>
      <Link href={`/admin?job=${id}&view=review`} aria-current={customerReview ? "page" : undefined}>ข้อมูลสำหรับลูกค้า</Link>
    </nav>;
    const header = <JobHeader serial={job.serial} equipment={job.equipment} status={statusLabel(job.status)} rawStatus={job.status} tone={tone} timing={timings[id]} role={role}
      views={menuMode ? undefined : views} facts={<dl className="job-facts">
        <div><dt>ลูกค้า</dt><dd>{job.customer}</dd></div>
        {contactChannel && <div><dt>ลูกค้าติดต่อมาทาง</dt><dd>{contactChannel.channel}{contactChannel.via && ` (${contactChannel.via})`}{contactChannel.detail && ` · ${contactChannel.detail}`}</dd></div>}
        {responseLabel && <div><dt>สถานะการตอบรับใบเสนอราคา</dt><dd>{responseLabel}</dd></div>}
        <div><dt>รายละเอียดงาน</dt><dd title={first.note}>{first.note}</dd></div>
        {depositText && <div><dt>มัดจำ</dt><dd>{depositText}</dd></div>}
        <div><dt>วันที่รับแจ้ง</dt><dd><time dateTime={first.created_at}>{stamp(first.created_at)}</time></dd></div>
      </dl>} />;

    // Every action keeps the exact condition it had; only where it shows changed.
    const startNow = !customerReview && (canStartRepair(actor, job.status) || canBeginWork(actor, job.status)) && <StartRepair key="start" job={id} latest={latest.id} />;
    const finishNow = !customerReview && (canStartInspection(actor, job.status) ? <section key="repair" className="surface form-card finish-work">
      <h2>ซ่อม</h2>
      <p className="surface-lead">ซ่อมและสอบเทียบเสร็จแล้ว กดปุ่มด้านล่างเพื่อเริ่มตรวจ QC ระบบจะบันทึกเวลาซ่อมเสร็จให้</p>
      <div className="request-actions"><WorkStep key="inspect" job={id} latest={latest.id} step="inspect" /></div>
    </section> : canFinishWork(actor, job.status) && <section key="qc" className="surface form-card finish-work">
      <h2>ตรวจ QC</h2>
      <p className="surface-lead">ตรวจผ่านแล้วกด “ผ่าน QC” ใบงานจะส่งให้ฝ่ายบริการลูกค้าแจ้งลูกค้า ถ้ายังไม่ผ่าน ให้ส่งกลับไปซ่อมต่อ</p>
      <div className="request-actions"><WorkStep key="rework" job={id} latest={latest.id} step="rework" /><WorkStep key="finish" job={id} latest={latest.id} step="finish" /></div>
    </section>);
    const partsPanel = parts && (requestAllowed || parts.requests.length > 0) &&
      <PartsPanel key={`parts-${job.id}-${parts.rounds}`} job={job.id} data={parts} canRequest={requestAllowed} findings={findings} />;

    if (mode !== "default") return <QuotationProvider key={quoteKey} initial={quotation} defaultAuthor={author}><section className="repair-work">
      {menuMode ? <PageHead title={awaitingResponse ? "รอตอบรับ" : partsMenu ? "ขอเบิกอะไหล่" : analysisMenu ? "วิเคราะห์อาการ" : "ออกใบเสนอราคา"} lead={`เลข Job ${jobNumber(id)}`} back={false}>
        <Link className="ghost-button" href={`/admin?queue=${filter}`}>กลับไปเลือกใบงาน</Link>
      </PageHead> : <PageHead title={`เลข Job ${jobNumber(job.id)}`} lead={job.status === waitingStatus(1)
        ? "รับเครื่องแล้ว ส่งเข้าคิวช่างเทคนิคเพื่อตรวจอาการแล้ว" : "ติดตามความคืบหน้าและบันทึกสถานะงานซ่อม"} />}
      {header}
      <TrackingCard job={id} actor={actor} />
      {startNow}
      {finishNow}
      {quotationMenu || awaitingResponse ? <>
        {preAnalysis ? beforeQuotation : <QuotationPanel job={id} actor={actor} findings={findings} decision={decision} {...versions} />}
        {actor.owner && history}
      </> : analysisMenu && preAnalysis ? beforeQuotation : partsMenu ? <>
        {partsPanel}
        {canPreviewQuotation(actor) && foldQuote("ใบเสนอราคาที่ส่งให้ลูกค้า", <QuotationPanel job={id} actor={actor} readOnly />)}
      </> : <>
        {partsPanel}
        <div className="surface">
          <CustomerReview key={`${id}-${revisions[0]?.id ?? 0}`} editable={actor.owner} job={id} source={latest.id}
            internalStatus={job.status} revisions={actor.owner ? revisions : revisions.filter(r => r.state === "approved")} photos={photos.map((photo, i) => ({
              id: photo.id, label: `รูปที่ ${i + 1} · ${entries.find(entry => entry.id === photo.update_id)?.status ?? ""}`,
            }))} />
        </div>
      </>}
    </section></QuotationProvider>;

    // The default view (spec 6.4): what this person must do now, then folded references, with the timeline beside them.
    const requestNow = requestAllowed && partsNow(actor, job.status);
    const billing = job.status === waitingStatus(billingStage) && canSet(actor, invoicedStatus) &&
      <InvoiceBilling job={id} latest={latest.id} customer={job.customer} quote={quotation.quote} inspectionFee={inspectionOnly ? inspectionFeeFrom(inspectionOnly.note) : null}
        deposit={receivedDeposit(deposit)}
        fallback={<RepairForm key={latest.id} billing inspectionFee={Boolean(inspectionOnly)} actor={actor} job={id} latest={latest.id} status={job.status} />} />;
    const now = [
      startNow,
      finishNow,
      preAnalysis && analysisForm,
      !preAnalysis && decision && <QuotationPanel key="decision" job={id} actor={actor} findings={findings} decision={decision} {...versions} />,
      requestNow && partsPanel,
      job.status === waitingStatus(billingStage) && canSet(actor, invoicedStatus) &&
        <section key="billing" className="surface form-card" id="billing">
          <h2>{nothingToBill ? "งานนี้ไม่มีค่าใช้จ่าย" : inspectionOnly ? "ออกบิลค่าตรวจเช็ค" : "ออกบิล"}</h2>
          {inspectionOnly && <p className="info-note">{inspectionOnly.note}</p>}
          {creditNote}
          {depositText && !onCredit && <p className="info-note">{nothingToBill ? <>ลูกค้าชำระมัดจำไว้ {depositText} ตรวจเรื่องคืนเงินให้ลูกค้าก่อนส่งปิดงาน</>
            : <>ลูกค้าชำระมัดจำแล้ว {depositText} หักออกจากยอดบิล</>}</p>}
          {nothingToBill ? <>
            <p className="surface-lead">ไม่ต้องออกใบกำกับภาษี กดปุ่มด้านล่างเพื่อส่งไปขั้นปิดงาน</p>
            <SkipInvoice job={id} latest={latest.id} />
            <details className="job-reference"><summary>ต้องการออกใบกำกับภาษี</summary>{billing}</details>
          </> : billing}
        </section>,
      current === workflow[partsStage] && canWork(actor, job.status) &&
        <section key="parts-form" className="surface form-card">
          <h2>จัดการอะไหล่</h2>
          <RepairForm key={latest.id} lockStage actor={actor} job={id} latest={latest.id} status={job.status} />
        </section>,
      canReportExtraCost(actor, job.status, job.quotationStatus) && <ExtraCost key={`extra-${latest.id}`} job={id} latest={latest.id} />,
      current === workflow[4] && hasAccess(actor,"updateJob") && canSet(actor, appointedStatus) &&
        <NotifyStep key={`notify-${latest.id}`} job={id} latest={latest.id} status={job.status} appointment={appointment} canHandoff={hasAccess(actor,"handoff")}
          returning={returning} summary={summary} intake={contactChannel ?? null}
          contact={{name: quotation.quote.recipient || job.customer, phone: quotation.quote.phone, email: quotation.quote.email}} />,
      delivers && job.status === dispatchStatus &&
        <DispatchStep key={latest.id} job={id} latest={latest.id} appointment={appointment} dispatchNote={latest.note}
          canHandoff={hasAccess(actor,"handoff")} canAttach={hasAccess(actor,"photos")} />,
      delivers && job.status !== dispatchStatus &&
        <DeliverStep key={`deliver-${latest.id}`} job={id} latest={latest.id} status={job.status} appointment={appointment} canHandoff={hasAccess(actor,"handoff")} returning={returning} />,
      /* After the invoice: finance records payment, then closes the job (the closing stage has its own wait). */
      ((current === workflow[billingStage] && job.status !== waitingStatus(billingStage)) || (current === workflow[billingStage + 1] && job.status !== "ปิดงานแล้ว"))
        && hasAccess(actor,"updateJob") && availableStatuses(actor, job.status).length > 0 &&
        <Fragment key="closing"><InvoiceIssued job={id} />
        <section className="surface form-card" id="closing">
          <h2>{current === workflow[billingStage] ? "รับชำระเงิน" : "ปิดงาน"}</h2>
          <p className="surface-lead">{current === workflow[billingStage]
            ? "ตรวจยอดที่ลูกค้าชำระให้ครบตามใบแจ้งหนี้ แล้วบันทึกรับชำระ ระบบจะส่งใบงานไปขั้นปิดงาน"
            : latest.note === noBillNote ? "งานนี้ไม่มีค่าใช้จ่าย บันทึกปิดงานได้เลย" : "ตรวจว่ารับชำระครบถ้วนแล้ว จึงบันทึกปิดงาน"}</p>
          {creditNote}
          <RepairForm key={latest.id} lockStage actor={actor} job={id} latest={latest.id} status={job.status} />
        </section></Fragment>,
    ].filter(Boolean);

    return <QuotationProvider key={quoteKey} initial={quotation} defaultAuthor={author}><section className="repair-work">
      <PageHead title={`เลข Job ${jobNumber(job.id)}`} lead={job.status === waitingStatus(1)
        ? "รับเครื่องแล้ว ส่งเข้าคิวช่างเทคนิคเพื่อตรวจอาการแล้ว" : "ติดตามความคืบหน้าและบันทึกสถานะงานซ่อม"} />
      {header}
      <div className="job-layout job-layout-b">
        <div className="job-main">
          {now.length > 0 ? <section className="now-panel" aria-labelledby="now-title">
            <h2 id="now-title" className="now-title">ต้องทำตอนนี้</h2>
            {now}
          </section> : null}
          {/* Who the hand-over is waiting for shows as before, also next to other actions. */}
          {now.length > 0 && waitingOn && <section className="surface form-card handover-card" id="handover">
            <HandoverHead title={waitingOn.title} status={job.status} appointment={appointment} />
            <p className="handover-waiting">{waitingOn.lead}</p>
          </section>}
          {now.length === 0 && <section className="now-panel waiting" id="handover" aria-labelledby="now-title">
            {waitingOn ? <HandoverHead title={waitingOn.title} status={job.status} appointment={appointment} />
              : <h2 id="now-title" className="now-title">{waitingTitle({ closed, waitingOn, role })}</h2>}
            {waitingOn && <p className="handover-waiting">{waitingOn.lead}</p>}
          </section>}
          <div className="job-refs">
            {preAnalysis ? !analysisForm && foldQuote("ใบเสนอราคา", beforeQuotation) : !decision && foldQuote("ใบเสนอราคา", <QuotationPanel job={id} actor={actor} findings={findings} decision={decision} {...versions} />)}
            {!requestNow && partsPanel && <details className="surface quote-fold"><summary>{requestAllowed ? "ขอเบิกอะไหล่เพิ่ม" : "อะไหล่ที่ขอเบิก"} <small>กดเพื่อดู</small></summary>{partsPanel}</details>}
            {/* Not something to do on every approved job, so it waits folded here. */}
            {canReviseApproved(actor, job.status, job.quotationStatus) && await quoteRevisionsReady() && <details className="surface quote-fold">
              <summary>พบอะไหล่/ค่าใช้จ่ายเพิ่ม <small>กดเมื่อต้องแก้ราคาที่ลูกค้าอนุมัติแล้ว</small></summary>
              <ExtraCost key={`revise-${latest.id}`} approved job={id} latest={latest.id} />
            </details>}
            <InvoiceDocument job={id} deposit={receivedDeposit(deposit)} />
            {hasAccess(actor,"rollback") && correctionTargets(job.status, job.quotationStatus).length > 0 && <details className="surface quote-fold step-back" id="step-back">
              <summary>ย้อนสถานะกรณีพิเศษ <small>กดเมื่อบันทึกผิดขั้น</small></summary>
              <RepairForm key={`back-${latest.id}`} correction quotationStatus={job.quotationStatus} actor={actor} job={id} latest={latest.id} status={job.status} />
            </details>}
            <TrackingCard job={id} actor={actor} />
            {(hasAccess(actor,"editIntake") || hasAccess(actor,"deleteJob")) && <IntakeEditor key={`intake-${job.id}`} job={job}
              open={editIntake} editable={hasAccess(actor,"editIntake")} deletable={hasAccess(actor,"deleteJob")} note={first.note} reference={first.reference ?? ""} />}
          </div>
        </div>
        {hasAccess(actor,"history") && <aside className="job-side">{history}</aside>}
      </div>
    </section></QuotationProvider>;
  }

  const manage = filter === "all" && canManageIntake(actor);
  const tabs = queueTabs(actor, jobs, waitingRequests);
  const headings = {
    analysis: ["วิเคราะห์อาการ", "ใบงานที่รอช่างตรวจ เลือกใบงานเพื่อบันทึกอาการที่พบและอะไหล่ที่ต้องเปลี่ยน แล้วส่งให้ฝ่ายขาย"],
    quotation: ["ออกใบเสนอราคา", "ใบงานที่ช่างวิเคราะห์อาการแล้วอยู่ด้านบน เลือกใบงานเพื่อจัดทำใบเสนอราคาจากรายการอะไหล่ของช่าง"],
    parts: actor.roles.includes("purchasing") && !actor.owner
      ? ["รอช่างขอเบิก", "ใบงานที่ลูกค้ายืนยันราคาแล้ว แต่ช่างยังไม่ได้ส่งคำขอเบิกอะไหล่ ถ้าช่างไม่สะดวก กดขอเบิกแทนได้"]
      : ["ขอเบิกอะไหล่", "ใบงานที่ลูกค้ายืนยันใบเสนอราคาแล้ว เลือกใบงานเพื่อส่งคำขอเบิกอะไหล่ให้ฝ่ายจัดซื้อ"],
    billing: ["รอตอบรับ", statusOnly ? "ติดตามใบเสนอราคาที่รอตอบรับและใบที่ลูกค้ายืนยันแล้ว" : "บันทึกผลเมื่อลูกค้ายืนยันใบเสนอราคาหรือยกเลิกการซ่อม"],
    handover: ["รอส่งมอบ", "ใบงานที่ช่างทำงานและ QC เสร็จแล้ว รอฝ่ายบริการลูกค้าแจ้งลูกค้าและส่งมอบเครื่อง"],
    notify: ["แจ้งซ่อมเสร็จ", "ใบงานที่ซ่อมและ QC เสร็จแล้ว เลือกใบงานเพื่อแจ้งลูกค้าและนัดวันส่งมอบ"],
    bill: ["วางบิล", "ใบงานที่ส่งมอบเครื่องแล้ว เลือกใบงานเพื่อออกใบแจ้งหนี้ / ใบกำกับภาษี และปิดงานเมื่อรับชำระครบ"],
    deliver: ["ส่งมอบเครื่อง", "ใบงานที่นัดลูกค้าแล้ว เลือกใบงานเพื่อส่งเครื่องคืนหรือให้ลูกค้ามารับ แล้วบันทึกส่งมอบ"],
  };
  const [title, lead] = filter === "billing" || filter === "handover" || filter === "notify" || filter === "deliver" || filter === "bill" || filter === "quotation" || filter === "parts" || filter === "analysis" ? headings[filter]
    : manage ? ["งานทั้งหมด", "ค้นหาใบงานเพื่อแก้ไขข้อมูลรับเครื่องหรือลบออกจากคิว"]
    : filter === "closed" ? ["ปิดแล้ว", "ใบงานที่ปิดเรียบร้อยแล้ว เลือกใบงานเพื่อดูรายละเอียดย้อนหลัง"]
    : ["รายการงานซ่อม", "เลือกใบงานเพื่อดูรายละเอียดและอัปเดตสถานะ"];
  return <section className="repair-work">
    <PageHead title={title} lead={lead} back={false} />
    {isTabKey(filter) && tabs.length > 1 && <nav className="queue-tabs" aria-label="คิวงาน">
      {tabs.map(tab => <Link key={tab.key} href={tab.href} aria-current={tab.key === filter ? "page" : undefined}>{tab.label}<b>{tab.count}</b></Link>)}
    </nav>}
    <JobQueue key={filter} jobs={jobs.filter(job => filter === "mine" ? inMyQueue(actor, job.status, job.quotationStatus) : matchesQueue(actor, job.status, filter, job.quotationStatus))} actor={actor} filter={filter} manage={manage} requests={filter === "mine" ? requests : undefined} timings={timings} />
  </section>;
}
