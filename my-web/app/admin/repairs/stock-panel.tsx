"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { saveStockImport } from "./actions";
import { readStockRows, type StockItem, type StockRow } from "./stock";

const stamp = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" });
const count = new Intl.NumberFormat("th-TH");

type Preview = { file: string; rows: StockRow[]; errors: string[] };

async function sheetRows(file: File) {
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const sheets = book.worksheets.map(sheet => {
    const rows: string[][] = [];
    for (let r = 1; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const cells: string[] = [];
      for (let c = 1; c <= sheet.columnCount; c++) cells.push(row.getCell(c).text ?? "");
      rows.push(cells);
    }
    return rows;
  });
  // Use the first sheet whose header row can be recognised.
  const parsed = sheets.map(readStockRows);
  return parsed.find(result => result.rows.length > 0) ?? parsed[0] ?? { rows: [], errors: ["ไฟล์นี้ไม่มีชีต"] };
}

async function downloadStock(stock: StockItem[]) {
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  const sheet = book.addWorksheet("สต็อกอะไหล่");
  sheet.columns = [
    { header: "รหัสอะไหล่", key: "code", width: 18 },
    { header: "ชื่ออะไหล่", key: "name", width: 40 },
    { header: "จำนวนคงเหลือ", key: "on_hand", width: 16 },
  ];
  sheet.getRow(1).font = { bold: true };
  stock.forEach(item => sheet.addRow({ code: item.code, name: item.name, on_hand: item.on_hand }));
  const url = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],
    { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "สต็อกอะไหล่.xlsx" });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StockPanel({ stock }: { stock: StockItem[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const current = useMemo(() => new Map(stock.map(item => [item.code, item])), [stock]);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setMessage("");
    if (!/\.xlsx$/i.test(file.name)) { setPreview(null); setMessage("รองรับเฉพาะไฟล์ .xlsx ถ้าเป็น .xls ให้เปิดใน Excel แล้วบันทึกเป็น .xlsx ก่อน"); return; }
    setBusy(true);
    try { setPreview({ file: file.name, ...await sheetRows(file) }); }
    catch { setPreview(null); setMessage("อ่านไฟล์ไม่ได้ กรุณาตรวจว่าเป็นไฟล์ Excel (.xlsx) ที่เปิดได้"); }
    finally { setBusy(false); }
  }

  const changes = preview?.rows.map(row => {
    const before = current.get(row.code);
    const kind = !before ? "new" : before.on_hand !== row.on_hand || before.name !== row.name ? "changed" : "same";
    return { row, before, kind };
  }) ?? [];
  const added = changes.filter(c => c.kind === "new").length, changed = changes.filter(c => c.kind === "changed").length;

  async function save() {
    if (!preview || busy) return;
    setBusy(true);
    try {
      const result = await saveStockImport(JSON.stringify(preview.rows));
      if ("error" in result) { setMessage(result.error ?? "บันทึกไม่ได้"); return; }
      setPreview(null);
      setMessage(`อัปเดตสต็อกแล้ว: เพิ่มใหม่ ${count.format(result.added)} รายการ · เปลี่ยนจำนวน ${count.format(result.changed)} รายการ · เหมือนเดิม ${count.format(result.unchanged)} รายการ`);
      router.refresh();
    } catch { setMessage("บันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง"); }
    finally { setBusy(false); }
  }

  const term = query.trim().toLowerCase();
  const visible = stock.filter(item => !term || item.code.toLowerCase().includes(term) || item.name.toLowerCase().includes(term));

  return <>
    <section className="surface form-card stock-import">
      <div className="surface-head"><div><h2>นำเข้าจาก Excel</h2>
        <p>ไฟล์ต้องมีหัวคอลัมน์ รหัสอะไหล่ ชื่ออะไหล่ และจำนวนคงเหลือ รหัสที่มีอยู่แล้วจะถูกแทนด้วยค่าในไฟล์ รหัสที่ไม่อยู่ในไฟล์จะคงเดิม</p></div>
        <button type="button" className="ghost-button" onClick={() => void downloadStock(stock)}>ดาวน์โหลดสต็อกปัจจุบัน (.xlsx)</button>
      </div>
      <label className="file-button">{busy && !preview ? "กำลังอ่านไฟล์…" : "เลือกไฟล์ Excel"}
        <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={choose} disabled={busy} /></label>
      {message && <p role="status" className={message.startsWith("อัปเดต") ? "info-note" : "repair-error"}>{message}</p>}
      {preview && <div className="stock-preview">
        <h3>ตรวจก่อนบันทึก · {preview.file}</h3>
        <p>พบ {count.format(preview.rows.length)} รายการ · เพิ่มใหม่ {count.format(added)} · เปลี่ยน {count.format(changed)} · เหมือนเดิม {count.format(preview.rows.length - added - changed)}</p>
        {preview.errors.length > 0 && <div className="repair-error" role="alert">
          <strong>แถวที่ใช้ไม่ได้ {preview.errors.length} แถว (จะไม่ถูกบันทึก)</strong>
          <ul>{preview.errors.slice(0, 20).map(error => <li key={error}>{error}</li>)}</ul>
          {preview.errors.length > 20 && <p>และอีก {preview.errors.length - 20} แถว</p>}
        </div>}
        {changes.some(c => c.kind !== "same") && <div className="queue-table"><table>
          <thead><tr><th>รหัส</th><th>ชื่ออะไหล่</th><th>จำนวนเดิม</th><th>จำนวนใหม่</th></tr></thead>
          <tbody>{changes.filter(c => c.kind !== "same").slice(0, 200).map(({ row, before, kind }) => <tr key={row.code}>
            <td>{row.code}</td><td>{row.name}</td><td>{before ? count.format(before.on_hand) : <span className="stock-new">ใหม่</span>}</td>
            <td><strong>{count.format(row.on_hand)}</strong>{kind === "changed" && before && before.on_hand !== row.on_hand &&
              <span className={row.on_hand > before.on_hand ? "stock-up" : "stock-down"}> ({row.on_hand > before.on_hand ? "+" : ""}{count.format(row.on_hand - before.on_hand)})</span>}</td>
          </tr>)}</tbody>
        </table></div>}
        <div className="page-actions">
          <button className="button" type="button" disabled={busy || preview.rows.length === 0 || preview.errors.some(e => e.startsWith("นำเข้าได้ครั้งละ"))} onClick={() => void save()}>
            {busy ? "กำลังบันทึก…" : `บันทึก ${count.format(preview.rows.length)} รายการ`}</button>
          <button className="ghost-button" type="button" disabled={busy} onClick={() => setPreview(null)}>ยกเลิก</button>
        </div>
      </div>}
    </section>

    <section className="queue-panel stock-list">
      <div className="queue-toolbar"><h2>สต็อกอะไหล่ <small>{count.format(stock.length)}</small></h2>
        <input type="search" aria-label="ค้นหาอะไหล่" placeholder="ค้นหารหัสหรือชื่ออะไหล่" value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      {visible.length ? <div className="queue-table"><table>
        <thead><tr><th>รหัส</th><th>ชื่ออะไหล่</th><th>คงเหลือ</th><th>อัปเดตล่าสุด</th></tr></thead>
        <tbody>{visible.map(item => <tr key={item.code}>
          <td>{item.code}</td><td>{item.name}</td>
          <td className={item.on_hand === 0 ? "stock-empty" : undefined}>{count.format(item.on_hand)}{item.on_hand === 0 && " · หมด"}</td>
          <td>{item.updated_at ? stamp.format(new Date(item.updated_at)) : "—"}</td>
        </tr>)}</tbody>
      </table></div> : <div className="queue-empty"><h3>{term ? "ไม่พบอะไหล่ที่ค้นหา" : "ยังไม่มีข้อมูลสต็อก"}</h3>
        {!term && <p>เลือกไฟล์ Excel ด้านบนเพื่อนำเข้าสต็อกครั้งแรก</p>}</div>}
    </section>
  </>;
}
