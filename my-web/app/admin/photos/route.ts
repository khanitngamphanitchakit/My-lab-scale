import { currentOperator } from "../session";
import { readPhoto } from "../repairs/store";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const actor = await currentOperator();
  if (!actor) return new Response(null, { status: 401, headers });
  const id = Number(new URL(request.url).searchParams.get("id"));
  const image = Number.isSafeInteger(id) && id > 0 ? await readPhoto(id,actor) : null;
  if (!image) return new Response(null, { status: 404, headers });
  return new Response(image, { headers: { ...headers, "Content-Type": "image/jpeg" } });
}
