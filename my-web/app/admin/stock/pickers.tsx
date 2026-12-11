"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import "./pickers.css";

export type PickablePart = { code: string; name: string; brand?: string; model?: string; on_hand: number };

const label = (p: PickablePart) => [p.name, p.brand, p.model].filter(Boolean).join(" · ");
// Every typed word must appear somewhere in the code, name, brand or model, in any order.
export function matchParts<T extends PickablePart>(parts: T[], query: string, limit = 50) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return parts.filter(p => words.every(w => `${p.code} ${label(p)}`.toLowerCase().includes(w))).slice(0, limit);
}

// A text box that searches the part list; the chosen code is what the form submits.
export function PartPicker<T extends PickablePart>({ parts, value, onChange, name, placeholder, newOption, required, initialSearch, addHref, onSearch }: {
  parts: T[]; value: string; onChange: (part: T | null) => void; name?: string; placeholder?: string;
  newOption?: string; required?: boolean; /** Text to start the search box with when nothing is chosen. */ initialSearch?: string;
  /** Told about every change of the typed text. */ onSearch?: (search: string) => void;
  /** When nothing matches, offer a link to add the searched part (purchasing's new-part page). */ addHref?: (search: string) => string;
}) {
  const id = useId();
  const chosen = parts.find(p => p.code === value);
  const [search, setSearch] = useState(chosen ? `${chosen.code} · ${label(chosen)}` : initialSearch ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => matchParts(parts, search), [parts, search]);
  // The optional new-part row sits immediately before the first stock match.
  const firstIndex = newOption ? -1 : 0;
  const activeIndex = Math.max(firstIndex, Math.min(active, matches.length - 1));
  function choose(part: T | null) {
    onChange(part);
    setSearch(part ? `${part.code} · ${label(part)}` : "");
    setOpen(false);
  }
  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive(Math.min(activeIndex + 1, matches.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setOpen(true); setActive(Math.max(activeIndex - 1, firstIndex)); }
    else if (event.key === "Enter" && open && (matches[activeIndex] || (newOption && activeIndex === -1))) {
      event.preventDefault();
      choose(matches[activeIndex] ?? null);
    }
    else if (event.key === "Escape") setOpen(false);
  }
  return <div className="part-search">
    {name && <input type="hidden" name={name} value={value} />}
    <input type="search" role="combobox" aria-expanded={open} aria-controls={id} aria-autocomplete="list" autoComplete="off"
      aria-activedescendant={open && (matches.length || newOption) ? `${id}-option-${activeIndex}` : undefined}
      aria-label="ค้นหาอะไหล่" placeholder={placeholder ?? "พิมพ์ค้นหา รหัส ชื่อ ยี่ห้อ หรือรุ่น"} value={search}
      required={required && !value}
      onChange={e => { setSearch(e.target.value); onSearch?.(e.target.value); if (value) onChange(null); setOpen(true); setActive(0); }}
      onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey} />
    {open && <ul id={id} role="listbox">
      {newOption && <li id={`${id}-option--1`} role="option" aria-selected={activeIndex === -1} className="new" onMouseEnter={() => setActive(-1)} onMouseDown={e => { e.preventDefault(); choose(null); }}>{newOption}</li>}
      {matches.length ? matches.map((p, i) => <li key={p.code} id={`${id}-option-${i}`} role="option" aria-selected={i === activeIndex}
        onMouseDown={e => { e.preventDefault(); choose(p); }} onMouseEnter={() => setActive(i)}>
        <span><strong>{p.code}</strong> · {label(p)}</span>
        <small className={p.on_hand > 0 ? undefined : "out"}>คงเหลือ {p.on_hand}</small>
      </li>) : <li className="empty">ไม่พบอะไหล่ที่ค้นหา{addHref && search.trim() && <>{" · "}
        <a href={addHref(search.trim())} onMouseDown={e => e.preventDefault()}>+ เพิ่ม “{search.trim()}” เป็นอะไหล่ใหม่</a></>}</li>}
    </ul>}
  </div>;
}

export type Suggestions = { people: string[]; customers: string[]; vendors: string[]; names: string[]; brands: string[]; models: string[]; shelves: string[]; units: string[] };

// Lists of names already used, so text fields suggest them while typing (the browser filters as you type).
export function SuggestionLists({ data }: { data: Suggestions }) {
  return <>{(Object.keys(data) as (keyof Suggestions)[]).map(key =>
    <datalist key={key} id={`dl-${key}`}>{data[key].map(v => <option key={v} value={v} />)}</datalist>)}</>;
}
