# ใบสั่งซื้ออะไหล่ (Purchase Order) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Purchasing issues multi-line purchase orders from parts short in stock, prints them in the company PO layout, and receives each line into stock.

**Architecture:** New tables `purchase_orders` + `purchase_order_lines`, new folder `my-web/app/admin/purchase/` (model, store, actions, client form, paper, view). The stock menu's "สั่งซื้ออะไหล่" tab renders the new PO view; old `part_orders` rows stay listed below as read-only history with their existing receive button. Money math reuses `calculateQuote` / `bahtWords` / `money` from `repairs/quotation.ts`.

**Tech Stack:** Next.js 16.4.6 (server actions, cacheComponents), React 19, Postgres via `repairDatabase()` (libsql SQLite locally without DATABASE_URL), playwright-core for browser checks, `npx tsx` for pure-function checks (no test runner in the repo).

**Spec:** `docs/superpowers/specs/2026-12-10-purchase-order-design.md`

## Global Constraints

- Company header = `quotationCompany` (repairs/quotation.ts); tax ID `0105553095327`, branch `00000`; approver name `สมภพ` — all fixed, not editable.
- PO number `PO{BE yy}-{5 digits}` starting at `PO69-00001`, resets each Buddhist year, unique.
- Defaults: delivery 7 days, credit 30 days (editable); delivery date = issue date + days, shown `dd/mm/yyyy` BE.
- VAT 7% on the whole PO; totals and Thai words use the quotation formulas exactly.
- Lines must reference a `part_stock` code. Receive or cancel is per line, whole quantity; a line is received at most once.
- Create PO: `canOrderParts(actor)`. Receive / cancel line: `canManageStock(actor)`.
- Do not edit stock files beyond the tab/link wiring in Task 5; new code lives in `app/admin/purchase/`.
- Migration is applied to live Supabase only after asking the user.
- Thai UI copy throughout.

## Review Focus

1. Double-submit / two people receiving the same line → stock rises once; second gets "รายการนี้ปิดไปแล้ว". (Task 3 test)
2. Two POs created at the same moment → distinct numbers (unique constraint + retry). (Task 3 test)
3. Price blank or with 3 decimals, discount larger than line total → form refuses with a Thai message naming the line. (Task 1 test)
4. A shortage part already on an open PO line is not suggested again. (Task 3 test)
5. Year rollover: first PO issued in BE 2570 is `PO70-00001`. (Task 1 test)

---

### Task 1: PO model (pure functions)

**Files:**
- Create: `my-web/app/admin/purchase/model.ts`
- Test: `C:/Users/HP/AppData/Local/Temp/claude/s/392932995500/scratchpad/po-model.test.ts` (run with `npx tsx`)

**Interfaces:**
- Produces:
  - `export const poCompany = { taxId: "0105553095327", branch: "00000", approver: "สมภพ" }`
  - `export type PoLineInput = { code: string; quantity: string; price: string; discount: string }`
  - `export type PoInput = { supplier: string; attn: string; phone: string; fax: string; reference: string; deliveryDays: string; creditDays: string; discount: string; note: string; lines: PoLineInput[] }`
  - `export function poNumber(issuedOn: string /* yyyy-mm-dd */, last: string | null): string`
  - `export function addDays(issuedOn: string, days: number): string` (yyyy-mm-dd)
  - `export function thaiDate(iso: string): string` → `16/12/2569`
  - `export function poTotals(lines: {quantity: string; price: string; discount: string}[], discount: string)` → same shape as `calculateQuote` result or `null` (build a `Quotation` with `vatEnabled: true`, lines `{description:"x", unit:"x", quantity, price, percent:"", discount}` and call `calculateQuote`)
  - `export function poProblem(input: PoInput): string | null` — Thai message or null

- [ ] **Step 1: Write the failing test**

