"use client";

import { ActionLabel } from "../action-label";

import { useState, type FormEvent } from "react";
import { submitPartRequest } from "./actions";
import type { readJobParts } from "./parts-store";
import { cancelledByCustomer } from "./model";
import { PartPicker } from "../stock/pickers";
import type { Finding } from "./findings";
import { NewPartForm, type AddedPart } from "./new-part";

const timestamp = new Intl.DateTimeFormat("th-TH", {timeZone:"Asia/Bangkok", dateStyle:"short", timeStyle:"short"});
type JobParts = NonNullable<Awaited<ReturnType<typeof readJobParts>>>;
type Line = { id: number; code: string; quantity: string; key: string; search?: string; picker?: number; typed?: string };

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2,"0")).join("");
let nextId = 1;
const blankLine = (): Line => ({id: nextId++, code: "", quantity: "1", key: ""});

/** One request line per technician finding not yet requested: stock parts come chosen; typed ones
 * start as a search for the technician to pick the matching stock part. The same part is merged
 * into one line, since a request may not name a part twice. A second request is for newly found parts,
 * so the typed findings, which the first one already dealt with, are not repeated. */
function suggestedLines(findings: Finding[], data: JobParts): Line[] {
  const requested = new Set(data.requests.filter(r => r.status !== "rejected").map(r => r.part_code));
  const lines: Line[] = [];
  for (const f of findings) {
    const inStock = f.part_code && data.stock.some(item => item.code === f.part_code);
    if (inStock && requested.has(f.part_code!)) continue;
    if (!inStock && requested.size) continue;
    const same = inStock ? lines.find(line => line.code === f.part_code) : undefined;
    if (same) same.quantity = String(Number(same.quantity) + f.quantity);
    else lines.push({...blankLine(), code: inStock ? f.part_code! : "", search: inStock ? undefined : f.description, quantity: String(f.quantity)});
  }
  return lines;
}

