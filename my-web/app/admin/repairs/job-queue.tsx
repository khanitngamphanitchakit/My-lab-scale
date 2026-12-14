"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { inMyQueue, technicianQueueInMine } from "./permissions";
import { awaitsQuotationResponse, canAnalyse, canBeginWork, canFinishWork, needsAnalysis, canAssessCharge, canDecideQuotation, canStartRepair, canEditQuotation, canRequestParts, canSet, hasAccess, jobMenuRoles, matchesQueue, quotationResponseLabel, tracksQuotationResponses, waitingStatus, type Operator, type QueueFilter, type Role } from "./permissions";
import { appointedStatus, approvedStatus, cancelledStatus, jobNumber, noChargeStatus, stageOf, statusLabel, workflow } from "./model";
import type { RepairJob } from "./store";
import { RowMenu } from "../row-menu";
import { DeleteJobForm } from "./intake-editor";
import { analysisStatus } from "./findings";
import { QuoteDecision } from "./quote-decision";
import { StartRepair } from "./start-repair";
import { WorkStep } from "./work-step";
import { stageText, timingText, type JobTiming } from "./dashboard-model";
import { queueOrder } from "./queue-order";


const duties: { role: Role; stage: number; label: string }[] = [
  { role: "technician", stage: 1, label: "ตรวจและวิเคราะห์อาการ" },
  { role: "technician", stage: 2, label: "ขอเบิกอะไหล่" },
  { role: "purchasing", stage: 2, label: "ตรวจสต็อก จัดซื้อและเบิกอะไหล่" },
  { role: "technician", stage: 3, label: "ซ่อม สอบเทียบและตรวจคุณภาพ" },
  { role: "cs", stage: 4, label: "แจ้งผลและนัดส่งมอบ" },
  { role: "delivery", stage: 5, label: "จัดส่งและยืนยันการรับมอบ" },
  { role: "finance", stage: 6, label: "วางบิลและรับชำระเงิน" },
  { role: "finance", stage: 7, label: "ปิดใบงาน" },
];

function quoteState(status: string) {
  const stage = stageOf(status);
  const index = stage ? workflow.indexOf(stage) : -1;
  if (awaitsQuotationResponse(status)) return "รอลูกค้ายืนยันหรือยกเลิก";
  if (status === cancelledStatus) return "ลูกค้ายกเลิกแล้ว";
  if (status === noChargeStatus) return "ไม่มีค่าใช้จ่าย";
  if (status === approvedStatus) return "ลูกค้ายืนยันแล้ว";
  if (status === analysisStatus) return "รอประเมินราคา";
  if (index > 1) return "ผ่านขั้นเสนอราคาแล้ว";
  return "ยังไม่ถึงขั้นเสนอราคา";
}

// only: purchasing-only accounts see just the requests item in "หน้าที่ของฉัน".
export type RequestsMenu = { count: number; content?: ReactNode; only?: boolean };

