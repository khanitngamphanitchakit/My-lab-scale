"use client";

import { ActionLabel } from "../action-label";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { showToast } from "../toast";
import { jobNumber } from "./model";
import { repairDoneStatus } from "./permissions";
import { newRequestKey } from "../request-key";

const steps = {
  finish: { label: "งานและ QC เสร็จสิ้น", status: repairDoneStatus, note: "ทำงานและ QC เสร็จสิ้น", confirm: "ยืนยันว่างานและ QC เสร็จสิ้น แล้วส่งให้ฝ่ายบริการลูกค้า ใบงาน", handoff: true, done: "งานและ QC เสร็จ ส่งให้ฝ่ายบริการลูกค้าแล้ว" },
};

// The technician's last press on a job: finish with QC and hand it to customer service (starting is StartRepair).
export function WorkStep({ job, latest, step }: { job: number; latest: number; step: keyof typeof steps }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { label, status, note, confirm, handoff, done } = steps[step];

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
    <button type="button" className="button" disabled={busy} onClick={run}>
      <ActionLabel busy={busy}>{label}</ActionLabel></button>
    {error && <span className="repair-error" role="alert">{error}</span>}
  </>;
}
