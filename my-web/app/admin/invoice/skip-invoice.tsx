"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ActionLabel } from "../action-label";
import { showToast } from "../toast";
import { newRequestKey } from "../request-key";
import { jobNumber } from "../repairs/model";
import { sendToClosing } from "./actions";

/** Finance's single step for a job with nothing to charge: no tax invoice, straight to closing. */
export function SkipInvoice({ job, latest }: { job: number; latest: number }) {
  const router = useRouter();
  const [key] = useState(() => newRequestKey());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    if (busy || !window.confirm(`ใบงาน ${jobNumber(job)} ไม่มีค่าใช้จ่าย ส่งไปปิดงานโดยไม่ออกใบกำกับภาษีใช่ไหม`)) return;
    setBusy(true);
    setError("");
    try {
      const result = await sendToClosing(job, latest, key);
      if ("error" in result) { setError(result.error); return; }
      showToast("ส่งไปขั้นปิดงานแล้ว");
      router.refresh();
    } catch { setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง"); }
    finally { setBusy(false); }
  }

  return <>
    <div className="request-actions"><button type="button" className="button" disabled={busy} onClick={send}>
      <ActionLabel busy={busy}>ไม่มีค่าใช้จ่าย ส่งไปปิดงาน</ActionLabel></button></div>
    {error && <p className="repair-error" role="alert">{error}</p>}
  </>;
}
