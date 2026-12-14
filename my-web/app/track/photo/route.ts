import { trackedPhoto } from "../tracking-store";
import { visitorKey } from "../client-ip";

// A photo from an approved customer update; the job number and tracking code are checked on every request.
export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
  const params = new URL(request.url).searchParams;
  const id = Number(params.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404, headers });
  const image = await trackedPhoto(String(params.get("job") ?? "").slice(0, 40), String(params.get("code") ?? "").slice(0, 40), await visitorKey(), id);
  if (image === "locked") return new Response(null, { status: 429, headers });
  if (!image) return new Response(null, { status: 404, headers });
  return new Response(new Uint8Array(image), { headers: { ...headers, "Content-Type": "image/jpeg" } });
}
