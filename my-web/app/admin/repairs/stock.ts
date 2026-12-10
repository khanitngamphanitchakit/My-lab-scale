// Shared by the browser (reading the Excel file) and the server (checking rows before saving).
export type StockRow = { code: string; name: string; on_hand: number };
export type StockItem = StockRow & { updated_at: string | null };

export const maxStockRows = 5000;

const headers = {
  code: /รหัส|code|sku|part\s*(no|number|#)/i,
  name: /ชื่อ|รายการ|รายละเอียด|name|description/i,
  on_hand: /คงเหลือ|จำนวน|สต็อก|สต๊อก|qty|quantity|stock|on\s*hand|balance/i,
};
type Column = keyof typeof headers;

export function cleanCode(value: string) {
  return value.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Finds the header row (code, name, quantity) among the first rows of a sheet. */
export function findColumns(rows: string[][]): { header: number; columns: Record<Column, number> } | null {
  for (let header = 0; header < Math.min(rows.length, 15); header++) {
    const cells = rows[header].map(cell => cell.trim());
    const columns = {} as Record<Column, number>;
    for (const key of ["code", "on_hand", "name"] as Column[]) {
      const index = cells.findIndex((cell, i) => cell && headers[key].test(cell) && !Object.values(columns).includes(i));
      if (index < 0) break;
      columns[key] = index;
    }
    if (Object.keys(columns).length === 3) return { header, columns };
  }
  return null;
}

export function parseQuantity(text: string) {
  const value = text.replace(/,/g, "").trim();
  return /^\d+(\.0+)?$/.test(value) && Number(value) <= 2147483647 ? Number(value) : null;
}

/** Turns sheet rows into stock rows, reporting each line that cannot be used. */
export function readStockRows(rows: string[][]) {
  const found = findColumns(rows);
  if (!found) return { rows: [], errors: ["ไม่พบหัวคอลัมน์ รหัส / ชื่ออะไหล่ / จำนวนคงเหลือ ใน 15 แถวแรก"] };
  const { header, columns } = found;
  const result: StockRow[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  rows.slice(header + 1).forEach((cells, i) => {
    const line = header + i + 2;
    const code = cleanCode(cells[columns.code] ?? "");
    const name = (cells[columns.name] ?? "").replace(/\s+/g, " ").trim();
    const quantity = cells[columns.on_hand] ?? "";
    if (!code && !name && !quantity.trim()) return;
    if (!code) return void errors.push(`แถว ${line}: ไม่มีรหัสอะไหล่`);
    if (code.length > 100 || name.length > 300) return void errors.push(`แถว ${line}: รหัสหรือชื่อยาวเกินไป`);
    const on_hand = parseQuantity(quantity);
    if (on_hand === null) return void errors.push(`แถว ${line}: จำนวนคงเหลือ "${quantity}" ต้องเป็นจำนวนเต็มตั้งแต่ 0`);
    const key = code.toLowerCase();
    if (seen.has(key)) return void errors.push(`แถว ${line}: รหัส ${code} ซ้ำกับแถว ${seen.get(key)}`);
    seen.set(key, line);
    result.push({ code, name: name || code, on_hand });
  });
  if (result.length > maxStockRows) errors.push(`นำเข้าได้ครั้งละไม่เกิน ${maxStockRows} รายการ`);
  return { rows: result, errors };
}

export function validStockRows(value: unknown): StockRow[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxStockRows) return null;
  const codes = new Set<string>();
  const rows: StockRow[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { code, name, on_hand } = item as Record<string, unknown>;
    if (typeof code !== "string" || typeof name !== "string" || typeof on_hand !== "number") return null;
    const clean = cleanCode(code), title = name.replace(/\s+/g, " ").trim();
    if (!clean || clean.length > 100 || !title || title.length > 300 || !Number.isInteger(on_hand) || on_hand < 0 || on_hand > 2147483647) return null;
    if (codes.has(clean.toLowerCase())) return null;
    codes.add(clean.toLowerCase());
    rows.push({ code: clean, name: title, on_hand });
  }
  return rows;
}
