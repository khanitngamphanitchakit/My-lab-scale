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

function DeleteButton({job, disabled, iconOnly = false, menuItem = false}: {job: RepairJob; disabled: boolean; iconOnly?: boolean; menuItem?: boolean}) {
  const icon = <svg aria-hidden="true" width={menuItem ? 18 : 22} height={menuItem ? 18 : 22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7" />
  </svg>;
  return <button className={menuItem ? "job-menu-item is-danger" : iconOnly ? "ghost-button queue-icon-button" : "ghost-button"} role={menuItem ? "menuitem" : undefined}
    title={iconOnly ? "ลบใบงาน" : undefined} type="submit" name="intent" value="delete" formNoValidate disabled={disabled}
    aria-label={menuItem ? undefined : `ลบใบงาน ${jobNumber(job.id)}`}
    onClick={event => {
      if (!window.confirm(`ลบใบงาน ${jobNumber(job.id)} ของ ${job.customer} ออกจากรายการและคิวของทุกฝ่าย?`)) event.preventDefault();
      // In the row menu, answering the question also closes the menu.
      if (menuItem) event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
    }}>
    {menuItem ? <>{icon}Delete</> : iconOnly ? icon : "ลบใบงาน"}
  </button>;
}

export function DeleteJobForm({job, menuItem = false}: {job: RepairJob; menuItem?: boolean}) {
  const [message, action, pending] = useActionState(manageIntake, "");
  return <form action={action} className={menuItem ? "job-menu-form" : undefined}>
    <JobFields job={job} />
    <DeleteButton job={job} disabled={pending} iconOnly={!menuItem} menuItem={menuItem} />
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
