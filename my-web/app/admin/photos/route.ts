import { currentOperator } from "../session";
import { readPhoto } from "../repairs/store";
import { readPartPhoto } from "../repairs/parts-store";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const actor = await currentOperator();
  if (!actor) return new Response(null, { status: 401, headers });
  const params = new URL(request.url).searchParams;
  const part = params.get("part");
  if (part) {
    // Part photos can be replaced: the browser keeps a copy and asks whether it is still current.
    const photo = await readPartPhoto(actor, part.slice(0, 100));
    if (!photo) return new Response(null, { status: 404, headers });
    const tag = `"${photo.stamp}"`;
    const partHeaders = { ...headers, "Cache-Control": "private, no-cache", ETag: tag };
    if (request.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers: partHeaders });
    return new Response(photo.image, { headers: { ...partHeaders, "Content-Type": "image/jpeg" } });
  }
  const id = Number(params.get("id"));
  const image = Number.isSafeInteger(id) && id > 0 ? await readPhoto(id,actor) : null;
  if (!image) return new Response(null, { status: 404, headers });
  return new Response(image, { headers: { ...headers, "Content-Type": "image/jpeg" } });
}
