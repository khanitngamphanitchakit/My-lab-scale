"use client";

import { ActionLabel } from "../action-label";

import { useEffect, useRef, useState } from "react";
import { addPartForRequest } from "./actions";
import { RepairCamera } from "./camera";
import { preparePhoto } from "./photo";

export type AddedPart = { code: string; name: string; on_hand: number; updated_at: string | null };

// Shown under a request line whose part is not in the stock list: name it, photograph it, and add it.
export function NewPartForm({ job, initialName, onAdded }: { job: number; initialName: string; onAdded: (part: AddedPart) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initialName);
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [photo, setPhotoState] = useState<{file: File; url: string} | null>(null);
  const lastUrl = useRef("");
  function setPhoto(file: File) {
    if (lastUrl.current) URL.revokeObjectURL(lastUrl.current);
    lastUrl.current = URL.createObjectURL(file);
    setPhotoState({file, url: lastUrl.current});
  }
  const preview = photo?.url ?? "";
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => { if (lastUrl.current) URL.revokeObjectURL(lastUrl.current); }, []);

  async function takePicture(file: File, prepared: boolean) {
    setCamera(false);
    setError("");
    try { setPhoto(prepared ? file : await preparePhoto(file)); }
    catch { setError("อ่านภาพไม่ได้ กรุณาลองใช้ภาพ JPG, PNG หรือ WebP"); }
  }

  async function save() {
    if (busy) return;
    if (!name.trim()) { setError("กรุณากรอกชื่ออะไหล่"); return; }
    if (!photo) { setError("กรุณาถ่ายรูปอะไหล่ก่อนบันทึก"); return; }
    const data = new FormData();
    data.set("job", String(job));
    data.set("name", name.trim());
    data.set("brand", brand.trim());
    data.set("model", model.trim());
    data.set("photo", photo.file);
    setBusy(true);
    setError("");
    try {
      const result = await addPartForRequest(data);
      if ("error" in result && result.error) setError(result.error);
      else if ("part" in result && result.part) onAdded(result.part);
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(false); }
  }

  // The name starts as whatever was typed in the search box when the form is opened.
  if (!open) return <button type="button" className="ghost-button new-part-open" onClick={() => { setName(n => n.trim() ? n : initialName); setOpen(true); }}>
    + ไม่มีในระบบ? เพิ่มอะไหล่ใหม่และถ่ายรูป</button>;
  return <fieldset className="new-part" disabled={busy}>
    <legend>เพิ่มอะไหล่ใหม่เข้าระบบ</legend>
    <label>ชื่ออะไหล่<input value={name} maxLength={200} required onChange={e => setName(e.target.value)} /></label>
    <div className="new-part-grid">
      <label>ยี่ห้อ (ถ้ามี)<input value={brand} maxLength={200} onChange={e => setBrand(e.target.value)} /></label>
      <label>รุ่น (ถ้ามี)<input value={model} maxLength={200} onChange={e => setModel(e.target.value)} /></label>
    </div>
    <div className="new-part-photo">
      {/* A local object URL cannot use the Next image optimizer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {preview ? <img src={preview} alt="รูปอะไหล่ที่ถ่ายไว้" /> : <span>ยังไม่มีรูป</span>}
      <div className="photo-controls">
        <button type="button" className="file-button" onClick={() => { setError(""); setCamera(true); }}>{photo ? "ถ่ายใหม่" : "ถ่ายรูปอะไหล่"}</button>
        <label className="file-button">เลือกจากเครื่อง<input type="file" accept="image/*"
          onChange={e => { const file = e.target.files?.[0]; if (file) void takePicture(file, false); e.target.value = ""; }} /></label>
      </div>
    </div>
    {camera && <RepairCamera onClose={() => setCamera(false)} onCapture={file => void takePicture(file, true)}
      onNativePhoto={file => void takePicture(file, false)} />}
    {error && <p className="repair-error" role="alert">{error}</p>}
    <p className="info-note">อะไหล่ใหม่จะได้รหัส SP อัตโนมัติ ยอดคงเหลือ 0 ฝ่ายจัดซื้อจะเห็นรูปและสั่งซื้อให้</p>
    <div className="request-actions">
      <button type="button" className="ghost-button" onClick={() => setOpen(false)}>ยกเลิก</button>
      <button type="button" className="button" onClick={save}><ActionLabel busy={busy}>บันทึกอะไหล่ใหม่</ActionLabel></button>
    </div>
  </fieldset>;
}
