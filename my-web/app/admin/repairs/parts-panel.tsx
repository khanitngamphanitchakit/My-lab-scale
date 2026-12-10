"use client";

import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { submitPartRequest } from "./actions";
import type { readJobParts } from "./parts-store";

const timestamp = new Intl.DateTimeFormat("th-TH", {timeZone:"Asia/Bangkok", dateStyle:"short", timeStyle:"short"});
type JobParts = NonNullable<Awaited<ReturnType<typeof readJobParts>>>;

export function PartsPanel({ job, data, canRequest }: { job: number; data: JobParts; canRequest: boolean }) {
  const [code, setCode] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const key = useRef("");
  const part = data.stock.find(item => item.code === code);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Every typed word must appear in the code or the name (name, brand and model), in any order.
  const matches = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return data.stock.filter(item => words.every(w => `${item.code} ${item.name}`.toLowerCase().includes(w))).slice(0, 50);
  }, [data.stock, search]);
  function choose(item: JobParts["stock"][number]) {
    setCode(item.code); setSearch(`${item.code} · ${item.name}`); setOpen(false); setMessage(""); key.current = "";
  }
  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive(i => Math.min(i + 1, matches.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (event.key === "Enter" && open && matches[active]) { event.preventDefault(); choose(matches[active]); }
    else if (event.key === "Escape") setOpen(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!part || busy) return;
    key.current ||= Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2,"0")).join("");
    setBusy(true);
    setMessage("");
    try {
      const error = await submitPartRequest(job, code, Number(quantity), part.on_hand, key.current);
      setMessage(error ?? "ส่งคำขอเบิกอะไหล่แล้ว");
      if (!error) {
        key.current = "";
        setCode("");
        setSearch("");
        setQuantity("1");
      }
    } catch { setMessage("ส่งคำขอไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง"); }
    finally { setBusy(false); }
  }
  return <section className="surface form-card" id="part-request">
    <h2>{canRequest ? "ขอเบิกอะไหล่" : "คำขอเบิกอะไหล่"}</h2>
    {canRequest && (data.stock.length ? <form className="repair-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className="part-search">
          <label htmlFor="part-search-input">อะไหล่</label>
          <input id="part-search-input" type="search" role="combobox" aria-expanded={open} aria-controls="part-search-list"
            aria-autocomplete="list" autoComplete="off" placeholder="พิมพ์ค้นหา รหัส ชื่อ ยี่ห้อ หรือรุ่น" value={search}
            onChange={e => { setSearch(e.target.value); setCode(""); setOpen(true); setActive(0); setMessage(""); key.current = ""; }}
            onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey} />
          {open && <ul id="part-search-list" role="listbox">
            {matches.length ? matches.map((item, i) => <li key={item.code} role="option" aria-selected={i === active}
              onMouseDown={e => { e.preventDefault(); choose(item); }} onMouseEnter={() => setActive(i)}>
              <span><strong>{item.code}</strong> · {item.name}</span>
              <small className={item.on_hand > 0 ? undefined : "out"}>คงเหลือ {item.on_hand}</small>
            </li>) : <li className="empty">ไม่พบอะไหล่ที่ค้นหา</li>}
          </ul>}
        </div>
        {part && <p className="info-note" role="status"><strong>คงเหลือ {part.on_hand.toLocaleString("th-TH")} ชิ้น</strong>
          {part.updated_at && <> · ข้อมูล ณ {timestamp.format(new Date(part.updated_at))}</>}</p>}
        <label>จำนวนที่ขอ (ชิ้น)<input type="number" min="1" max="2147483647" step="1" required value={quantity}
          onChange={e => {setQuantity(e.target.value); setMessage(""); key.current = "";}} /></label>
        {part && Number(quantity) > part.on_hand && <p>จำนวนที่ขอมากกว่ายอดคงเหลือในสต๊อก</p>}
        <div><button className="button" type="submit" disabled={!part}>{busy ? "กำลังส่ง…" : "ส่งคำขอเบิกอะไหล่"}</button></div>
      </fieldset>
    </form> : <p>ยังไม่มีข้อมูลสต๊อกอะไหล่สำหรับเลือกเบิก</p>)}
    {message && <p role="status">{message}</p>}
    {data.requests.length > 0 && <><h3>คำขอของใบงานนี้</h3>
      <ul>{data.requests.map(r => <li key={r.request_key}><strong>{r.part_code} · {r.part_name}</strong> — {r.quantity} ชิ้น · {r.requested_by} · {timestamp.format(new Date(r.requested_at))}
        {" · "}<strong>{r.status === "issued" ? `ตัดสต็อกแล้ว${r.handled_by ? " โดย " + r.handled_by : ""}` : r.status === "rejected" ? "ฝ่ายจัดซื้อปฏิเสธ" : "รอฝ่ายจัดซื้อตัดสต็อก"}</strong></li>)}</ul>
    </>}
  </section>;
}
