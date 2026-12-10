// Parts the technician says must be replaced, recorded with the analysis ("วิเคราะห์อาการแล้ว").
// Sales turns them into quotation lines.
export const analysisStatus = "วิเคราะห์อาการแล้ว";
export const maxFindings = 50;

export type Finding = { part_code: string | null; description: string; quantity: number };
export type SavedFinding = Finding & { update_id: number; position: number };
export type StockChoice = { code: string; name: string; brand: string; model: string; on_hand: number };

export const stockLabel = (part: Pick<StockChoice, "name" | "brand" | "model">) => [part.name, part.brand, part.model].filter(Boolean).join(" ");

/** Checks the list sent by the analysis form. Returns null when it cannot be used. */
export function parseFindings(raw: string): Finding[] | null {
  if (!raw) return [];
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(value) || value.length > maxFindings) return null;
  const result: Finding[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { part_code, description, quantity } = item as Record<string, unknown>;
    const text = typeof description === "string" ? description.replace(/\s+/g, " ").trim() : "";
    if (!text || text.length > 300 || !Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 100000) return null;
    if (part_code != null && (typeof part_code !== "string" || !part_code.trim() || part_code.length > 100)) return null;
    result.push({ part_code: typeof part_code === "string" ? part_code.trim() : null, description: text, quantity: quantity as number });
  }
  return result;
}

/** Findings from the most recent analysis only. */
export function latestFindings(all: SavedFinding[]) {
  const last = Math.max(0, ...all.map(f => f.update_id));
  return all.filter(f => f.update_id === last).sort((a, b) => a.position - b.position);
}
