import "server-only";
import { refreshOperator } from "../accounts/staff";
import { hasAccess, type Operator } from "./permissions";
import { repairDatabase } from "./store";
import type { StockItem, StockRow } from "./stock";

export async function readStock(): Promise<StockItem[]> {
  const db = await repairDatabase();
  const { rows } = await db.execute("SELECT code,name,on_hand,updated_at FROM part_stock ORDER BY code");
  return rows.map(row => ({ code: String(row.code), name: String(row.name), on_hand: Number(row.on_hand),
    updated_at: row.updated_at == null ? null : String(row.updated_at) }));
}

/** Adds new codes and replaces name and quantity of listed codes. Codes not in the file stay as they are. */
export async function importStock(actor: Operator, rows: StockRow[]) {
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx, actor);
    if (!active || !hasAccess(active, "stock")) return { error: "บัญชีนี้ไม่มีสิทธิ์นำเข้าสต็อกอะไหล่" };
    const now = new Date().toISOString();
    const existing = new Map((await tx.execute("SELECT code,name,on_hand FROM part_stock")).rows
      .map(row => [String(row.code), { name: String(row.name), on_hand: Number(row.on_hand) }]));
    let added = 0, changed = 0;
    for (const row of rows) {
      const before = existing.get(row.code);
      if (before && before.name === row.name && before.on_hand === row.on_hand) continue;
      if (before) changed++; else added++;
      await tx.execute({ sql: `INSERT INTO part_stock(code,name,on_hand,updated_at) VALUES (?,?,?,?)
        ON CONFLICT(code) DO UPDATE SET name=excluded.name, on_hand=excluded.on_hand, updated_at=excluded.updated_at`,
        args: [row.code, row.name, row.on_hand, now] });
    }
    await tx.commit();
    return { added, changed, unchanged: rows.length - added - changed };
  } finally { await tx.close(); }
}
