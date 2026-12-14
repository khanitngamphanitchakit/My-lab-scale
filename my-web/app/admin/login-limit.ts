import "server-only";
import { repairDatabase } from "./repairs/store";

// Failed sign-ins per visitor (an HMAC of the IP, never the raw IP), so nobody can guess passwords endlessly.
const maxFailures = 10;
const lockMinutes = 15;
const keepMs = 24 * 60 * 60 * 1000;

// Every helper fails open and logs: a missing table (migration not applied yet) must not lock all staff out.

/** True once this visitor has failed `maxFailures` times within the last `lockMinutes`. */
export async function loginLocked(visitor: string, now = Date.now()): Promise<boolean> {
  try {
    const db = await repairDatabase();
    const { rows } = await db.execute({
      sql: "SELECT COUNT(*) AS failures FROM staff_login_attempts WHERE ip_hash=? AND created_at>?",
      args: [visitor, new Date(now - lockMinutes * 60 * 1000).toISOString()],
    });
    return Number(rows[0]?.failures ?? 0) >= maxFailures;
  } catch (error) {
    console.error("Login attempt limit unavailable:", error);
    return false;
  }
}

export async function recordLoginFailure(visitor: string, now = Date.now()) {
  try {
    const db = await repairDatabase();
    await db.batch([
      { sql: "INSERT INTO staff_login_attempts(ip_hash,created_at) VALUES (?,?)", args: [visitor, new Date(now).toISOString()] },
      { sql: "DELETE FROM staff_login_attempts WHERE created_at<?", args: [new Date(now - keepMs).toISOString()] },
    ], "write");
  } catch (error) {
    console.error("Could not record a failed login:", error);
  }
}

/** A successful sign-in starts this visitor's count again. */
export async function clearLoginFailures(visitor: string) {
  try {
    const db = await repairDatabase();
    await db.execute({ sql: "DELETE FROM staff_login_attempts WHERE ip_hash=?", args: [visitor] });
  } catch (error) {
    console.error("Could not clear failed logins:", error);
  }
}
