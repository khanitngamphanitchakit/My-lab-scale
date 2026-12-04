"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
<<<<<<< HEAD
import { billingStage, cancelledStatus, maxPhotos, noChargeStatus, stageOf, workflow } from "./model";
import { availableStatuses, canRecordEstimate, correctionTargets, handoffAfter, invoicedStatus, type Operator } from "./permissions";
=======
import { maxPhotos, stageOf, workflow } from "./model";
import { availableStatuses, canEditQuotation, canRecordEstimate, correctionTargets, handoffAfter, hasAccess, invoicedStatus, type Operator } from "./permissions";
>>>>>>> 017ea35f0922e0d89d9fbd3d407ac61616ed0ff2
import { preparePhoto } from "./photo";
import { RepairCamera } from "./camera";
import { IntakeContactFields, useQuoteDraft } from "./quotation-panel";

const chargeChoices = { invoice: "คิดค่าใช้จ่าย (ออกใบแจ้งหนี้)", free: "ไม่มีค่าใช้จ่าย", warranty: "อยู่ในประกัน (ไม่มีค่าใช้จ่าย)" };

export function RepairForm({ actor, job = 0, latest = 0, status = workflow[0].options[0], correction = false, billing = false, inspectionFee = false }: { correction?: boolean; billing?: boolean; inspectionFee?: boolean; actor: Operator; job?: number; latest?: number; status?: string }) {
  const router = useRouter();
  const draft = useQuoteDraft();
  const [stageTitle, setStageTitle] = useState((stageOf(status) ?? workflow[0]).title);
  const stage = workflow.find(item => item.title === stageTitle)!;
  const options = actor.owner ? stage.options : availableStatuses(actor,status);
  const [chosen, setChosen] = useState(status);
  const selectedStatus = options.includes(chosen) ? chosen : options[0];
  const technicianEntry = job > 0 && canRecordEstimate(actor, status, selectedStatus);
  const next = handoffAfter.indexOf(selectedStatus) + 1;
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const urls = useRef(new Set<string>());
  const requestKey = useRef("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [charge, setCharge] = useState<keyof typeof chargeChoices>("invoice");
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
    const quoteToSave = !correction && draft?.dirty ? draft.quote : null;
    if (quoteToSave && draft) data.set("quotation", JSON.stringify({version:draft.version,quote:quoteToSave}));
    requestKey.current ||= Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, "0")).join("");
    data.set("key", requestKey.current);
    for (const photo of photos) data.append("photos", photo.file);
    setBusy("กำลังบันทึก…");
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) { setError(result.error); return; }
      if (quoteToSave && draft) draft.saved(quoteToSave,draft.version+1);
      router.replace(billing ? "/admin?queue=billing" : "/admin?job=" + result.id);
      router.refresh();
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(""); }
  }

  if (billing) {
    const free = charge !== "invoice";
    return <form onSubmit={submit} className="repair-form">
    <fieldset disabled={Boolean(busy)}>
      <div className="billing-charge" role="radiogroup" aria-label="ค่าใช้จ่ายของงานนี้">
        <strong>ค่าใช้จ่ายของงานนี้</strong>
        {(Object.entries(chargeChoices) as [keyof typeof chargeChoices, string][]).map(([key,label]) =>
          <label key={key}><input type="radio" name="charge" checked={charge === key} onChange={() => setCharge(key)} />{label}</label>)}
      </div>
      <input type="hidden" name="status" value={free ? noChargeStatus : invoicedStatus} />
      {free ? <p className="info-note">ไม่ต้องออกใบแจ้งหนี้ ระบบจะปิดงานให้ทันทีหลังบันทึก</p> : <>
        <input type="hidden" name="kind" value="ใบแจ้งหนี้" />
        <label>เลขที่ใบแจ้งหนี้<input name="reference" maxLength={200} /></label>
      </>}
      <label>รายละเอียด<textarea key={charge} name="note" rows={2} required maxLength={3000}
        defaultValue={free ? chargeChoices[charge] : inspectionFee ? "ออกใบแจ้งหนี้ค่าตรวจเช็ค (ลูกค้ายกเลิกการซ่อม)" : invoicedStatus} /></label>
      {error && <p className="repair-error" role="alert">{error}</p>}
      <button className="button" type="submit">{busy || (free ? "บันทึกและปิดงาน" : inspectionFee ? "บันทึกการออกบิลค่าตรวจเช็ค" : "บันทึกการออกบิล")}</button>
    </fieldset>
  </form>;
  }

  if (correction) return <form onSubmit={submit} className="repair-form">
    <fieldset disabled={Boolean(busy)}>
      <input type="hidden" name="correction" value="1" />
      <label>ส่งใบงานกลับไปขั้นตอน<select name="status" required defaultValue="">
        <option value="" disabled>เลือกขั้นตอน</option>
        {correctionTargets(status).map(target => <option key={target}>{target}</option>)}
      </select></label>
      <label>เหตุผลที่ย้อนสถานะ<textarea name="note" required maxLength={3000} rows={3} /></label>
      {error && <p className="repair-error" role="alert">{error}</p>}
      <button className="button" type="submit">{busy || "ยืนยันการย้อนสถานะ"}</button>
    </fieldset>
  </form>;

  return <form onSubmit={submit} className="repair-form">
    <fieldset disabled={Boolean(busy)}>
      {!job && <>
        <label>ลูกค้าหรือหน่วยงาน<input name="customer" required maxLength={150} /></label>
        <label>ชื่อเครื่อง / รุ่น<input name="equipment" required maxLength={150} /></label>
        <label>หมายเลขเครื่อง (ถ้ามี)<input name="serial" maxLength={100} /></label>
        <IntakeContactFields />
      </>}
      {job > 0 && actor.owner && <label>ขั้นตอนงาน<select value={stageTitle} onChange={event => { setStageTitle(event.target.value); setChosen(""); }}>
        {workflow.map((item, i) => <option key={item.title} value={item.title}>{i + 1}. {item.title}</option>)}
      </select></label>}
      <div className="stage-guide"><strong>{stage.role}</strong><p>{stage.activity}</p></div>
      {stage === workflow[0] ? <label>สถานะงานซ่อม<input name="status" value="รับเครื่องแล้ว" readOnly /></label> :
      <label>สถานะงานซ่อม<select key={stageTitle} name="status" value={selectedStatus} onChange={event => setChosen(event.target.value)}>
        {options.map(option => <option key={option}>{option}</option>)}
      </select></label>}
      <label>{technicianEntry ? "รายละเอียดที่ต้องซ่อม / อาการ" : job ? "รายละเอียดงานซ่อมภายใน" : "รายละเอียดงาน / ของที่ต้องเปลี่ยน"}
        <textarea name="note" required maxLength={3000} rows={4} placeholder={technicianEntry ? "อธิบายอาการที่ตรวจพบและงานที่ต้องซ่อม" : job ? "ระบุสิ่งที่ตรวจพบ งานที่ทำ และขั้นตอนถัดไป" : "เช่น เปลี่ยนโหลดเซลล์ 1 ตัว, สอบเทียบใหม่ (หนึ่งบรรทัดต่อหนึ่งรายการ)"} />
      </label>
      {technicianEntry && canEditQuotation(actor) && <a href="#quotation" className="repair-link">กรอกรายการซ่อมและราคาสำหรับใบเสนอราคา</a>}
      <details className="job-reference" key={stageTitle + "-reference"}>
        <summary>บันทึกเอกสารหรือการติดต่อ (ถ้ามี)</summary>
        <label>ประเภท<select name="kind">{stage.records.map(kind => <option key={kind}>{kind}</option>)}</select></label>
        <label>เลขที่หรือรายละเอียดอ้างอิง<input name="reference" maxLength={200} /></label>
      </details>
      {hasAccess(actor,"photos") && <><div className="photo-tools"><strong>รูปประกอบ</strong><span>สูงสุด 4 รูปต่อบันทึก</span></div>
      <div className="photo-controls">
        <button type="button" className="file-button" disabled={photos.length >= maxPhotos} onClick={() => { setError(""); setCameraOpen(true); }}>ถ่ายรูป</button>
        <label className="file-button">เลือกจากเครื่อง<input type="file" accept="image/*" multiple onChange={choose} /></label>
      </div></>}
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
<<<<<<< HEAD
      {selectedStatus === noChargeStatus && <p className="info-note">ระบบจะปิดงานให้ทันทีโดยไม่ต้องออกบิล</p>}
      {selectedStatus === cancelledStatus && <p className="info-note">ระบบจะส่งใบงานไปขั้น {workflow[billingStage].title} เพื่อออกบิลค่าตรวจเช็คอัตโนมัติ</p>}
      {next > 1 && <label className="handoff-option" key={selectedStatus}><input type="checkbox" name="handoff" /> ส่งต่อไปขั้น {workflow[next].title} · {workflow[next].role}</label>}
=======
      {next > 1 && hasAccess(actor,"handoff") && <label className="handoff-option" key={selectedStatus}><input type="checkbox" name="handoff" /> ส่งต่อไปขั้น {workflow[next].title} · {workflow[next].role}</label>}
>>>>>>> 017ea35f0922e0d89d9fbd3d407ac61616ed0ff2
      {error && <p className="repair-error" role="alert">{error}</p>}
      <button className="button" type="submit">{busy || (job ? "บันทึกภายใน" : "รับเครื่องและออกเลข Job")}</button>
    </fieldset>
  </form>;
}
