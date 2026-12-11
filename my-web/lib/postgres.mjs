import pg from "pg";
import { supabaseRootCA } from "./supabase-ca.mjs";

// Application queries use positional ? parameters shared with SQLite.
async function execute(connection, statement) {
  const {sql, args = []} = typeof statement === "string" ? {sql:statement} : statement;
  let count = 0;
  const text = sql.replace(/\?/g, () => "$" + ++count);
  if (count !== args.length) throw new Error("Incorrect database parameter count");
  const result = await connection.query(text, args);
  return {rows: result.rows, rowsAffected: result.rowCount ?? 0};
}

// Supabase hosts: require TLS and verify the certificate chain and host name against Supabase's root CA.
// sslmode in the URL is dropped there, because pg would let it replace this ssl setting.
// Other hosts (a local test database) keep whatever the URL asks for.
function connectionOptions(connectionString) {
  const url = new URL(connectionString);
  if (!/\.supabase\.(co|com)$/i.test(url.hostname)) return {connectionString};
  url.searchParams.delete("sslmode");
  return {connectionString: url.toString(), ssl: {ca: supabaseRootCA, rejectUnauthorized: true}};
}

export function createPostgresDatabase(connectionString) {
  const pool = new pg.Pool({
    // Opening a TLS connection to the pooler costs 1-3 s, so keep idle connections for 5 minutes.
    // keepAlive stops routers from silently dropping those idle sockets.
    ...connectionOptions(connectionString), max: 5, idleTimeoutMillis: 5 * 60 * 1000, connectionTimeoutMillis: 10000,
    allowExitOnIdle: true, keepAlive: true,
    types: {getTypeParser(oid, format) {
      if (oid === 1184) return value => new Date(value).toISOString();
      if (oid === 20) return value => {
        const n = Number(value);
        if (!Number.isSafeInteger(n)) throw new RangeError("Database integer exceeds safe range");
        return n;
      };
      return pg.types.getTypeParser(oid, format);
    }},
  });
  // An idle connection closed by the server must not crash the process; the pool drops it and opens a new one.
  pool.on("error", () => {});

  async function transaction(mode) {
    const connection = await pool.connect();
    try {
      // One round trip: without parameters, pg sends these as a single simple query.
      // Multi-step writes check the latest job/version before appending history.
      // Serialize writers across serverless instances, as in SQLite write transactions.
      await connection.query(mode === "read"
        ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL search_path = mls_private, pg_catalog"
        : "BEGIN; SET LOCAL search_path = mls_private, pg_catalog; SELECT pg_advisory_xact_lock(1735819981,1)");
    } catch (error) {
      connection.release(true);
      throw error;
    }
    let committed = false;
    return {
      execute: statement => execute(connection, statement),
      async commit() {
        await connection.query("COMMIT");
        committed = true;
      },
      async close() {
        try {
          if (!committed) await connection.query("ROLLBACK");
        } catch (error) {
          connection.release(true);
          throw error;
        }
        connection.release();
      },
    };
  }
  async function batch(statements, mode) {
    const tx = await transaction(mode);
    try {
      const results = [];
      for (const statement of statements) results.push(await tx.execute(statement));
      await tx.commit();
      return results;
    } finally { await tx.close(); }
  }
  return {
    transaction, batch,
    async execute(statement) {
      const sql = typeof statement === "string" ? statement : statement.sql;
      return (await batch([statement], /^\s*SELECT\b/i.test(sql) ? "read" : "write"))[0];
    },
  };
}
