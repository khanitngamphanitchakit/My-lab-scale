// Loads the spare-part Excel ledgers into part_stock and part_movements.
//   npm run parts:import -- "<อะไหล่ ใหม่.xlsx>" "<Stock อะไหล่ เก่า.xlsx>"          (preview only)
//   npm run parts:import -- "<อะไหล่ ใหม่.xlsx>" "<Stock อะไหล่ เก่า.xlsx>" --apply  (write to the database)
// The database is the one the app uses: DATABASE_URL / SUPABASE_DB_URL / POSTGRES_URL, otherwise data/admin.db.
// It runs only on an empty part list, so it cannot double the stock.
import { basename } from "node:path";
import { database, postgresUrl } from "../lib/admin-db.mjs";
import { mergeParts, readNewWorkbook, readOldWorkbook } from "./parts-excel.mjs";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const [newFile, oldFile] = args.filter(arg => !arg.startsWith("--"));
if (!newFile || !oldFile) {
  console.error('ใช้: npm run parts:import -- "<อะไหล่ ใหม่.xlsx>" "<Stock อะไหล่ เก่า.xlsx>" [--apply]');
  process.exit(1);
}

const parts = mergeParts(await readNewWorkbook(newFile), await readOldWorkbook(oldFile));
const onHand = part => part.rows.reduce((sum, row) => sum + row.quantity, 0);
const recordedAt = new Date().toISOString();

function movements(part, code) {
  const list = [];
  for (const row of part.rows) {
    list.push({code, kind:"receive", quantity: row.quantity > 0 ? row.quantity : 1, serial: row.serial, on: row.received.on,
      by: row.received.by, party: row.received.vendor, po: row.received.po, sales: "", note: row.note});
    if (row.issued) {
      const known = row.issued.on || row.issued.by || row.issued.customer || row.issued.sales;
      list.push({code, kind:"issue", quantity: -1, serial: row.serial, on: row.issued.on, by: row.issued.by,
        party: row.issued.customer, po: "", sales: row.issued.sales, note: known ? "" : "Excel ระบุว่าเบิกออกแล้ว แต่ไม่มีรายละเอียดการเบิก"});
    }
  }
  return list;
}

const planned = parts.map((part, index) => ({part, code: `SP-${String(index + 1).padStart(4, "0")}`}));
const allMoves = planned.flatMap(({part, code}) => movements(part, code));
console.log(`ฐานข้อมูล: ${postgresUrl() ? "Postgres (" + new URL(postgresUrl()).hostname + ")" : "SQLite data/admin.db"}`);
console.log(`อะไหล่ ${parts.length} รายการ · คงเหลือรวม ${parts.reduce((s, p) => s + onHand(p), 0)} ชิ้น · ประวัติรับ/เบิก ${allMoves.length} รายการ`);
console.log(`  จากไฟล์ใหม่ ${parts.filter(p => p.source === "new").length} (จับคู่กับไฟล์เก่า ${parts.filter(p => p.matched).length}) · มีเฉพาะไฟล์เก่า ${parts.filter(p => p.source === "old").length}`);
for (const p of parts.filter(p => p.headerDiffers)) {
  console.log(`  ตรวจหัวข้อ: ชีต "${p.sheet}" ใช้ ${JSON.stringify({name:p.name, brand:p.brand, model:p.model})} ไฟล์เก่าเขียน ${JSON.stringify(p.headerDiffers)}`);
}
if (!apply) {
  console.log("\nยังไม่ได้บันทึก เพิ่ม --apply เพื่อนำเข้าจริง");
  process.exit(0);
}

const db = database();
const tx = await db.transaction("write");
try {
  const existing = await tx.execute("SELECT COUNT(*) AS n FROM part_stock");
  if (Number(existing.rows[0].n) > 0) throw new Error(`part_stock มีข้อมูลอยู่แล้ว ${existing.rows[0].n} รายการ จึงไม่นำเข้าซ้ำ`);
  for (const {part, code} of planned) {
    await tx.execute({sql:`INSERT INTO part_stock(code,name,brand,model,shelf,unit,min_stock,unit_cost_satang,on_hand,updated_at,source)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, args:[code, part.name || part.sheet, part.brand, part.model, part.shelf, "ชิ้น", part.minStock,
      part.unitCost == null ? null : Math.round(part.unitCost * 100), onHand(part), recordedAt,
      `${basename(part.source === "new" ? newFile : oldFile)} · ${part.sheet}`]});
  }
  for (const m of allMoves) {
    await tx.execute({sql:`INSERT INTO part_movements(part_code,kind,quantity,serial,moved_on,handled_by,party,po_number,sales,note,recorded_by,recorded_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, args:[m.code, m.kind, m.quantity, m.serial, m.on, m.by, m.party, m.po, m.sales, m.note, "นำเข้าจาก Excel", recordedAt]});
  }
  await tx.commit();
  console.log("นำเข้าเรียบร้อย");
} catch (error) {
  if (/no such table|does not exist/i.test(String(error))) {
    console.error("ยังไม่มีตารางสต็อก: Supabase ให้รัน migration ก่อน / SQLite ให้เปิดหน้า /admin หนึ่งครั้งก่อน");
  }
  throw error;
} finally { await tx.close(); }
