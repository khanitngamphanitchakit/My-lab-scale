import { createClient } from "@libsql/client";
import pg from "pg";
const lite = createClient({ url: "file:data/admin.db" });
const pgc = new pg.Client({ connectionString: process.env.DATABASE_URL });
await pgc.connect();
const order = ["admins","staff_accounts","staff_profiles","staff_access","repair_jobs","repair_intake_changes","repair_updates",
  "repair_estimates","repair_quotations","repair_actors","repair_overrides","repair_photos","repair_references",
  "repair_customer_updates","repair_customer_pictures"];
try {
  await pgc.query("BEGIN");
  await pgc.query("SET LOCAL search_path = mls_private, pg_catalog");
  for (const table of order) {
    const n = (await pgc.query(`select count(*)::int n from ${table}`)).rows[0].n;
    if (n) throw new Error(`${table} already has ${n} rows`);
  }
  for (const table of order) {
    const { rows, columns } = await lite.execute(`select * from "${table}"`);
    for (const row of rows) {
      const values = columns.map(c => row[c] instanceof ArrayBuffer ? Buffer.from(row[c]) : row[c]);
      await pgc.query(`INSERT INTO ${table}(${columns.join(",")}) VALUES (${columns.map((_, i) => "$" + (i + 1)).join(",")})`, values);
    }
    const back = (await pgc.query(`select count(*)::int n from ${table}`)).rows[0].n;
    if (back !== rows.length) throw new Error(`${table}: copied ${back} of ${rows.length}`);
    console.log(table.padEnd(26), back);
  }
  for (const table of ["repair_jobs","repair_updates","repair_photos","repair_customer_updates"]) {
    await pgc.query(`SELECT setval(pg_get_serial_sequence('mls_private.${table}','id'), COALESCE((SELECT MAX(id) FROM ${table}),0)+1, false)`);
  }
  await pgc.query("COMMIT");
  console.log("COMMITTED");
} catch (e) { await pgc.query("ROLLBACK"); console.log("ROLLED BACK:", e.message); process.exitCode = 1; }
await pgc.end();
