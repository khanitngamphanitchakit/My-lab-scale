import { createClient } from "@libsql/client";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createPostgresDatabase } from "./postgres.mjs";

/** @type {import("./postgres.mjs").AppDatabase | undefined} */
let client;

export function postgresUrl() {
  return process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || process.env.POSTGRES_URL;
}

// Postgres tables come from supabase/migrations; SQLite creates its own on first use.
export function usesPostgres() {
  return !!postgresUrl();
}

export function database() {
  if (client) return client;
  const postgres = postgresUrl();
  if (postgres) {
    client = createPostgresDatabase(postgres);
    return client;
  }
  const url = process.env.TURSO_DATABASE_URL;
  if (process.env.VERCEL && !url) {
    throw new Error("Set DATABASE_URL to the Supabase transaction pooler URI on Vercel.");
  }
  if (!url) mkdirSync("data", { recursive: true });
  client = createClient({
    url: url || "file:data/admin.db",
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
  return client;
}

function passwordHash(password, salt) {
  return new Promise((resolve, reject) => {
    scrypt(password, Buffer.from(salt, "hex"), 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

// A fresh salt also invalidates sessions issued before the last password change.
export async function currentCredential() {
  const { rows } = await database().execute("SELECT salt FROM admins WHERE id = 1");
  const salt = rows[0]?.salt;
  return typeof salt === "string" ? salt : undefined;
}

export async function verifyPassword(password) {
  const { rows } = await database().execute("SELECT salt, password_hash FROM admins WHERE id = 1");
  return verifyPasswordRecord(password, rows[0]);
}

export async function verifyPasswordRecord(password, admin) {
  if (typeof admin?.salt !== "string" || typeof admin.password_hash !== "string") return null;
  const candidate = await passwordHash(password, admin.salt);
  const expected = Buffer.from(admin.password_hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected) ? String(admin.salt) : null;
}

export async function makePasswordRecord(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = await passwordHash(password, salt);
  return {salt, hash: hash.toString("hex")};
}

export async function setAdminPassword(password) {
  const {salt,hash} = await makePasswordRecord(password);
  if (!postgresUrl()) await database().execute(`CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      salt TEXT NOT NULL,
      password_hash TEXT NOT NULL
    )`);
  await database().execute({
      sql: `INSERT INTO admins (id, salt, password_hash) VALUES (1, ?, ?)
            ON CONFLICT (id) DO UPDATE SET salt = excluded.salt, password_hash = excluded.password_hash`,
      args: [salt, hash],
  });
}
