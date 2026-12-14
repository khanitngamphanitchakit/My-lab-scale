import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Tests must never reach the live Supabase database: refuse to run if a Postgres URL is set,
// and point the app at a new, empty SQLite file for this test file.
for (const name of ["DATABASE_URL", "SUPABASE_DB_URL", "POSTGRES_URL"]) {
  if (process.env[name]) throw new Error(`${name} is set: tests only run against a throwaway SQLite database.`);
}
delete process.env.TURSO_AUTH_TOKEN;
process.env.TURSO_DATABASE_URL = pathToFileURL(join(mkdtempSync(join(tmpdir(), "mls-test-")), "test.db")).href;
process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-123";