```ts
import assert from "node:assert/strict";
import { poNumber, addDays, thaiDate, poTotals, poProblem } from "D:/mylabscale2/My-lab-scale/my-web/app/admin/purchase/model";
assert.equal(poNumber("2026-12-10", null), "PO69-00001");
assert.equal(poNumber("2026-12-10", "PO69-00041"), "PO69-00042");
assert.equal(poNumber("2027-01-02", "PO69-00041"), "PO70-00001");
assert.equal(addDays("2026-12-09", 7), "2026-12-16");
assert.equal(thaiDate("2026-12-16"), "16/12/2569");
const t = poTotals([{quantity:"1", price:"900", discount:""}], "")!;
assert.equal(t.base, 90000); assert.equal(t.vat, 6300); assert.equal(t.total, 96300);
const base = {supplier:"บริษัท โมเลกุล จำกัด", attn:"", phone:"", fax:"", reference:"", deliveryDays:"7", creditDays:"30", discount:"", note:""};
assert.equal(poProblem({...base, lines: []}), "กรุณาเลือกอะไหล่อย่างน้อย 1 รายการ");
assert.equal(poProblem({...base, supplier:"", lines:[{code:"SP-1", quantity:"1", price:"900", discount:""}]}), "กรุณากรอกชื่อผู้ขาย");
assert.equal(poProblem({...base, lines:[{code:"SP-1", quantity:"1", price:"", discount:""}]}), "รายการที่ 1: กรุณากรอกราคาต่อหน่วยเป็นตัวเลข");
assert.equal(poProblem({...base, lines:[{code:"SP-1", quantity:"1", price:"9.999", discount:""}]}), "รายการที่ 1: กรุณากรอกราคาต่อหน่วยเป็นตัวเลข");
assert.equal(poProblem({...base, lines:[{code:"SP-1", quantity:"1", price:"10", discount:"20"}]}), "ส่วนลดมากกว่าราคา กรุณาตรวจส่วนลด");
assert.equal(poProblem({...base, lines:[{code:"SP-1", quantity:"1", price:"900", discount:""}]}), null);
console.log("ok");
```

- [ ] **Step 2: Run it — expect failure (module not found)**
Run: `cd my-web && npx tsx <scratchpad>/po-model.test.ts`

- [ ] **Step 3: Implement `model.ts`**
Quantity must be a whole number 1–100000 (`รายการที่ N: กรุณากรอกจำนวนเป็นจำนวนเต็ม`); delivery/credit days whole 0–365 (`กรุณากรอกจำนวนวันเป็นตัวเลข`); duplicate codes refused (`มีอะไหล่ซ้ำกันในรายการ`); text fields ≤ 300 chars (note ≤ 1000); max 50 lines.

- [ ] **Step 4: Run test — expect `ok`**; then `npx tsc --noEmit -p .` and `npx eslint app/admin/purchase` clean.

- [ ] **Step 5: Commit** `feat(purchase): PO number, totals and validation`

### Task 2: Schema

**Files:**
- Create: `my-web/supabase/migrations/20261211090000_purchase_orders.sql`
- Modify: `my-web/app/admin/repairs/store.ts` (SQLite DDL block next to `part_orders`, ~line 52)

**Interfaces:**
- Produces tables (in `mls_private` on Postgres):
  - `purchase_orders(id identity pk, number text unique not null, issued_on text not null, supplier text not null, attn text not null default '', phone …, fax …, reference …, delivery_days int not null, credit_days int not null, discount_satang bigint not null default 0, note text not null default '', ordered_by text not null, created_at text not null)`
  - `purchase_order_lines(po_id int references purchase_orders(id), position int check (position >= 0), part_code text not null references part_stock(code), description text not null, unit text not null, quantity int check (quantity > 0), unit_price_satang bigint check (>= 0), discount_satang bigint not null default 0, status text check (status in ('ordered','received','cancelled')), closed_by text, closed_at text, primary key (po_id, position))`
  - index `purchase_order_lines_open on purchase_order_lines(status, part_code)`; `revoke all … from public, anon, authenticated, service_role` like the parts migration.

- [ ] **Step 1:** Write the migration and the matching SQLite `CREATE TABLE IF NOT EXISTS` statements.
- [ ] **Step 2:** Apply to the local Postgres (`scratchpad/e2e/runner/localpg.mjs`, then `applymig.mjs` for the 3 earlier migrations and this one). Expected: table list includes `purchase_order_lines,purchase_orders`.
- [ ] **Step 3: Commit** `feat(purchase): purchase order tables`

### Task 3: Store (reads and writes)

**Files:**
- Create: `my-web/app/admin/purchase/store.ts` (`import "server-only"`)
- Test: `scratchpad/e2e/runner/po-store.mjs` drives it through the browser in Task 6; here verify with a node script against local PG only where noted.

