import "server-only";
import { headers } from "next/headers";
import { connection } from "next/server";
import { hashIp } from "./tracking-store";
import { ipBucket } from "./tracking";

/** HMAC of the visitor's IP. On Vercel the platform sets x-forwarded-for, so clients cannot choose it. */
export async function visitorKey(): Promise<string> {
  await connection(); // Request-time only: lookups read the clock for rate limiting.
  const list = await headers();
  const ip = list.get("x-forwarded-for")?.split(",")[0].trim() || list.get("x-real-ip")?.trim() || "unknown";
  return hashIp(ipBucket(ip));
}