export function PartsPanel({ job, data, canRequest: allowed, findings = [] }: { job: number; data: JobParts; canRequest: boolean; findings?: Finding[] }) {
  const suggested = suggestedLines(findings, data);
  const [lines, setLines] = useState<Line[]>(() => suggested.length ? suggested : [blankLine()]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [justSent, setJustSent] = useState(false);
  // One request per approval of the job (one form shares one requested_at); rejected requests do not count.
  // After an approved extra cost, or a step back to the parts step, one more may be sent. Once sent, the form is hidden (the admin too).
  const sentRounds = new Set(data.requests.filter(r => r.status !== "rejected").map(r => r.requested_at)).size;
  const sent = justSent || sentRounds >= data.rounds;
  const allRejected = !sent && data.requests.length > 0 && data.requests.every(r => r.status === "rejected");
  const extraRound = !sent && sentRounds > 0;
  const canRequest = allowed && !sent;
  const [added, setAdded] = useState<AddedPart[]>([]);
  const stock = [...data.stock.filter(item => !added.some(a => a.code === item.code)), ...added];
  const photos = new Set([...data.photos, ...added.map(a => a.code)]);
  const stockOf = (code: string) => stock.find(item => item.code === code);
  const ready = lines.every(line => stockOf(line.code) && Number(line.quantity) >= 1);
  const chosen = lines.map(l => l.code).filter(Boolean);
  const duplicate = new Set(chosen).size !== chosen.length;

  // Any edit makes the line a new request, so it gets a new key when sent.
  function update(id: number, change: Partial<Line>) {
    setLines(all => all.map(line => line.id === id ? {...line, ...change, key: ""} : line));
    setMessage("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || duplicate || busy) return;
    const keyed = lines.map(line => ({...line, key: line.key || newKey()}));
    setLines(keyed);
    setBusy(true);
    setMessage("");
    try {
      const error = await submitPartRequest(job, keyed.map(line => ({
        code: line.code, quantity: Number(line.quantity), shownStock: stockOf(line.code)!.on_hand, key: line.key,
      })));
      setMessage(error ?? `ส่งคำขอเบิกอะไหล่ ${keyed.length} รายการแล้ว`);
      if (!error) { setLines([blankLine()]); setJustSent(true); }
    } catch { setMessage("ส่งคำขอไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง"); }
    finally { setBusy(false); }
  }

  return <section className="surface form-card" id="part-request">
    <h2>{canRequest ? "ขอเบิกอะไหล่" : "คำขอเบิกอะไหล่"}</h2>
    {allowed && sent && <p className="info-note" role="status"><strong>✓ ส่งคำขอเบิกอะไหล่แล้ว</strong> · รอฝ่ายจัดซื้อดำเนินการ</p>}
    {allowed && allRejected && <p className="info-note" role="status">ฝ่ายจัดซื้อปฏิเสธคำขอทั้งหมดของใบงานนี้ ส่งคำขอใหม่ได้</p>}
    {allowed && extraRound && <p className="info-note" role="status">ส่งคำขอเบิกอะไหล่เพิ่มได้อีก 1 ครั้ง (ลูกค้ายืนยันค่าใช้จ่ายเพิ่ม หรือผู้จัดการย้อนงานกลับมาขั้นนี้)</p>}
    {allowed && findings.length > 0 && <div className="info-note">
      <strong>อะไหล่ / สิ่งที่ต้องเปลี่ยน (จากช่างเทคนิค)</strong>
      <ul>{findings.map((f, i) => <li key={i}>{f.part_code ? `${f.part_code} · ` : ""}{f.description} — {f.quantity} ชิ้น</li>)}</ul>
      {canRequest && suggested.length > 0 && <small>ใส่ทุกรายการลงในแบบฟอร์มด้านล่างให้แล้ว รายการที่ช่างพิมพ์เองให้คลิกช่องแล้วเลือกอะไหล่จากสต็อก</small>}
    </div>}
    {canRequest && (data.stock.length ? <form className="repair-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <ol className="request-lines">{lines.map((line, index) => {
          const part = stockOf(line.code);
          return <li key={line.id}>
            <div className="request-line-head"><strong>รายการที่ {index + 1}</strong>
              {lines.length > 1 && <button type="button" className="text-link" onClick={() => setLines(all => all.filter(l => l.id !== line.id))}>ลบรายการ</button>}
            </div>
            <PartPicker key={line.picker ?? 0} parts={stock} value={line.code} initialSearch={line.search} onChange={p => update(line.id, {code: p?.code ?? ""})}
              onSearch={typed => setLines(all => all.map(l => l.id === line.id ? {...l, typed} : l))} />
            {!part && line.search && <p className="repair-error">ยังไม่ได้เลือกอะไหล่จากสต็อก (ช่างพิมพ์ไว้ว่า “{line.search}”) ถ้าไม่มีในระบบให้กดเพิ่มอะไหล่ใหม่ด้านล่าง</p>}
            {!part && <NewPartForm job={job} initialName={(line.typed ?? line.search ?? "").trim()} onAdded={p => {
              setAdded(all => [...all, p]);
              update(line.id, {code: p.code, picker: (line.picker ?? 0) + 1});
            }} />}
            {part && photos.has(part.code) && <a className="part-photo-link" href={`/admin/photos?part=${encodeURIComponent(part.code)}`} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/admin/photos?part=${encodeURIComponent(part.code)}`} alt={`รูปอะไหล่ ${part.code}`} /></a>}
            {part && <p className="info-note" role="status"><strong>คงเหลือ {part.on_hand.toLocaleString("th-TH")} ชิ้น</strong>
              {part.updated_at && <> · ข้อมูล ณ {timestamp.format(new Date(part.updated_at))}</>}</p>}
            <label>จำนวนที่ขอ (ชิ้น)<input type="number" min="1" max="2147483647" step="1" required value={line.quantity}
              onChange={e => update(line.id, {quantity: e.target.value})} /></label>
            {part && Number(line.quantity) > part.on_hand && (added.some(a => a.code === part.code)
              ? <p className="info-note">เพิ่มอะไหล่ใหม่เข้าระบบแล้ว ส่งคำขอได้เลย ฝ่ายจัดซื้อจะสั่งซื้อให้</p>
              : <p className="repair-error">จำนวนที่ขอมากกว่ายอดคงเหลือในสต๊อก</p>)}
          </li>;
        })}</ol>
        {duplicate && <p className="repair-error">มีอะไหล่ซ้ำกันในรายการ กรุณารวมเป็นบรรทัดเดียว</p>}
        <div className="request-actions">
          <button type="button" className="ghost-button" onClick={() => setLines(all => [...all, blankLine()])}>+ เพิ่มรายการ</button>
          <button className="button" type="submit" disabled={!ready || duplicate}>
            <ActionLabel busy={busy} pendingText="กำลังส่ง…">{`ส่งคำขอเบิกอะไหล่${lines.length > 1 ? ` (${lines.length} รายการ)` : ""}`}</ActionLabel></button>
        </div>
      </fieldset>
    </form> : <p>ยังไม่มีข้อมูลสต๊อกอะไหล่สำหรับเลือกเบิก</p>)}
    {message && <p role="status">{message}</p>}
    {data.requests.length > 0 && <><h3>คำขอของใบงานนี้</h3>
      <ul>{data.requests.map(r => <li key={r.request_key}><strong>{r.part_code} · {r.part_name}</strong> — {r.quantity} ชิ้น · {r.requested_by} · {timestamp.format(new Date(r.requested_at))}
        {" · "}<strong>{r.status === "issued" ? `ตัดสต็อกแล้ว${r.handled_by ? " โดย " + r.handled_by : ""}` : r.status === "rejected" ? (r.handled_by === cancelledByCustomer ? "ปิดคำขอแล้ว ลูกค้ายกเลิกการซ่อม" : "ฝ่ายจัดซื้อปฏิเสธ") : r.ordered_po ? `สั่งซื้อแล้ว (${r.ordered_po}) รอของเข้า` : "รอฝ่ายจัดซื้อตัดสต็อก"}</strong></li>)}</ul>
    </>}
  </section>;
}