**Interfaces:**
- Consumes: `poNumber`, `poTotals`, `poProblem`, `PoInput` (Task 1); `canOrderParts`, `canManageStock` (stock/store); `refreshOperator`, `operatorName`, `repairDatabase`.
- Produces:
  - `export type ShortPart = { code: string; name: string; brand: string; model: string; unit: string; on_hand: number; min_stock: number; unit_cost_satang: number | null; need: number; reason: "min" | "request" }`
  - `export async function readShortParts(): Promise<ShortPart[]>` — parts with `on_hand <= min_stock` (min_stock > 0) or pending `part_requests` summing above on_hand; excludes codes with an `ordered` PO line; `need = max(1, min_stock - on_hand, requested - on_hand)`.
  - `export async function readSupplierContacts(): Promise<Record<string, {attn: string; phone: string; fax: string}>>` — latest PO per supplier.
  - `export type PurchaseOrder = {...header fields, lines: {position, part_code, description, unit, quantity, unit_price_satang, discount_satang, status, closed_by, closed_at}[] }`
  - `export async function readPurchaseOrders(): Promise<(Omit<PurchaseOrder,"lines"> & {total: number; open: number; lineCount: number})[]>` (open POs first, newest first, limit 300)
  - `export async function readPurchaseOrder(id: number): Promise<PurchaseOrder | null>`
  - `export function createPurchaseOrder(actor: Operator, input: PoInput): Promise<{id: number} | string>` — in one transaction: refresh actor + `canOrderParts`; `poProblem`; load each part (missing → `ไม่พบอะไหล่ <code>`); description = `name · brand · model` (non-empty parts), unit from stock; number from `SELECT number FROM purchase_orders WHERE number LIKE 'PO{yy}-%' ORDER BY number DESC LIMIT 1`; on unique violation retry up to 3 times.
  - `export function receivePoLine(actor: Operator, po: number, position: number, movedOn: string, handledBy: string): Promise<null | string>` — `canManageStock`; `UPDATE purchase_order_lines SET status='received', closed_by=?, closed_at=? WHERE po_id=? AND position=? AND status='ordered'`; if 0 rows → `รายการนี้ปิดไปแล้ว`; then insert `part_movements` (kind `receive`, party = supplier, po_number = PO number, note `ใบสั่งซื้อ <number> รายการที่ <n>`) and `UPDATE part_stock SET on_hand=on_hand+?`.
  - `export function cancelPoLine(actor: Operator, po: number, position: number): Promise<null | string>` — `canManageStock`, same conditional update to `cancelled`.

- [ ] **Step 1:** Write a node check `po-store-check.mjs` that, against local PG with seeded `part_stock`, inserts a pending request for SP-0040 (on_hand 1, qty 3) and asserts the SQL used by `readShortParts` returns SP-0040 with need 2, and after inserting an `ordered` line for SP-0040 returns nothing. (Keep the SQL as an exported const `shortPartsSql` so the check runs the same text.)
- [ ] **Step 2:** Run it — fails (no export).
- [ ] **Step 3:** Implement `store.ts`.
- [ ] **Step 4:** Run the check — passes. `tsc` + `eslint` clean.
- [ ] **Step 5: Commit** `feat(purchase): store for purchase orders`

### Task 4: Actions, form and paper

**Files:**
- Create: `my-web/app/admin/purchase/actions.ts` (`"use server"`)
- Create: `my-web/app/admin/purchase/po-form.tsx` (`"use client"`)
- Create: `my-web/app/admin/purchase/po-paper.tsx`
- Create: `my-web/app/admin/purchase/purchase.css`

**Interfaces:**
- Consumes: Task 1 model, Task 3 store, `PartPicker` (stock/pickers), `money`, `bahtWords`, `quotationCompany`.
- Produces:
  - `export async function savePurchaseOrder(input: PoInput): Promise<{error: string} | {id: number}>`; on success `revalidatePath("/admin")`.
  - `export async function poLineAction(_: string, form: FormData): Promise<string>` — fields `po`, `position`, `decision` (`receive`|`cancel`), `movedOn`, `handledBy`.
  - `export function PoForm({ short, stock, contacts, vendors, preset, orderedBy, today }: { short: ShortPart[]; stock: PickablePart & {unit: string; unit_cost_satang: number | null}[]; contacts: Record<string,{attn;phone;fax}>; vendors: string[]; preset?: string; orderedBy: string; today: string })` — left: header fields (supplier with `list="dl-vendors"`, picking a known supplier fills attn/phone/fax when they are empty), delivery 7 / credit 30, shortage checklist (ticking adds a line with `need` and `unit_cost_satang` as price), "+ เพิ่มอะไหล่อื่น" with `PartPicker`, per-line qty/price/discount, document discount, note; right: live `PoPaper`. Submit → `savePurchaseOrder`, then `router.push("/admin?view=stock&tab=orders&po=" + id)`. Error shown from `poProblem`/server.
  - `export function PoPaper({ po }: { po: PoPaperData })` where `PoPaperData = { number: string; issuedOn: string; supplier; attn; phone; fax; reference; deliveryDays: number; creditDays: number; orderedBy: string; note: string; discount: string; lines: {description; unit; quantity: string; price: string; discount: string}[] }` — layout per the sample image: letterhead + logo, `ใบสั่งซื้อ / PURCHASE ORDER`, branch + tax ID box, supplier/attn/tel/ref/fax box, No./Date box, delivery / condition / order-by row, items table (ลำดับ, รายการ, จำนวน+หน่วย, ราคา, ส่วนลด, จำนวนเงิน), remark + Thai words, totals (รวม, ส่วนลด, มูลค่าสินค้า, ภาษีมูลค่าเพิ่ม 7 %, สุทธิ), signatures (orderedBy / ผู้จัดทำ Order By, `สมภพ` / ผู้จัดการ Manager). A4 print rules copied from the quotation pattern with class `po-paper`.

