import "server-only";
import { headers } from "next/headers";
import { hashIp } from "./tracking-store";

/** HMAC of the visitor's IP. On Vercel the platform sets x-forwarded-for, so clients cannot choose it. */
export async function visitorKey(): Promise<string> {
  const list = await headers();
  const ip = list.get("x-forwarded-for")?.split(",")[0].trim() || list.get("x-real-ip")?.trim() || "unknown";
  return hashIp(ip);
}
