"use client";

import { ActionLabel } from "../action-label";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { showToast } from "../toast";
import { jobNumber } from "./model";
import { repairDoneStatus, repairStartStatus } from "./permissions";

const steps = {
  begin: { label: "เริ่มการทำงาน", status: repairStartStatus, note: "ช่างเทคนิคเริ่มการทำงาน", confirm: "เริ่มการทำงานใบงาน", handoff: false, done: "เริ่มการทำงานแล้ว" },
  finish: { label: "งานและ QC เสร็จสิ้น", status: repairDoneStatus, note: "ทำงานและ QC เสร็จสิ้น", confirm: "ยืนยันว่างานและ QC เสร็จสิ้น แล้วส่งให้ฝ่ายบริการลูกค้า ใบงาน", handoff: true, done: "งานและ QC เสร็จ ส่งให้ฝ่ายบริการลูกค้าแล้ว" },
};

// The technician's two presses on an approved job: start work, then finish with QC and hand to customer service.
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
    data.set("key", crypto.randomUUID());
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
    <button type="button" className={step === "begin" ? "ghost-button" : "button"} disabled={busy} onClick={run}>
      <ActionLabel busy={busy}>{label}</ActionLabel></button>
    {error && <span className="repair-error" role="alert">{error}</span>}
  </>;
}