- [ ] **Step 1:** Implement the four files.
- [ ] **Step 2:** `npx tsc --noEmit -p .` and `npx eslint app/admin/purchase` — clean.
- [ ] **Step 3: Commit** `feat(purchase): PO form, paper and actions`

### Task 5: Wire into the stock menu

**Files:**
- Create: `my-web/app/admin/purchase/view.tsx` — `export async function PurchaseView({ actor, po, preset, nav, legacy }: { actor: Operator; po?: string; preset?: string; nav: ReactNode; legacy: ReactNode })`
  - `po === "new"` (needs `canOrderParts`) → `PoForm`
  - `po` numeric → document + per-line table with status pills and receive/cancel forms (`canManageStock`) + print button
  - else → list (number, supplier, date, total, `รอรับ n/m`), button `+ ออกใบสั่งซื้อ`, shortage count, then `legacy`
- Modify: `my-web/app/admin/stock/view.tsx` — `tab === "orders"` returns `<PurchaseView …>` passing the existing old-orders table (minus `OrderForm` and the low-stock box) as `legacy`, titled "ประวัติการสั่งซื้อเดิม" and shown only when old rows exist; part detail "สั่งซื้อเพิ่ม" link → `&po=new&order=<code>`.
- Modify: `my-web/app/admin/stock/forms.tsx` — `RequestDecision` "สั่งซื้ออะไหล่" link → `/admin?view=stock&tab=orders&po=new&order=<code>`.
- Modify: `my-web/app/admin/page.tsx` — read `po` search param and pass it through `StockView` (add `po?: string` to `ViewProps`).

- [ ] **Step 1:** Make the edits.
- [ ] **Step 2:** `tsc` + `eslint` clean.
- [ ] **Step 3: Commit** `feat(purchase): purchase orders in the stock menu`

### Task 6: Browser check on local Postgres

**Files:**
- Create: `scratchpad/e2e/runner/po.mjs`

- [ ] **Step 1:** Seed: parts SP-0040 (on_hand 1, min 3, cost 900.00, unit ขวด), LC-50 (on_hand 5, min 0), pending request SP-0040 ×3.
- [ ] **Step 2:** As `e2e-buy`: open `?view=stock&tab=orders`, press `+ ออกใบสั่งซื้อ`; assert shortage list shows SP-0040 need 2; tick it; supplier `บริษัท โมเลกุล จำกัด`, attn `คุณวรวุฒิ ฝ่ายขาย`, ref `อิทิชิ ไบโอพาวเวอร์`; price 900; assert preview total `963.00` after setting qty 1, words `เก้าร้อยหกสิบสามบาทถ้วน`, delivery date = today+7 BE; save → URL has `po=`; number `PO69-00001`; screenshot the paper.
- [ ] **Step 3:** New PO for the same supplier: attn/phone/fax prefilled; SP-0040 no longer in the shortage list.
- [ ] **Step 4:** As `e2e-boss`: receive line 1 → SP-0040 on_hand +qty once; press receive again via a second tab → `รายการนี้ปิดไปแล้ว`; cancel another line → status ยกเลิก.
- [ ] **Step 5:** Print emulation (`page.emulateMedia({media:"print"})`) screenshot: only the paper visible.
- [ ] **Step 6:** Ask the user before applying the migration to live Supabase; after approval apply with `scratchpad/migrate-findings.mjs`-style script and confirm tables exist.
