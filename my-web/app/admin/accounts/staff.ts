import "server-only";
import { database, makePasswordRecord, verifyPasswordRecord } from "../../../lib/admin-db.mjs";
import { roleNames, type Role } from "../repairs/permissions";

let ready: Promise<unknown> | undefined;
async function staffDB() {
  const db = database();
  ready ??= db.batch([
    `CREATE TABLE IF NOT EXISTS staff_accounts (
      username TEXT PRIMARY KEY COLLATE NOCASE, roles TEXT NOT NULL, salt TEXT, password_hash TEXT,
      active INTEGER NOT NULL DEFAULT 0)`,
    ...Object.keys(roleNames).map(role => ({
      sql: "INSERT INTO staff_accounts(username,roles) VALUES (?,?) ON CONFLICT(username) DO NOTHING",
      args: [role, JSON.stringify([role])],
    })),
  ], "write").catch(error => { ready = undefined; throw error; });
  await ready;
  return db;
}

function parseRoles(raw: unknown): Role[] {
  return JSON.parse(String(raw)).filter((value: string) => Object.hasOwn(roleNames,value));
}
export async function listStaff() {
  const db = await staffDB();
  const rows = (await db.execute("SELECT username,roles,active FROM staff_accounts ORDER BY username")).rows;
  return rows.map(row => ({username: String(row.username), roles: parseRoles(row.roles), active: !!row.active}));
}
export async function staffLogin(username: string, password: string) {
  const db = await staffDB();
  const {rows} = await db.execute({sql:"SELECT salt,password_hash FROM staff_accounts WHERE username=? AND active=1",args:[username]});
  return verifyPasswordRecord(password, rows[0]);
}
export async function staffRoles(username: string, credential: string) {
  const db = await staffDB();
  const {rows} = await db.execute({sql:"SELECT roles FROM staff_accounts WHERE username=? AND active=1 AND salt=?",args:[username,credential]});
  return rows.length ? parseRoles(rows[0].roles) : null;
}
export async function writeStaff(username: string, roles: Role[], password: string, create: boolean) {
  const db = await staffDB();
  const values = JSON.stringify(roles);
  if (password) {
    const {salt, hash} = await makePasswordRecord(password);
    const result = create ? await db.execute({sql:`INSERT INTO staff_accounts(username,roles,salt,password_hash,active)
      VALUES (?,?,?,?,1) ON CONFLICT(username) DO NOTHING`, args:[username,values,salt,hash]})
      : await db.execute({sql:"UPDATE staff_accounts SET roles=?,salt=?,password_hash=?,active=1 WHERE username=?",args:[values,salt,hash,username]});
    return !!result.rowsAffected;
  }
  if (create) return false;
  return !!(await db.execute({sql:"UPDATE staff_accounts SET roles=? WHERE username=? AND active=1",args:[values,username]})).rowsAffected;
}
export async function disableStaff(username: string) {
  const db = await staffDB();
  await db.execute({sql:"UPDATE staff_accounts SET active=0,salt=NULL,password_hash=NULL WHERE username=?",args:[username]});
}