export function JobQueue({ jobs, actor, filter, manage, requests, timings }: { jobs: RepairJob[]; actor: Operator; filter: QueueFilter; manage: boolean; requests?: RequestsMenu; timings: Record<number, JobTiming> }) {
  const router = useRouter();
  const [selected, setSelected] = useState<number | null>(null);
  const showingRequests = Boolean(requests?.content);
  // Leaving the requests list returns to the job list with the chosen filter.
  const pick = (index: number | null) => { setSelected(index); if (showingRequests) router.push("/admin?queue=mine"); };
  const [query, setQuery] = useState("");
  const personal = filter === "mine" && !actor.owner;
  const awaitingResponse = filter === "billing";
  const statusOnly = awaitingResponse && tracksQuotationResponses(actor);
  const partsQueue = filter === "parts";
  const analysisQueue = filter === "analysis";
  const handoverQueue = filter === "handover" || filter === "notify" || filter === "deliver";
  const billQueue = filter === "bill";
  const documentQueue = awaitingResponse || handoverQueue || billQueue || filter === "quotation" || partsQueue || analysisQueue;
  const menuRoles = jobMenuRoles(actor);
  const editable = !awaitingResponse && !handoverQueue && !partsQueue && !analysisQueue && hasAccess(actor,"editIntake"), deletable = !awaitingResponse && !handoverQueue && !partsQueue && !analysisQueue && hasAccess(actor,"deleteJob");
  const showQuoteActions = documentQueue ||
    (menuRoles.includes("technician") && (filter === "mine" || filter === "all"));
  const actions = !statusOnly && !handoverQueue && !billQueue && (manage || editable || deletable || showQuoteActions || (actor.owner && !documentQueue));
  const canOpen = canSet(actor, "รับเครื่องแล้ว");
  const menu = personal ? [
    ...(canOpen ? [{ stage: 0, label: "รับแจ้งและตรวจรับเครื่อง", role: undefined }] : []),
    // The part-request item is the technician's own (sales shares the technician's menu but sends no requests).
    ...duties.filter(duty => menuRoles.includes(duty.role) && (duty.role !== "technician" || duty.stage !== 2 || (technicianQueueInMine(actor) && hasAccess(actor, "parts")))),
  ]
    : workflow.map((item, stage) => ({ stage, label: item.title, role: undefined }));
  const item = selected === null ? undefined : menu[selected];
  const stage = item && workflow[item.stage];
  // The technician's parts item lists jobs ready for a part request; every other item, the jobs of that stage this role records.
  const forItem = (job: RepairJob, duty: typeof menu[number]) => duty.role === "technician" && duty.stage === 2
    ? canRequestParts(actor, job.status, job.quotationStatus)
    : stageOf(job.status) === workflow[duty.stage] && (!duty.role || matchesQueue({ ...actor, roles: [duty.role] }, job.status, "mine"));
  const term = query.trim().toLowerCase();
  // Jobs the technician has analysed are the ones sales can price now.
  const queue = filter === "quotation"
    ? [...jobs.filter(job => job.status === analysisStatus), ...jobs.filter(job => job.status !== analysisStatus)]
    : partsQueue ? jobs.filter(job => canRequestParts(actor, job.status, job.quotationStatus))
    : jobs;
  // Late jobs rise to the top (spec 6.3); otherwise the list keeps its order.
  const visible = queueOrder(queue.filter(job => (!item || forItem(job, item)) &&
    [jobNumber(job.id), job.customer, job.equipment, job.serial].some(value => value.toLowerCase().includes(term))), timings);
  return <div className={documentQueue ? undefined : "workflow-dashboard"}>
    {!documentQueue && <nav className="workflow-rail" aria-label="กรองใบงานตามขั้นตอน">
      <h2>{personal ? "หน้าที่ของฉัน" : "ขั้นตอนงานซ่อม"}</h2>
      {!requests?.only && <><button type="button" aria-pressed={!showingRequests && selected === null} onClick={() => pick(null)}>
        <span>ใบงานทั้งหมด</span><b>{queue.length}</b>
      </button>
      {menu.map((duty, i) => <button key={duty.label} type="button" aria-pressed={!showingRequests && selected === i} onClick={() => pick(i)}>
        <span>{duty.label}</span><b>{queue.filter(job => forItem(job, duty)).length}</b>
      </button>)}</>}
      {requests && <button type="button" aria-pressed={showingRequests} onClick={() => router.push("/admin?queue=mine&tab=requests")}>
        <span>คำขอเบิกจากช่าง</span><b>{requests.count}</b>
      </button>}
    </nav>}
    {showingRequests ? <div className="queue-requests">{requests?.content}</div> : <>
    <section className="queue-panel">
      {stage && <div className="queue-guide">
        <div><strong>{stage.role}</strong><p>{stage.activity}</p></div>
        <p><b>เอกสาร / ระบบ</b> {stage.records.join(" · ")}</p>
      </div>}
      <div className="queue-toolbar"><h2>{statusOnly ? "สถานะการตอบรับใบเสนอราคา" : filter === "notify" ? "งานซ่อมเสร็จ รอแจ้งลูกค้า" : filter === "deliver" ? "งานรอส่งมอบเครื่อง" : billQueue ? "งานรอวางบิลและปิดงาน" : handoverQueue ? "งานผ่าน QC รอส่งมอบ" : awaitingResponse ? "ใบเสนอราคารอตอบรับ" : item?.label ?? "ใบงานทั้งหมด"} <small>{visible.length}</small></h2>
        <input type="search" aria-label="ค้นหาใบงาน" placeholder="ค้นหาเลขงาน ลูกค้า รุ่น หรือ S/N" value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      {visible.length ? <div className="queue-table"><table>
        <thead><tr><th>เลข Job</th><th>เครื่อง / ลูกค้า</th><th>{statusOnly ? "สถานะการตอบรับ" : "ขั้นตอน"}</th>{!statusOnly && <th>อยู่ในขั้นนี้</th>}{(actions || handoverQueue || billQueue) && <th>จัดการ</th>}</tr></thead>
        <tbody>{visible.map(job => {
          const jobLabel = <span className="job-number">{jobNumber(job.id)}</span>;
          const timing = timings[job.id];
          const approved = statusOnly && quotationResponseLabel(job.status, job.quotationStatus) === "ได้รับการยืนยันแล้ว";
          const jobStage = stageOf(job.status), stageIndex = jobStage ? workflow.indexOf(jobStage) : -1;
          // Finishing the repair shows in every list, also for jobs assessed as free of charge. Starting is the "เริ่มซ่อม" button.
          const workAction = canBeginWork(actor, job.status) ? null
            : canFinishWork(actor, job.status) ? <WorkStep job={job.id} latest={job.latest} step="finish" />
            : !approved ? null
            : stageIndex === 2 ? <>{hasAccess(actor, "parts") && canRequestParts(actor, job.status, job.quotationStatus) &&
                <Link className="ghost-button" href={`/admin?job=${job.id}&queue=parts#part-request`}>ขอเบิกอะไหล่</Link>}
                <span className="queue-note">รอฝ่ายจัดซื้อเบิกอะไหล่</span></>
            : stageIndex > 3 ? <span className="queue-note">ส่งให้ฝ่ายบริการลูกค้าแล้ว</span>
            : stageIndex === 3 ? <span className="queue-note">{job.status}</span> : null;
          // The amber edge marks jobs waiting on this person (their own queue).
          return <tr key={job.id} className={inMyQueue(actor, job.status, job.quotationStatus) ? "my-turn" : undefined}>
          <td className="q-job">{statusOnly ? jobLabel : <Link href={`/admin?job=${job.id}${partsQueue ? "&queue=parts#part-request" : documentQueue ? "&queue=" + filter : ""}`}>{jobLabel}</Link>}</td>
          <td className="q-item"><strong>{job.equipment}</strong><small>{job.customer}</small></td>
          <td className="q-status"><div className="queue-response">
            {!statusOnly && <span className="q-stage">{stageText(job.status)}</span>}
            <span className="repair-status">{statusOnly ? quotationResponseLabel(job.status, job.quotationStatus)
              : handoverQueue && job.quotationStatus === cancelledStatus ? (job.status === waitingStatus(5) ? "ยกเลิกซ่อม · รอส่งคืนเครื่อง" : `ยกเลิกซ่อม · ${statusLabel(job.status)}`)
              : handoverQueue && job.status === waitingStatus(4) ? "ผ่าน QC แล้ว" : statusLabel(job.status)}</span>
            {handoverQueue && stageOf(job.status) === workflow[4] && !canSet(actor, appointedStatus) &&
              <span className="queue-note">{job.status === appointedStatus ? "นัดลูกค้าแล้ว รอฝ่ายบริการลูกค้าส่งงานต่อ" : "รอฝ่ายบริการลูกค้านัดวันส่งมอบ"}</span>}
            {workAction}
          </div></td>
          {!statusOnly && <td className={`q-time ${timing?.state ?? ""}`}>{timing && timing.state !== "onTime" && <span aria-hidden="true">● </span>}{timingText(timing)}</td>}
          {billQueue && <td className="q-actions"><div className="page-actions queue-actions">
            {/* Finance opens the job at the invoice form, the issued invoice, or the status form to close it. */}
            <Link className="ghost-button" href={`/admin?job=${job.id}&queue=bill#${job.status === waitingStatus(6) ? "billing" : "closing"}`}>
              {job.status === waitingStatus(6) ? "วางบิล" : stageIndex === 7 ? "ปิดงาน" : "รับชำระเงิน"}</Link>
          </div></td>}
          {handoverQueue && <td className="q-actions"><div className="page-actions queue-actions">
            {/* Customer service and delivery open the job at its hand-over card. */}
            <Link className="ghost-button" href={`/admin?job=${job.id}&queue=${filter}#handover`}>
              {stageIndex === 4 && canSet(actor, appointedStatus) ? "แจ้งลูกค้า / นัดส่งมอบ"
                : stageIndex === 5 && canSet(actor, "ส่งมอบแล้ว") ? "ส่งมอบเครื่อง" : "เปิดใบงาน"}</Link>
          </div></td>}
          {actions && <td className="q-actions"><div className="page-actions queue-actions">
            {partsQueue && <Link className="ghost-button" href={`/admin?job=${job.id}&queue=parts#part-request`}>ขอเบิกอะไหล่</Link>}
            {analysisQueue && <Link className="ghost-button" href={`/admin?job=${job.id}&queue=analysis#analysis`}>วิเคราะห์อาการ</Link>}
            {!documentQueue && (canStartRepair(actor, job.status) || canBeginWork(actor, job.status)) ? <StartRepair compact job={job.id} latest={job.latest} />
              : !partsQueue && !analysisQueue && showQuoteActions && !awaitingResponse && needsAnalysis(job.status)
              ? (canAnalyse(actor, job.status) ? <Link className="ghost-button" href={`/admin?job=${job.id}&queue=${filter}#analysis`}>วิเคราะห์อาการ</Link>
                : <span className="queue-note">รอช่างวิเคราะห์อาการ</span>)
              : !partsQueue && !analysisQueue && showQuoteActions && (canDecideQuotation(actor, job.status)
              ? <QuoteDecision compact step="customer" job={job.id} latest={job.latest} allowApprove={hasAccess(actor,"handoff")} />
              : !awaitingResponse && canEditQuotation(actor) && hasAccess(actor, "updateJob") && canAssessCharge(actor, job.status)
                ? <Link className="ghost-button" href={`/admin?job=${job.id}&queue=${filter}`}>ออกใบเสนอราคา</Link>
              // Technicians request parts from their own list now (no parts tab): the button opens the job at the request form.
              : technicianQueueInMine(actor) && hasAccess(actor, "parts") && canRequestParts(actor, job.status, job.quotationStatus)
                ? <Link className="ghost-button" href={`/admin?job=${job.id}#part-request`}>ขอเบิกอะไหล่</Link>
              : <span className="queue-note">{quoteState(job.status)}</span>)}
            {(editable || deletable) && <RowMenu label={`ตัวเลือกใบงาน ${jobNumber(job.id)}`} editHref={editable ? `/admin?job=${job.id}&view=editJob#intake-editor` : undefined}>
              {deletable && <DeleteJobForm job={job} />}
            </RowMenu>}
          </div></td>}
        </tr>; })}</tbody>
      </table></div> : <div className="queue-empty">
        <h3>{term ? "ไม่พบใบงานที่ค้นหา" : statusOnly ? "ยังไม่มีใบเสนอราคาที่รอตอบรับหรือได้รับการยืนยัน" : filter === "notify" ? "ยังไม่มีงานที่รอแจ้งลูกค้า" : filter === "deliver" ? "ยังไม่มีงานที่รอส่งมอบ" : billQueue ? "ยังไม่มีงานที่รอวางบิล" : handoverQueue ? "ยังไม่มีงานที่ผ่าน QC รอส่งมอบ" : awaitingResponse ? "ไม่มีใบเสนอราคารอตอบรับ" : partsQueue ? "ยังไม่มีใบงานที่รอขอเบิกอะไหล่" : stage ? "ยังไม่มีใบงานในขั้นตอนนี้" : personal ? "ไม่มีงานที่รอคุณ" : "ยังไม่มีใบงานซ่อม"}</h3>
        {term ? <button className="repair-link" onClick={() => setQuery("")}>ล้างคำค้นหา</button>
          : !documentQueue && canOpen && (!stage || stage === workflow[0]) && <Link className="repair-link" href="/admin?job=new">เปิดใบงานซ่อมใหม่</Link>}
      </div>}
    </section></>}
  </div>;
}
