import "server-only";
import { headers } from "next/headers";
import { publicOrigin } from "./tracking";

/** The site's public origin for links and QR codes customers open. Set PUBLIC_SITE_URL in production. */
export async function siteOrigin(): Promise<string> {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  return publicOrigin(process.env.PUBLIC_SITE_URL, host, list.get("x-forwarded-proto"));
}
