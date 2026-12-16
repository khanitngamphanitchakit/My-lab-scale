import { currentOperator } from "../session";
import { signaturePng } from "./image";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!await currentOperator()) return new Response(null, { status: 401, headers });
  return new Response(Buffer.from(signaturePng, "base64"), { headers: { ...headers, "Content-Type": "image/png" } });
}
