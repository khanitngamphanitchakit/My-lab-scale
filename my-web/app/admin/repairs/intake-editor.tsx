"use client";

import { useActionState, useEffect } from "react";
import { DeleteMenuItem } from "../row-menu";
import { showToast } from "../toast";
import { manageIntake } from "./actions";
import { jobNumber } from "./model";
import type { RepairJob } from "./store";

function JobFields({job}: {job: RepairJob}) {
  return <>
    <input type="hidden" name="job" value={job.id} />
    <input type="hidden" name="latest" value={job.latest} />
    <input type="hidden" name="version" value={job.version} />
  </>;
}

function DeleteButton({job, disabled}: {job: RepairJob; disabled: boolean}) {
  return <button className="ghost-button" type="submit" name="intent" value="delete" formNoValidate disabled={disabled}
    aria-label={`ลบใบงาน ${jobNumber(job.id)}`}
    onClick={event => { if (!window.confirm(deleteQuestion(job))) event.preventDefault(); }}>ลบใบงาน</button>;
}

const deleteQuestion = (job: RepairJob) => `ลบใบงาน ${jobNumber(job.id)} ของ ${job.customer} ออกจากรายการและคิวของทุกฝ่าย?`;

/** The Delete item in a job row's "⋮" menu. The menu is closed by then, so the result shows as a toast. */
export function DeleteJobForm({job}: {job: RepairJob}) {
  const [message, action, pending] = useActionState(manageIntake, "");
  useEffect(() => { if (message) showToast(message); }, [message]);
  return <form action={action} className="row-menu-form">
    <JobFields job={job} />
    <DeleteMenuItem question={deleteQuestion(job)} disabled={pending} />
  </form>;
}

export function IntakeEditor({ job, open, note, reference, editable, deletable }: {
  job: RepairJob; open: boolean; note: string; reference: string; editable: boolean; deletable: boolean;
}) {
  const [message, action, pending] = useActionState(manageIntake, "");
  return <details className="surface" id="intake-editor" open={open}>
    <summary>{[editable && "แก้ไขข้อมูลรับเครื่อง", deletable && "ลบใบงาน"].filter(Boolean).join(" / ")}</summary>
    <form action={action} className="repair-form">
      <JobFields job={job} />
      <fieldset disabled={pending}>
        {editable && <><label>ลูกค้าหรือหน่วยงาน<input name="customer" defaultValue={job.customer} required maxLength={150} /></label>
        <label>ชื่อเครื่อง / รุ่น<input name="equipment" defaultValue={job.equipment} required maxLength={150} /></label>
        <label>หมายเลขเครื่อง<input name="serial" defaultValue={job.serial} maxLength={100} /></label>
        <label>รายละเอียดงาน<textarea name="note" defaultValue={note} required maxLength={3000} /></label>
        <label>เลขที่หรือรายละเอียดใบรับซ่อม<input name="reference" defaultValue={reference} maxLength={200} /></label></>}
        <div className="page-actions">
          {editable && <button className="button" type="submit" name="intent" value="edit">บันทึกการแก้ไข</button>}
          {deletable && <DeleteButton job={job} disabled={pending} />}
        </div>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}
