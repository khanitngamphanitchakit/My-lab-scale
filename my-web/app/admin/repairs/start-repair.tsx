"use client";

import { ActionLabel } from "../action-label";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { showToast } from "../toast";
import { jobNumber } from "./model";
import { newRequestKey } from "../request-key";

// The technician's single step after purchasing has issued the parts.
export function StartRepair({ job, latest, compact = false }: { job: number; latest: number; compact?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    if (busy || !window.confirm(`เริ่มซ่อมใบงาน ${jobNumber(job)} ใช่ไหม`)) return;
    const data = new FormData();
    data.set("job", String(job));
    data.set("latest", String(latest));
    data.set("status", "กำลังซ่อม");
    data.set("note", "ช่างเทคนิคเริ่มซ่อม");
    data.set("key", newRequestKey());
    setBusy(true);
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) setError(result.error);
      else { showToast(`เริ่มซ่อมใบงาน ${jobNumber(job)} แล้ว`); router.refresh(); }
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(false); }
  }

  const button = <button type="button" className="button start-repair-button" disabled={busy} onClick={start}>
    <ActionLabel busy={busy}>เริ่มซ่อม</ActionLabel></button>;
  if (compact) return <>{button}{error && <span className="repair-error" role="alert">{error}</span>}</>;
  return <section className="surface start-repair" id="start-repair">
    <div>
      <h2>อะไหล่พร้อมแล้ว</h2>
      <p>ฝ่ายจัดซื้อเบิกอะไหล่ให้ครบแล้ว กด “เริ่มซ่อม” เมื่อเริ่มลงมือซ่อม</p>
    </div>
    {button}
    {error && <p className="repair-error" role="alert">{error}</p>}
  </section>;
}
