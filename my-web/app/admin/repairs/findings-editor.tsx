"use client";

import { useId } from "react";
import { maxFindings, stockLabel, type Finding, type StockChoice } from "./findings";

type Row = { text: string; quantity: string };
const optionValue = (part: StockChoice) => `${part.code} · ${stockLabel(part)}`;

/** Turns the rows into findings; text matching a stock suggestion is linked to that part. */
export function rowsToFindings(rows: Row[], stock: StockChoice[]): Finding[] {
  const byValue = new Map(stock.map(part => [optionValue(part), part]));
  return rows.filter(row => row.text.trim()).map(row => {
    const part = byValue.get(row.text.trim());
    return { part_code: part?.code ?? null, description: part ? stockLabel(part) : row.text.trim(), quantity: Number(row.quantity) };
  });
}

// Each row is typed freely or picked from the stock list (the browser suggests as you type).
export function FindingsEditor({ stock, rows, onChange }: { stock: StockChoice[]; rows: Row[]; onChange: (rows: Row[]) => void }) {
  const list = useId();
  const update = (index: number, patch: Partial<Row>) => onChange(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  const inStock = new Map(stock.map(part => [optionValue(part), part]));
  return <fieldset className="findings-editor">
    <legend>อะไหล่ / สิ่งที่ต้องเปลี่ยน</legend>
    <p>พิมพ์เอง หรือพิมพ์รหัส/ชื่อแล้วเลือกจากสต็อกอะไหล่ ฝ่ายขายจะนำรายการนี้ไปทำใบเสนอราคา</p>
    <datalist id={list}>{stock.map(part => <option key={part.code} value={optionValue(part)} label={`คงเหลือ ${part.on_hand}`} />)}</datalist>
    {rows.map((row, i) => {
      const part = inStock.get(row.text.trim());
      return <div className="finding-row" key={i}>
        <label>รายการที่ {i + 1}<input id={`${list}-${i}`} list={list} value={row.text} maxLength={300} autoComplete="off"
          placeholder="เช่น โหลดเซลล์ 50 kg หรือรหัสอะไหล่" onChange={event => update(i, { text: event.target.value })}
          onFocus={event => { if (part) event.currentTarget.select(); }} />
          {part && <small className={part.on_hand > 0 ? "finding-stock" : "finding-stock out"}>จากสต็อก · คงเหลือ {part.on_hand}{" "}
            <button type="button" className="repair-link" onClick={() => {
              update(i, { text: "" });
              requestAnimationFrame(() => document.getElementById(`${list}-${i}`)?.focus());
            }}>เปลี่ยนรายการ</button></small>}
        </label>
        <label>จำนวน<input type="number" min="1" step="1" value={row.quantity} required={Boolean(row.text.trim())}
          onChange={event => update(i, { quantity: event.target.value })} /></label>
        <button type="button" className="repair-link" onClick={() => onChange(rows.filter((_, j) => j !== i))}
          aria-label={`ลบรายการที่ ${i + 1}`}>ลบ</button>
      </div>;
    })}
    {rows.length < maxFindings && <button type="button" className="ghost-button" onClick={() => onChange([...rows, { text: "", quantity: "1" }])}>+ เพิ่มรายการ</button>}
  </fieldset>;
}
