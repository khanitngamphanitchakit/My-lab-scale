"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { maxFindings, stockLabel, type Finding, type StockChoice } from "./findings";

type Row = { text: string; quantity: string };
const optionValue = (part: StockChoice) => `${part.code} · ${stockLabel(part)}`;
const maxShown = 60;

/** Turns the rows into findings; text matching a stock suggestion is linked to that part. */
export function rowsToFindings(rows: Row[], stock: StockChoice[]): Finding[] {
  const byValue = new Map(stock.map(part => [optionValue(part), part]));
  return rows.filter(row => row.text.trim()).map(row => {
    const part = byValue.get(row.text.trim());
    return { part_code: part?.code ?? null, description: part ? stockLabel(part) : row.text.trim(), quantity: Number(row.quantity) };
  });
}

function matches(stock: StockChoice[], query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? stock.filter(part => {
    const text = optionValue(part).toLowerCase();
    return words.every(word => text.includes(word));
  }) : stock;
  return found.slice(0, maxShown);
}

/** One row's text box: type freely, or click it to pick (or re-pick) from the whole stock list. */
function PartPicker({ id, stock, value, onChange }: { id: string; stock: StockChoice[]; value: string; onChange: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(true);
  const [active, setActive] = useState(0);
  const options = open && stock.length ? matches(stock, showAll ? "" : value) : [];
  const openAll = () => { setOpen(true); setShowAll(true); setActive(0); };
  const choose = (part: StockChoice) => { onChange(optionValue(part)); setOpen(false); };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return openAll();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(index => options.length ? (index + step + options.length) % options.length : 0);
    } else if (event.key === "Enter" && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === "Escape") setOpen(false);
  };
  return <div className="part-picker">
    <input id={id} value={value} maxLength={300} autoComplete="off" role="combobox" aria-expanded={options.length > 0}
      aria-controls={`${id}-list`} placeholder="เช่น โหลดเซลล์ 50 kg หรือรหัสอะไหล่"
      onFocus={openAll} onClick={() => { if (!open) openAll(); }} onBlur={() => setOpen(false)} onKeyDown={keys}
      onChange={event => { onChange(event.target.value); setOpen(true); setShowAll(false); setActive(0); }} />
    {options.length > 0 && <ul id={`${id}-list`} role="listbox" className="part-picker-list">
      {options.map((part, index) => <li key={part.code} role="option" aria-selected={optionValue(part) === value}
        className={index === active ? "active" : undefined}
        onMouseDown={event => { event.preventDefault(); choose(part); }} onMouseEnter={() => setActive(index)}>
        <span>{optionValue(part)}</span><small>คงเหลือ {part.on_hand}</small>
      </li>)}
    </ul>}
  </div>;
}

// Each row is typed freely or picked from the stock list.
export function FindingsEditor({ stock, rows, onChange }: { stock: StockChoice[]; rows: Row[]; onChange: (rows: Row[]) => void }) {
  const base = useId();
  const update = (index: number, patch: Partial<Row>) => onChange(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  const inStock = new Map(stock.map(part => [optionValue(part), part]));
  return <fieldset className="findings-editor">
    <legend>อะไหล่ / สิ่งที่ต้องเปลี่ยน</legend>
    <p>พิมพ์เอง หรือคลิกช่องแล้วเลือกจากสต็อกอะไหล่ (คลิกช่องเดิมเพื่อเลือกใหม่ได้) ฝ่ายขายจะนำรายการนี้ไปทำใบเสนอราคา</p>
    {rows.map((row, i) => {
      const part = inStock.get(row.text.trim());
      const id = `${base}-${i}`;
      return <div className="finding-row" key={i}>
        <div className="finding-field">
          <label htmlFor={id}>รายการที่ {i + 1}</label>
          <PartPicker id={id} stock={stock} value={row.text} onChange={text => update(i, { text })} />
          {part && <small className={part.on_hand > 0 ? "finding-stock" : "finding-stock out"}>จากสต็อก · คงเหลือ {part.on_hand}</small>}
        </div>
        <label>จำนวน<input type="number" min="1" step="1" value={row.quantity} required={Boolean(row.text.trim())}
          onChange={event => update(i, { quantity: event.target.value })} /></label>
        <button type="button" className="repair-link" onClick={() => onChange(rows.filter((_, j) => j !== i))}
          aria-label={`ลบรายการที่ ${i + 1}`}>ลบ</button>
      </div>;
    })}
    {rows.length < maxFindings && <button type="button" className="ghost-button" onClick={() => onChange([...rows, { text: "", quantity: "1" }])}>+ เพิ่มรายการ</button>}
  </fieldset>;
}
