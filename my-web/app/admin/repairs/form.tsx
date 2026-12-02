"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { maxPhotos, statuses } from "./model";
import { preparePhoto } from "./photo";
import { RepairCamera } from "./camera";


export function RepairForm({ job = 0, latest = 0, status = statuses[0] }: { job?: number; latest?: number; status?: string }) {
  const router = useRouter();
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const urls = useRef(new Set<string>());
  const requestKey = useRef("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    const active = urls.current;
    return () => { for (const url of active) URL.revokeObjectURL(url); };
  }, []);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    await attachFiles(selected);
  }

  async function attachFiles(selected: File[]) {
    if (!selected.length) return;
    if (photos.length + selected.length > maxPhotos) { setError("เลือกได้รวมไม่เกิน 4 รูปต่อบันทึก"); return; }
    setError("");
    setBusy("กำลังเตรียมรูป…");
    try {
      const files: File[] = [];
      for (const file of selected) files.push(await preparePhoto(file));
      addPrepared(files);
    } catch {
      setError("อ่านภาพไม่ได้ กรุณาลองใช้ภาพ JPG, PNG หรือ WebP");
    } finally { setBusy(""); }
  }

  function addPrepared(files: File[]) {
    const next = files.map(file => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { file, url };
    });
    setPhotos(previous => [...previous, ...next]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    data.set("job", String(job));
    data.set("latest", String(latest));
    requestKey.current ||= Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, "0")).join("");
    data.set("key", requestKey.current);
    if (!job) data.set("status", statuses[0]);
    for (const photo of photos) data.append("photos", photo.file);
    setBusy("กำลังบันทึก…");
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) { setError(result.error); return; }
      router.replace("/admin?job=" + result.id);
      router.refresh();
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(""); }
  }

  return <form onSubmit={submit} className="repair-form">
    <fieldset disabled={Boolean(busy)}>
      {!job && <>
        <label>ลูกค้าหรือหน่วยงาน<input name="customer" required maxLength={150} /></label>
        <label>ชื่อเครื่อง / รุ่น<input name="equipment" required maxLength={150} /></label>
        <label>หมายเลขเครื่อง (ถ้ามี)<input name="serial" maxLength={100} /></label>
      </>}
      {job > 0 && <label>สถานะงานซ่อม<select name="status" defaultValue={status}>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>}
      <label>{job ? "รายละเอียดที่ซ่อมสำหรับลูกค้า" : "อาการที่แจ้งเมื่อรับเครื่อง"}
        <textarea name="note" required maxLength={3000} rows={4} placeholder={job ? "ระบุสิ่งที่ตรวจพบ งานที่ทำ และขั้นตอนถัดไป" : "เช่น เครื่องชั่งเปิดติด แต่น้ำหนักแสดงผลไม่คงที่"} />
      </label>
      <div className="photo-tools"><strong>รูปประกอบ</strong><span>สูงสุด 4 รูปต่อบันทึก</span></div>
      <div className="photo-controls">
        <button type="button" className="file-button" disabled={photos.length >= maxPhotos} onClick={() => { setError(""); setCameraOpen(true); }}>ถ่ายรูป</button>
        <label className="file-button">เลือกจากเครื่อง<input type="file" accept="image/*" multiple onChange={choose} /></label>
      </div>
      {cameraOpen && <RepairCamera onClose={() => setCameraOpen(false)}
        onCapture={file => { addPrepared([file]); setCameraOpen(false); }}
        onNativePhoto={file => { setCameraOpen(false); void attachFiles([file]); }} />}
      {photos.length > 0 && <div className="repair-thumbs">{photos.map(({url}, i) => <div key={url}>
        {/* Local object URLs cannot use the Next image optimizer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={`รูปที่เลือก ${i + 1}`} />
        <button type="button" onClick={() => {
          setPhotos(photos.filter(p => p.url !== url)); urls.current.delete(url); URL.revokeObjectURL(url);
        }} aria-label={`เอารูปที่ ${i + 1} ออก`}>เอาออก</button>
      </div>)}</div>}
      {error && <p className="repair-error" role="alert">{error}</p>}
      <button className="button" type="submit">{busy || (job ? "บันทึกความคืบหน้า" : "สร้างใบงาน")}</button>
    </fieldset>
  </form>;
}
