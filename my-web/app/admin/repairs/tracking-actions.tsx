"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { regenerateTracking } from "./actions";
import { showToast } from "../toast";

export function TrackingActions({ job, url, canRegenerate }: { job: number; url: string; canRegenerate: boolean }) {
  const router = useRouter();
  const confirm = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function copy() {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(url);
      else {
        // Plain-http pages (LAN IP) have no clipboard API: copy through a hidden text box.
        const box = document.createElement("textarea");
        box.value = url;
        box.style.position = "fixed";
        box.style.opacity = "0";
        document.body.append(box);
        box.select();
        const copied = document.execCommand("copy");
        box.remove();
        if (!copied) throw new Error("copy failed");
      }
      showToast("คัดลอกลิงก์ติดตามงานแล้ว");
    } catch {
      setError("คัดลอกไม่สำเร็จ กรุณาคัดลอกลิงก์ด้วยตนเอง: " + url);
    }
  }

  async function regenerate() {
    if (busy) return;
    setBusy(true);
    setError("");
    const form = new FormData();
    form.set("job", String(job));
    try {
      const result = await regenerateTracking(form);
      if (result.error) setError(result.error);
      else {
        confirm.current?.close();
        showToast("ออกรหัสติดตามใหม่แล้ว รหัสเดิมใช้ไม่ได้อีก");
        router.refresh();
      }
    } catch {
      setError("ออกรหัสใหม่ไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally {
      setBusy(false);
    }
  }

  return <div className="tracking-actions">
    <button className="ghost-button" type="button" onClick={copy}>คัดลอกลิงก์</button>
    <a className="ghost-button" href={`/admin/tracking-slip?job=${job}`} target="_blank" rel="noopener">พิมพ์ใบติดตาม</a>
    {canRegenerate && <>
      <button className="ghost-button" type="button" onClick={() => { setError(""); confirm.current?.showModal(); }}>ออกรหัสใหม่</button>
      <dialog ref={confirm} className="tracking-confirm">
        <p>ออกรหัสติดตามใหม่? รหัสและ QR เดิมที่ให้ลูกค้าไปแล้วจะใช้ไม่ได้ทันที</p>
        {/* Inside the dialog: a modal dialog hides everything behind it, so an error outside would go unseen. */}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="request-actions">
          <button className="ghost-button" type="button" onClick={() => confirm.current?.close()}>ยกเลิก</button>
          <button className="button" type="button" disabled={busy} onClick={regenerate}>{busy ? "กำลังออกรหัส…" : "ออกรหัสใหม่"}</button>
        </div>
      </dialog>
    </>}
  </div>;
}
