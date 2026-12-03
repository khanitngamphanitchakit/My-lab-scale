"use client";

import { useActionState } from "react";
import { manageIntake } from "./actions";
import { jobNumber } from "./model";
import type { RepairJob } from "./store";

export function IntakeEditor({ job, latest, note, reference }: {
  job: RepairJob; latest: number; note: string; reference: string;
}) {
  const [message, action, pending] = useActionState(manageIntake, "");
  return <details className="surface">
    <summary>แก้ไขข้อมูลรับเครื่อง / ลบใบงาน</summary>
    <form action={action} className="repair-form">
      <input type="hidden" name="job" value={job.id} />
      <input type="hidden" name="latest" value={latest} />
      <input type="hidden" name="version" value={job.version} />
      <fieldset disabled={pending}>
        <label>ลูกค้าหรือหน่วยงาน<input name="customer" defaultValue={job.customer} required maxLength={150} /></label>
        <label>ชื่อเครื่อง / รุ่น<input name="equipment" defaultValue={job.equipment} required maxLength={150} /></label>
        <label>หมายเลขเครื่อง<input name="serial" defaultValue={job.serial} maxLength={100} /></label>
        <label>อาการที่แจ้งเมื่อรับเครื่อง<textarea name="note" defaultValue={note} required maxLength={3000} /></label>
        <label>เลขที่หรือรายละเอียดใบรับซ่อม<input name="reference" defaultValue={reference} maxLength={200} /></label>
        <div className="page-actions">
          <button className="button" type="submit" name="intent" value="edit">บันทึกการแก้ไข</button>
          <button className="ghost-button" type="submit" name="intent" value="delete" formNoValidate
            onClick={event => { if (!window.confirm(`ลบใบงาน ${jobNumber(job.id)} ออกจากรายการและคิวของทุกฝ่าย?`)) event.preventDefault(); }}>
            ลบใบงาน
          </button>
        </div>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}
