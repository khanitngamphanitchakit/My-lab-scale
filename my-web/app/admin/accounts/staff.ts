import "server-only";
import { postgresUrl, database, makePasswordRecord, usesPostgres, verifyPasswordRecord } from "../../../lib/admin-db.mjs";
import { legacyStaffId, roleNames, type AccessOverrides, type Operator, type Role } from "../repairs/permissions";
import type { AppTransaction } from "../../../lib/postgres.mjs";

let ready: Promise<unknown> | undefined;
async function staffDB() {
  const db = database();
  if (postgresUrl()) return db;
  if (usesPostgres()) return db;
  ready ??= db.batch([
    `CREATE TABLE IF NOT EXISTS staff_accounts (
      username TEXT PRIMARY KEY COLLATE NOCASE, roles TEXT NOT NULL, salt TEXT, password_hash TEXT,
      active INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS staff_profiles (
      username TEXT PRIMARY KEY COLLATE NOCASE REFERENCES staff_accounts(username) ON UPDATE CASCADE,
      display_name TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS staff_access (
      username TEXT PRIMARY KEY COLLATE NOCASE REFERENCES staff_accounts(username) ON UPDATE CASCADE,
      overrides TEXT NOT NULL)`,
  ], "write").catch(error => { ready = undefined; throw error; });
  await ready;
  return db;
}

function parseRoles(raw: unknown): Role[] {
  return JSON.parse(String(raw)).filter((value: string) => Object.hasOwn(roleNames,value));
}
export async function listStaff() {
  const db = await staffDB();
  const {rows} = await db.execute(`SELECT a.username,a.roles,a.active,p.display_name,x.overrides FROM staff_accounts a
    LEFT JOIN staff_profiles p ON p.username=a.username LEFT JOIN staff_access x ON x.username=a.username ORDER BY a.username`);
  return rows.map(row => ({username: String(row.username), displayName: String(row.display_name ?? ""),
    roles: parseRoles(row.roles), access: JSON.parse(String(row.overrides ?? "{}")) as AccessOverrides, active: !!row.active})).filter(a => a.active || !legacyStaffId(a.username));
}
export async function staffLogin(username: string, password: string) {
  if (legacyStaffId(username)) return null;
  const db = await staffDB();
  const {rows} = await db.execute({sql:"SELECT salt,password_hash FROM staff_accounts WHERE username=? AND active=1",args:[username]});
  return verifyPasswordRecord(password, rows[0]);
}
export async function staffIdentity(username: string, credential: string) {
  if (legacyStaffId(username)) return null;
  const db = await staffDB();
  const {rows} = await db.execute({sql:`SELECT a.roles,p.display_name,x.overrides FROM staff_accounts a
    LEFT JOIN staff_profiles p ON p.username=a.username LEFT JOIN staff_access x ON x.username=a.username
    WHERE a.username=? AND a.active=1 AND a.salt=?`,args:[username,credential]});
  return rows.length ? {roles: parseRoles(rows[0].roles), access: JSON.parse(String(rows[0].overrides ?? "{}")) as AccessOverrides, displayName: String(rows[0].display_name ?? username)} : null;
}
export async function refreshOperator(tx: AppTransaction, actor: Operator): Promise<Operator | null> {
  if (actor.owner) return actor;
  const {rows} = await tx.execute({sql:`SELECT a.roles,x.overrides FROM staff_accounts a
    LEFT JOIN staff_access x ON x.username=a.username WHERE a.username=? AND a.active=1`,args:[actor.username]});
  return rows.length ? {...actor, roles:parseRoles(rows[0].roles), access:JSON.parse(String(rows[0].overrides ?? "{}"))} : null;
}
export async function writeStaff(username: string, name: string, roles: Role[], password: string, previous: string, access?: AccessOverrides) {
  const db = await staffDB();
  const record = password ? await makePasswordRecord(password) : null;
  const tx = await db.transaction("write");
  try {
    const args = [username, JSON.stringify(roles), record?.salt ?? null, record?.hash ?? null];
    if (!previous || previous !== username) {
      if (!record || (previous && !legacyStaffId(previous))) return false;
      const insert = await tx.execute({sql:`INSERT INTO staff_accounts(username,roles,salt,password_hash,active)
        VALUES (?,?,?,?,1) ON CONFLICT(username) DO NOTHING`,args});
      if (!insert.rowsAffected) return false;
      if (previous) {
        const retired = await tx.execute({sql:"UPDATE staff_accounts SET active=0,salt=NULL,password_hash=NULL WHERE username=? AND active=1",args:[previous]});
        if (!retired.rowsAffected) return false;
      }
    } else {
      const updated = await tx.execute({sql:`UPDATE staff_accounts SET roles=?,salt=COALESCE(?,salt),
        password_hash=COALESCE(?,password_hash),active=1 WHERE username=? AND (active=1 OR CAST(? AS TEXT) IS NOT NULL)`,
        args:[JSON.stringify(roles), record?.salt ?? null, record?.hash ?? null, username, record?.salt ?? null]});
      if (!updated.rowsAffected) return false;
    }
    await tx.execute({sql:`INSERT INTO staff_profiles(username,display_name) VALUES (?,?)
      ON CONFLICT(username) DO UPDATE SET display_name=excluded.display_name`,args:[username,name]});
    if (access !== undefined) await tx.execute({sql:`INSERT INTO staff_access(username,overrides) VALUES (?,?)
      ON CONFLICT(username) DO UPDATE SET overrides=excluded.overrides`,args:[username,JSON.stringify(access)]});
    await tx.commit();
    return true;
  } finally { await await tx.close(); }
}
export async function disableStaff(username: string) {
  const db = await staffDB();
  await db.execute({sql:"UPDATE staff_accounts SET active=0,salt=NULL,password_hash=NULL WHERE username=?",args:[username]});
}

export async function deleteStaff(username: string) {
  const db = await staffDB();
  const args = [username];
  const results = await db.batch([
    {sql:"DELETE FROM staff_access WHERE username=?", args},
    {sql:"DELETE FROM staff_profiles WHERE username=?", args},
    {sql:"DELETE FROM staff_accounts WHERE username=?", args},
  ], "write");
  return results[2].rowsAffected === 1;
}
