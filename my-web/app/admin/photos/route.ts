import { currentOperator } from "../session";
import { readPhoto } from "../repairs/store";
import { readPartPhoto } from "../repairs/parts-store";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const actor = await currentOperator();
  if (!actor) return new Response(null, { status: 401, headers });
  const params = new URL(request.url).searchParams;
  const part = params.get("part");
  const id = Number(params.get("id"));
  const image = part ? await readPartPhoto(actor, part.slice(0, 100)) : Number.isSafeInteger(id) && id > 0 ? await readPhoto(id,actor) : null;
  if (!image) return new Response(null, { status: 404, headers });
  // Part photos rarely change, so the stock list can reuse them for a while.
  const cache = part ? { "Cache-Control": "private, max-age=600" } : {};
  return new Response(image, { headers: { ...headers, ...cache, "Content-Type": "image/jpeg" } });
}
