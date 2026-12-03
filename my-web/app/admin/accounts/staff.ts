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
    `CREATE TABLE IF NOT EXISTS staff_profiles (
      username TEXT PRIMARY KEY COLLATE NOCASE REFERENCES staff_accounts(username) ON UPDATE CASCADE,
      display_name TEXT NOT NULL)`,
  ], "write").catch(error => { ready = undefined; throw error; });
  await ready;
  return db;
}

function parseRoles(raw: unknown): Role[] {
  return JSON.parse(String(raw)).filter((value: string) => Object.hasOwn(roleNames,value));
}
export async function listStaff() {
  const db = await staffDB();
  const {rows} = await db.execute(`SELECT a.username,a.roles,a.active,p.display_name FROM staff_accounts a
    LEFT JOIN staff_profiles p ON p.username=a.username ORDER BY a.username`);
  return rows.map(row => ({username: String(row.username), displayName: String(row.display_name ?? ""),
    roles: parseRoles(row.roles), active: !!row.active})).filter(a => a.active || !Object.hasOwn(roleNames,a.username));
}
export async function staffLogin(username: string, password: string) {
  if (Object.hasOwn(roleNames, username)) return null;
  const db = await staffDB();
  const {rows} = await db.execute({sql:"SELECT salt,password_hash FROM staff_accounts WHERE username=? AND active=1",args:[username]});
  return verifyPasswordRecord(password, rows[0]);
}
export async function staffIdentity(username: string, credential: string) {
  if (Object.hasOwn(roleNames, username)) return null;
  const db = await staffDB();
  const {rows} = await db.execute({sql:`SELECT a.roles,p.display_name FROM staff_accounts a
    LEFT JOIN staff_profiles p ON p.username=a.username WHERE a.username=? AND a.active=1 AND a.salt=?`,args:[username,credential]});
  return rows.length ? {roles: parseRoles(rows[0].roles), displayName: String(rows[0].display_name ?? username)} : null;
}
export async function writeStaff(username: string, name: string, roles: Role[], password: string, previous: string) {
  const db = await staffDB();
  const record = password ? await makePasswordRecord(password) : null;
  const tx = await db.transaction("write");
  try {
    const args = [username, JSON.stringify(roles), record?.salt ?? null, record?.hash ?? null];
    if (!previous || previous !== username) {
      if (!record || (previous && !Object.hasOwn(roleNames,previous))) return false;
      const insert = await tx.execute({sql:`INSERT INTO staff_accounts(username,roles,salt,password_hash,active)
        VALUES (?,?,?,?,1) ON CONFLICT(username) DO NOTHING`,args});
      if (!insert.rowsAffected) return false;
      if (previous) {
        const retired = await tx.execute({sql:"UPDATE staff_accounts SET active=0,salt=NULL,password_hash=NULL WHERE username=? AND active=1",args:[previous]});
        if (!retired.rowsAffected) return false;
      }
    } else {
      const updated = await tx.execute({sql:`UPDATE staff_accounts SET roles=?,salt=COALESCE(?,salt),
        password_hash=COALESCE(?,password_hash),active=1 WHERE username=? AND (active=1 OR ? IS NOT NULL)`,
        args:[JSON.stringify(roles), record?.salt ?? null, record?.hash ?? null, username, record?.salt ?? null]});
      if (!updated.rowsAffected) return false;
    }
    await tx.execute({sql:`INSERT INTO staff_profiles(username,display_name) VALUES (?,?)
      ON CONFLICT(username) DO UPDATE SET display_name=excluded.display_name`,args:[username,name]});
    await tx.commit();
    return true;
  } finally { tx.close(); }
}
export async function disableStaff(username: string) {
  const db = await staffDB();
  await db.execute({sql:"UPDATE staff_accounts SET active=0,salt=NULL,password_hash=NULL WHERE username=?",args:[username]});
}
