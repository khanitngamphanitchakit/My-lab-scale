"use client";

import { useActionState } from "react";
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
    onClick={event => { if (!window.confirm(`ลบใบงาน ${jobNumber(job.id)} ของ ${job.customer} ออกจากรายการและคิวของทุกฝ่าย?`)) event.preventDefault(); }}>
    ลบใบงาน
  </button>;
}

export function DeleteJobForm({job}: {job: RepairJob}) {
  const [message, action, pending] = useActionState(manageIntake, "");
  return <form action={action}>
    <JobFields job={job} />
    <DeleteButton job={job} disabled={pending} />
    {message && <p role="alert">{message}</p>}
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
<<<<<<< HEAD
        <label>รายละเอียดงาน / ของที่ต้องเปลี่ยน<textarea name="note" defaultValue={note} required maxLength={3000} /></label>
        <label>เลขที่หรือรายละเอียดใบรับซ่อม<input name="reference" defaultValue={reference} maxLength={200} /></label>
=======
        <label>อาการที่แจ้งเมื่อรับเครื่อง<textarea name="note" defaultValue={note} required maxLength={3000} /></label>
        <label>เลขที่หรือรายละเอียดใบรับซ่อม<input name="reference" defaultValue={reference} maxLength={200} /></label></>}
>>>>>>> 017ea35f0922e0d89d9fbd3d407ac61616ed0ff2
        <div className="page-actions">
          {editable && <button className="button" type="submit" name="intent" value="edit">บันทึกการแก้ไข</button>}
          {deletable && <DeleteButton job={job} disabled={pending} />}
        </div>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}
