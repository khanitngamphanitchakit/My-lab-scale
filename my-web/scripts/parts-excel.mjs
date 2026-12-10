// Reads the two spare-part ledgers kept in Excel before the web stock system.
// "new" workbook: one sheet per part. "old" workbook: sheet "อะไหล่" holds one block per part.
import ExcelJS from "exceljs";

const blank = value => value == null || value === "" || value === "-" || value === "–";

function text(cell) {
  let v = cell?.value;
  if (v && typeof v === "object" && !(v instanceof Date)) {
    if ("result" in v || "formula" in v || "sharedFormula" in v) v = v.result;
    else if (v.richText) v = v.richText.map(part => part.text).join("");
    else if ("text" in v) v = v.text;
    else if ("error" in v) v = null;
  }
  if (v instanceof Date) return date(v);
  return v == null ? "" : String(v).replace(/\s+/g, " ").trim();
}

function number(cell) {
  let v = cell?.value;
  if (v && typeof v === "object" && !(v instanceof Date)) v = v.result;
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

// Staff typed some dates in the Buddhist calendar (2566-…); store all dates as Gregorian YYYY-MM-DD.
function date(value) {
  const d = value instanceof Date ? value : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  let year = d.getUTCFullYear();
  if (year > 2400) year -= 543;
  if (year < 2000 || year > 2100) return "";
  return `${year}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
const dateCell = cell => cell?.value instanceof Date ? date(cell.value) : "";

const afterColon = value => value.replace(/^[^:]*:\s*/, "").replace(/^'/, "").trim();
const clean = value => blank(value) ? "" : value;
const inStockWords = /^(สต็อก|stock|สต๊อก)$/i;

function row(fields) {
  const quantity = Math.max(0, Math.round(fields.quantity ?? 0));
  const customer = clean(fields.customer);
  return {
    quantity, serial: clean(fields.serial),
    received: {on: fields.receivedOn, by: clean(fields.receivedBy), vendor: clean(fields.vendor), po: clean(fields.po)},
    // Quantity 0 means the unit left stock; rows still marked "สต็อก" never had an issue recorded.
    issued: quantity > 0 ? null : {
      on: fields.issuedOn, by: clean(fields.issuedBy), sales: clean(fields.sales),
      customer: inStockWords.test(customer) ? "" : customer,
    },
    note: clean(fields.note),
  };
}
const hasData = r => r.quantity > 0 || r.serial || r.received.on || r.received.vendor || r.received.by;

export async function readNewWorkbook(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const parts = [];
  wb.eachSheet(ws => {
    const head = ws.getRow(1);
    if (!text(head.getCell(1)).startsWith("ชื่อสินค้า")) return;
    const part = {
      source: "new", sheet: ws.name.trim(), name: afterColon(text(head.getCell(1))),
      brand: afterColon(text(head.getCell(2))), model: afterColon(text(head.getCell(4))),
      shelf: afterColon(text(head.getCell(7))), minStock: 0, unitCost: null, rows: [], balance: null,
    };
    for (let i = 4; i <= ws.rowCount; i++) {
      const r = ws.getRow(i);
      const quantityCell = r.getCell(2);
      const formula = quantityCell.value && typeof quantityCell.value === "object" && "formula" in quantityCell.value;
      if (formula) { part.balance = number(quantityCell); break; }
      const item = row({
        quantity: number(quantityCell), serial: text(r.getCell(3)),
        receivedOn: dateCell(r.getCell(4)), receivedBy: text(r.getCell(5)), vendor: text(r.getCell(6)), po: text(r.getCell(7)),
        issuedOn: dateCell(r.getCell(8)), issuedBy: text(r.getCell(9)), sales: text(r.getCell(10)), customer: text(r.getCell(11)),
        note: text(r.getCell(12)),
      });
      if (hasData(item)) part.rows.push(item);
    }
    parts.push(part);
  });
  return parts;
}

export async function readOldWorkbook(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet("อะไหล่");
  const parts = [];
  let part = null;
  for (let i = 1; i <= ws.rowCount; i++) {
    const r = ws.getRow(i);
    const first = text(r.getCell(1));
    if (first.startsWith("ชื่อสินค้า")) {
      part = {
        source: "old", sheet: `อะไหล่!${i}`, name: text(r.getCell(2)), brand: text(r.getCell(7)),
        model: text(r.getCell(12)), shelf: text(r.getCell(17)), minStock: 0, unitCost: null, rows: [], balance: null,
      };
      parts.push(part);
      i += 2;
      continue;
    }
    if (!part) continue;
    if (first.startsWith("ยอดคงเหลือ")) {
      part.balance = number(r.getCell(2));
      part.minStock = Math.max(0, Math.round(number(r.getCell(5)) ?? 0));
      const cost = number(r.getCell(13));
      part.unitCost = cost && cost > 0 ? cost : null;
      part = null;
      continue;
    }
    // Some blocks end with a =SUM(...) row above the footer; it repeats the rows above it.
    const quantityCell = r.getCell(2);
    if (quantityCell.value && typeof quantityCell.value === "object" && "formula" in quantityCell.value) continue;
    const item = row({
      quantity: number(quantityCell), serial: text(r.getCell(3)),
      receivedOn: dateCell(r.getCell(5)), receivedBy: text(r.getCell(7)), vendor: text(r.getCell(12)), po: text(r.getCell(14)),
      issuedOn: dateCell(r.getCell(18)), issuedBy: text(r.getCell(20)), sales: text(r.getCell(22)), customer: text(r.getCell(24)),
      note: text(r.getCell(28)),
    });
    if (hasData(item)) part.rows.push(item);
  }
  return parts;
}

export const matchKey = part => [part.name, part.brand, part.model]
  .map(v => v.toLowerCase().replace(/[^a-z0-9ก-๙]/g, "")).join("|");

const signatures = part => new Set(part.rows.map(r => `${r.serial}|${r.received.on}`).filter(s => s !== "|"));

// The new workbook was made by copying each old block to its own sheet, so the same rows (serial and
// receive date) identify the same part even where a copied header was not corrected. Names are the fallback.
function findNewer(old, newer, taken) {
  const mine = signatures(old);
  let best = null, bestScore = 0;
  for (const part of newer) {
    if (taken.has(part)) continue;
    const theirs = signatures(part);
    let shared = 0;
    for (const s of mine) if (theirs.has(s)) shared++;
    const enough = shared > 0 && shared * 2 >= Math.min(mine.size, theirs.size);
    const score = enough ? shared + (matchKey(part) === matchKey(old) ? 0.5 : 0) : 0;
    if (score > bestScore) { best = part; bestScore = score; }
  }
  return best ?? newer.find(part => !taken.has(part) && matchKey(part) === matchKey(old) && !signatures(old).size) ?? null;
}

// The newer workbook wins for parts kept in both; the old one adds its minimum stock and unit cost,
// and old blocks with no sheet in the new workbook are kept as parts of their own.
export function mergeParts(newer, older) {
  const extra = new Map();
  const taken = new Set();
  const oldOnly = [];
  for (const old of older) {
    const part = findNewer(old, newer, taken);
    if (part) { taken.add(part); extra.set(part, old); } else oldOnly.push(old);
  }
  const merged = newer.map(part => {
    const old = extra.get(part);
    if (!old) return part;
    // Sheets copied from the first block kept its model "IDS608-1T // IDS608-1000K" by mistake.
    if (matchKey({name:"",brand:"",model:part.model}) === "||ids6081tids6081000k" && !/load/i.test(part.name)) {
      part = {...part, model: old.model, brand: old.brand || part.brand};
    }
    const differs = ["name","brand","model"].filter(field => matchKey({name:"",brand:"",model:"",[field]:part[field]}) !== matchKey({name:"",brand:"",model:"",[field]:old[field]}));
    return {...part, minStock: old.minStock, unitCost: old.unitCost, shelf: part.shelf || old.shelf, matched: old.sheet,
      headerDiffers: differs.length ? Object.fromEntries(differs.map(field => [field, old[field]])) : undefined};
  });
  return [...merged, ...oldOnly];
}
