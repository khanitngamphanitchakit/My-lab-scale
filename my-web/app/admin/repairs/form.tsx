"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordRepair } from "./actions";
import { showToast } from "../toast";
import { billingStage, cancelledStatus, contactChannels, contactDetailFields, depositMethods, otherChannel, jobNumber, maxPhotos, noChargeStatus, partsStage, returnStage, stageOf, statusLabel, workflow } from "./model";
import { availableStatuses, canEditQuotation, canRecordEstimate, correctionTargets, handoffAfter, hasAccess, invoicedStatus, type Operator } from "./permissions";
import { preparePhoto } from "./photo";
import { RepairCamera } from "./camera";
import { ActionLabel } from "../action-label";
import { IntakeContactFields, useQuoteDraft } from "./quotation-panel";
import { analysisStatus, type StockChoice } from "./findings";
import { FindingsEditor, rowsToFindings } from "./findings-editor";


// analysis: the technician's "วิเคราะห์อาการ" form, which also lists the parts to replace for sales.
export function RepairForm({ actor, job = 0, latest = 0, status = workflow[0].options[0], correction = false, quotationStatus = null, billing = false, inspectionFee = false, lockStage = false, analysis = false, stock = [] }: { correction?: boolean; quotationStatus?: string | null; billing?: boolean; inspectionFee?: boolean; lockStage?: boolean; analysis?: boolean; stock?: StockChoice[]; actor: Operator; job?: number; latest?: number; status?: string }) {
  const [findingRows, setFindingRows] = useState([{ text: "", quantity: "1" }]);
  const router = useRouter();
  const draft = useQuoteDraft();
  const [stageTitle, setStageTitle] = useState((stageOf(status) ?? workflow[0]).title);
  const stage = workflow.find(item => item.title === stageTitle)!;
  const options = actor.owner ? stage.options : availableStatuses(actor,status);
  // After the invoice the next thing finance records is the payment, so that is what the form starts on.
  const [chosen, setChosen] = useState(status === invoicedStatus || status === "รอชำระเงิน" ? "รับชำระแล้ว" : status);
  const selectedStatus = analysis ? analysisStatus : options.includes(chosen) ? chosen : options[0];
  const technicianEntry = job > 0 && canRecordEstimate(actor, status, selectedStatus);
  const next = handoffAfter.indexOf(selectedStatus) + 1;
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
    const quoteToSave = !billing && !correction && draft?.dirty ? draft.quote : null;
    if (quoteToSave && draft) data.set("quotation", JSON.stringify({version:draft.version,quote:quoteToSave}));
    requestKey.current ||= Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, "0")).join("");
    data.set("key", requestKey.current);
    if (analysis) {
      const findings = rowsToFindings(findingRows, stock);
      if (findings.some(item => !Number.isInteger(item.quantity) || item.quantity < 1)) { setError("จำนวนอะไหล่ต้องเป็นเลขเต็มตั้งแต่ 1"); return; }
      data.set("findings", JSON.stringify(findings));
    }
    for (const photo of photos) data.append("photos", photo.file);
    setBusy("กำลังบันทึก…");
    setError("");
    try {
      const result = await recordRepair(data);
      if (result.error) { setError(result.error); return; }
      if (quoteToSave && draft) draft.saved(quoteToSave,draft.version+1);
      let destination = "/admin?job=" + result.id;
      if (billing) destination = "/admin";
      else if (analysis && hasAccess(actor, "analysis")) destination = "/admin?queue=analysis";
      else if (job === 0 && actor.roles.includes("cs")) destination = hasAccess(actor, "mine") ? "/admin?queue=mine" : "/admin";
      else if (job === 0 && hasAccess(actor, "quotation")) destination = "/admin?queue=quotation";
      showToast(billing ? "บันทึกการออกบิลแล้ว" : analysis ? "บันทึกผลวิเคราะห์อาการแล้ว"
        : job === 0 && result.id ? `เปิดใบงาน ${jobNumber(result.id)} แล้ว` : data.get("status") ? `บันทึกสถานะ "${statusLabel(String(data.get("status")))}" แล้ว` : "บันทึกแล้ว");
      router.replace(destination);
      router.refresh();
    } catch {
      setError("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");
    } finally { setBusy(""); }
  }

  if (billing) return <form onSubmit={submit} className="repair-form">
    <fieldset disabled={Boolean(busy)}>
      <input type="hidden" name="status" value={invoicedStatus} />
      <input type="hidden" name="kind" value="ใบแจ้งหนี้" />
      <label>เลขที่ใบแจ้งหนี้<input name="reference" maxLength={200} /></label>
      <label>รายละเอียด<textarea name="note" rows={2} required maxLength={3000} defaultValue={inspectionFee ? "ออกใบแจ้งหนี้ค่าตรวจเช็ค (ลูกค้ายกเลิกการซ่อม)" : invoicedStatus} /></label>
      {error && <p className="repair-error" role="alert">{error}</p>}
      <button className="button" type="submit"><ActionLabel busy={Boolean(busy)} pendingText={busy || undefined}>
        {inspectionFee ? "บันทึกการออกบิลค่าตรวจเช็ค" : "บันทึกการออกบิล"}</ActionLabel></button>
    </fieldset>
  </form>;

  if (correction) return <form onSubmit={submit} className="repair-form">
    <fieldset disabled={Boolean(busy)}>
      <input type="hidden" name="correction" value="1" />
      <p className="info-note">ใช้เมื่อกดผิดขั้น งานจะกลับไปเริ่มขั้นที่เลือก และต้องทำขั้นหลังจากนั้นใหม่ ประวัติเดิมยังอยู่ครบ
        อะไหล่ที่ตัดสต็อกไปแล้วจะไม่คืนเอง ถ้าไม่ได้ใช้ให้ฝ่ายจัดซื้อรับกลับเข้าสต็อก ถ้าเบิกผิดให้ย้อนไปขั้นจัดการอะไหล่ ช่างจะส่งคำขอเบิกใหม่ได้ 1 ครั้ง</p>
      <label>ส่งใบงานกลับไปขั้นตอน<select name="status" required defaultValue="">
        <option value="" disabled>เลือกขั้นตอน</option>
        {correctionTargets(status, quotationStatus).map(target => <option key={target} value={target}>{stageOf(target)?.title}</option>)}
      </select></label>
      <label>เหตุผลที่ย้อนสถานะ<textarea name="note" required maxLength={3000} rows={3} /></label>
      {error && <p className="repair-error" role="alert">{error}</p>}
      <button className="button" type="submit"><ActionLabel busy={Boolean(busy)} pendingText={busy || undefined}>ยืนยันการย้อนสถานะ</ActionLabel></button>
    </fieldset>
  </form>;

  return <form onSubmit={submit} className="repair-form">
    <fieldset disabled={Boolean(busy)}>
      {!job && <>
        <label>ลูกค้าหรือหน่วยงาน<input name="customer" required maxLength={150} /></label>
        <ContactChannelFields />
        <label>ชื่อเครื่อง / รุ่น<input name="equipment" required maxLength={150} /></label>
        <label>หมายเลขเครื่อง (ถ้ามี)<input name="serial" maxLength={100} /></label>
        <IntakeContactFields />
        <fieldset className="deposit-fields">
          <legend>มัดจำค่าตรวจเช็ค (ถ้ามี)</legend>
          <label>จำนวนเงิน (บาท)<input name="depositAmount" type="number" min="0" step="0.01" inputMode="decimal" placeholder="เว้นว่างถ้าไม่มี" /></label>
          <label>วิธีชำระ<select name="depositMethod" defaultValue={depositMethods[0]}>
            {depositMethods.map(method => <option key={method}>{method}</option>)}
          </select></label>
        </fieldset>
      </>}
      {job > 0 && actor.owner && !lockStage && !analysis && <label>ขั้นตอนงาน<select value={stageTitle} onChange={event => { setStageTitle(event.target.value); setChosen(""); }}>
        {workflow.map((item, i) => <option key={item.title} value={item.title}>{i + 1}. {item.title}</option>)}
      </select></label>}
      {analysis ? <div className="stage-guide"><strong>ช่างเทคนิค</strong><p>บันทึกอาการที่ตรวจพบและอะไหล่ที่ต้องเปลี่ยน จากนั้นฝ่ายขายจะทำใบเสนอราคา</p></div>
      : <div className="stage-guide"><strong>{stage.role}</strong><p>{stage.activity}</p></div>}
      {analysis ? <input type="hidden" name="status" value={analysisStatus} />
      : stage === workflow[0] ? <label>สถานะงานซ่อม<input name="status" value="รับเครื่องแล้ว" readOnly /></label> :
      <label>สถานะงานซ่อม<select key={stageTitle} name="status" value={selectedStatus} onChange={event => setChosen(event.target.value)}>
        {options.map(option => <option key={option} value={option}>{statusLabel(option)}</option>)}
      </select></label>}
      <label>{analysis ? "อาการที่ตรวจพบ" : technicianEntry ? "รายละเอียดที่ต้องซ่อม / อาการ (ถ้ามี)" : job ? "รายละเอียดงานซ่อมภายใน (ถ้ามี)" : "รายละเอียดงาน"}
        {/* Required only when the job is opened (the customer's complaint) and for the analysis (what the technician found). */}
        <textarea name="note" required={!job || analysis} maxLength={3000} rows={4} placeholder={analysis ? "อธิบายอาการเสียที่ตรวจพบและสาเหตุ" : technicianEntry ? "อธิบายอาการที่ตรวจพบและงานที่ต้องซ่อม" : job ? "ระบุสิ่งที่ตรวจพบ งานที่ทำ และขั้นตอนถัดไป" : "อาการเสียหรืองานที่ลูกค้าแจ้ง"} />
      </label>
      {analysis && <FindingsEditor stock={stock} rows={findingRows} onChange={setFindingRows} />}
      {!analysis && technicianEntry && canEditQuotation(actor) && <a href="#quotation" className="repair-link">กรอกรายการซ่อมและราคาสำหรับใบเสนอราคา</a>}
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
      {selectedStatus === noChargeStatus && <p className="info-note">ระบบจะส่งใบงานไปขั้น {workflow[partsStage].title} อัตโนมัติ</p>}
      {selectedStatus === cancelledStatus && <p className="info-note">ระบบจะส่งใบงานไปขั้น {workflow[returnStage].title} เพื่อส่งคืนเครื่อง แล้วจึงไปขั้น {workflow[billingStage].title} เพื่อออกบิลค่าตรวจเช็ค</p>}
      {next > 1 && hasAccess(actor,"handoff") && <label className="handoff-option" key={selectedStatus}><input type="checkbox" name="handoff" defaultChecked /> ส่งต่อไปขั้น {workflow[next].title} · {workflow[next].role}</label>}
      {error && <p className="repair-error" role="alert">{error}</p>}
      <button className="button" type="submit"><ActionLabel busy={Boolean(busy)} pendingText={busy || undefined}>
        {analysis ? "บันทึกผลวิเคราะห์และส่งให้ฝ่ายขาย" : job ? "บันทึกภายใน" : "รับเครื่องและออกเลข Job"}</ActionLabel></button>
    </fieldset>
  </form>;
}

/** How the customer contacted us, with a box for the number, email or account when the channel has one. */
function ContactChannelFields() {
  const [channel, setChannel] = useState("");
  const box = contactDetailFields[channel];
  return <>
    <label>ลูกค้าติดต่อมาทาง<select name="contactChannel" required value={channel} onChange={event => setChannel(event.target.value)}>
      <option value="" disabled>เลือกช่องทาง</option>
      {contactChannels.map(option => <option key={option}>{option}</option>)}
    </select></label>
    {channel === otherChannel && <label>ระบุช่องทาง<input name="contactVia" required maxLength={100}
      placeholder="เช่น วอร์คอิน/หน้างาน" autoComplete="off" /></label>}
    {box && <label key={channel}>{box.label}<input name="contactDetail" type={box.type} required maxLength={200}
      placeholder={box.placeholder} autoComplete="off" /></label>}
  </>;
}
