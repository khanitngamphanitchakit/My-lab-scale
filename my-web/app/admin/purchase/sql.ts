/** A stock part that should go on a purchase order, with the quantity still missing. */
export type ShortPart = {
  code: string; name: string; brand: string; model: string; unit: string; on_hand: number; min_stock: number;
  unit_cost_satang: number | null; need: number; reason: "min" | "request";
};

/**
 * Parts short in stock: at or below their minimum, or with pending technician requests above what is on hand.
 * Parts already on an open purchase-order line are left out so they are not ordered twice.
 */
export const shortPartsSql = `SELECT s.code, s.name, s.brand, s.model, s.unit, s.on_hand, s.min_stock, s.unit_cost_satang,
    COALESCE(r.n, 0) AS requested
  FROM part_stock s
  LEFT JOIN (SELECT part_code, SUM(quantity) AS n FROM part_requests WHERE status='pending' AND job_id IN (SELECT id FROM active_repair_jobs) GROUP BY part_code) r ON r.part_code = s.code
  WHERE ((s.min_stock > 0 AND s.on_hand <= s.min_stock) OR COALESCE(r.n, 0) > s.on_hand)
    AND NOT EXISTS (SELECT 1 FROM purchase_order_lines l WHERE l.part_code = s.code AND l.status = 'ordered')
  ORDER BY s.code`;

export function toShortPart(row: Record<string, unknown>): ShortPart {
  const onHand = Number(row.on_hand), min = Number(row.min_stock ?? 0), requested = Number(row.requested ?? 0);
  return {
    code: String(row.code), name: String(row.name), brand: String(row.brand ?? ""), model: String(row.model ?? ""),
    unit: String(row.unit ?? "") || "ชิ้น", on_hand: onHand, min_stock: min,
    unit_cost_satang: row.unit_cost_satang == null ? null : Number(row.unit_cost_satang),
    need: Math.max(1, min - onHand, requested - onHand), reason: requested > onHand ? "request" : "min",
  };
}
