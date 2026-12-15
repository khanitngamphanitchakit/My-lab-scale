"use client";

import { ActionLabel } from "../action-label";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { showToast } from "../toast";
import { inspectingStatus, jobNumber } from "./model";
import { repairDoneStatus, reworkStatus } from "./permissions";
import { newRequestKey } from "../request-key";

const steps = {
  inspect: { label: "ซ่อมเสร็จ เริ่มตรวจ QC", status: inspectingStatus, note: "ซ่อมเสร็จ เริ่มตรวจ QC", confirm: "ซ่อมเสร็จแล้ว เริ่มตรวจ QC ใบงาน", handoff: false, done: "บันทึกซ่อมเสร็จแล้ว เริ่มตรวจ QC", style: "button" },
  finish: { label: "ผ่าน QC", status: repairDoneStatus, note: "ตรวจ QC ผ่าน", confirm: "ยืนยันว่าผ่าน QC แล้วส่งให้ฝ่ายบริการลูกค้า ใบงาน", handoff: true, done: "ผ่าน QC ส่งให้ฝ่ายบริการลูกค้าแล้ว", style: "button" },
  rework: { label: "ไม่ผ่าน กลับไปซ่อม", status: reworkStatus, note: "ตรวจ QC ไม่ผ่าน กลับไปซ่อม", confirm: "QC ไม่ผ่าน ส่งกลับไปซ่อม ใบงาน", handoff: false, done: "ส่งกลับไปซ่อมแล้ว", style: "ghost-button" },
};

// The technician's presses after StartRepair: the repair is done and QC begins, then QC passes (and the job goes to customer service) or not.
export function WorkStep({ job, latest, step }: { job: number; latest: number; step: keyof typeof steps }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { label, status, note, confirm, handoff, done, style } = steps[step];

  async function run() {
    if (busy || !window.confirm(`${confirm} ${jobNumber(job)} ใช่ไหม`)) return;
    const data = new FormData();
    data.set("job", String(job));
    data.set("latest", String(latest));
    data.set("status", status);
    data.set("note", note);
    data.set("key", newRequestKey());
    if (handoff) data.set("handoff", "on");
    setBusy(true);
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) setError(result.error);
      else { showToast(done); router.refresh(); }
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(false); }
  }

  return <>
    <button type="button" className={style} disabled={busy} onClick={run}>
      <ActionLabel busy={busy}>{label}</ActionLabel></button>
    {error && <span className="repair-error" role="alert">{error}</span>}
  </>;
}
