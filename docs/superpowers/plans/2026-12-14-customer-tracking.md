# Customer Repair Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Public `/track` page where a customer enters a job number + 6-character tracking code (or scans a QR) and sees progress and staff-approved updates.

**Architecture:** New pure module `tracking.ts` (codes, parsing, customer stepper), new `tracking-store.ts` (codes table, rate-limited verification, read approved updates/photos), an admin card on the job page, and a public server-rendered `app/track` page + photo route. All DB access stays server-side through `repairDatabase()`.

**Tech Stack:** Next.js 16.4.6 (read `my-web/node_modules/next/dist/docs/` before writing routes/pages), React 19, Postgres via `repairDatabase()` (libsql SQLite when no `DATABASE_URL`), `qrcode` npm package (new), `npx tsx` for checks (no test runner in repo), playwright-core for browser checks.

**Spec:** `docs/superpowers/specs/2026-12-14-customer-tracking-design.md`

## Global Constraints

- Code alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, length 6, from `crypto.randomInt`.
- Every failed check shows exactly: `ไม่พบงานซ่อม กรุณาตรวจสอบเลข Job และรหัสติดตาม`
- Lockout: more than 10 failures in 15 minutes per IP → `กรอกผิดหลายครั้ง กรุณาลองใหม่ในอีก 15 นาที`; while locked, codes are not checked.
- IP stored only as HMAC-SHA256 with `SESSION_SECRET`; IP = first entry of `x-forwarded-for`.
- Customer view never shows: customer name, staff names, internal notes, prices, draft updates.
- `/track` responses: `robots: noindex`, `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`.
- Only owner or role `cs` may regenerate a code.
- Run every test against a scratch SQLite file (`TURSO_DATABASE_URL=file:<scratchpad>/track.db`, `DATABASE_URL` unset). Never run against live Supabase; ask the user before applying the migration there.

## Review Focus

1. Customer types code in lowercase / with spaces or a dash (`k7q-x4p`) → accepted. (Task 1 test)
2. Job number typed as `MLS-00012`, `mls12`, `12`, `MLS-0` or `abc` → first three resolve to 12, last two rejected with the generic message. (Task 1 test)
3. Deleted job (`repair_intake_changes.deleted=1`) with a correct code → generic not-found. (Task 2 test)
4. Photo id belonging to a draft update or another job, requested with a valid code → 404. (Task 2 test)
5. Job whose quotation was declined (`ลูกค้ายกเลิกซ่อม`) and later billed → stepper shows the cancelled path at the right step. (Task 1 test)

---

### Task 1: Pure tracking model

**Files:**
- Create: `my-web/app/track/tracking.ts`
- Test: `<scratchpad>/tracking.test.ts` (run with `npx tsx`)

**Interfaces:**
- Consumes: `workflow`, `stageOf`, `cancelledStatus`, `jobNumber` from `app/admin/repairs/model.ts`.
- Produces:
  - `export const codeAlphabet: string`
  - `export function generateCode(): string`
  - `export function normalizeCode(input: string): string | null` — uppercase, strip spaces/`-`; null unless 6 chars all in alphabet.
  - `export function parseJobNumber(input: string): number | null` — accepts `MLS-00012`, `mls12`, `12`; positive safe integer or null.
  - `export const repairSteps: string[]` = `["รับเครื่อง","ตรวจและประเมินราคา","จัดเตรียมอะไหล่","ซ่อมและตรวจสอบคุณภาพ","พร้อมส่งคืน","ส่งมอบ","ชำระเงิน","เสร็จสิ้น"]`
  - `export const cancelledSteps: string[]` = `["รับเครื่อง","ตรวจและประเมินราคา","ยกเลิกการซ่อม","ส่งคืนเครื่อง","ชำระค่าตรวจเช็ค","เสร็จสิ้น"]`
  - `export type Progress = { steps: string[]; current: number; done: boolean }`
  - `export function customerProgress(statuses: string[]): Progress` — `statuses` is the job's update history oldest→newest. Cancelled path when the last `cancelledStatus` comes after the last `อนุมัติราคาแล้ว`. Repair path index = `workflow.indexOf(stageOf(latest))`; status `ปิดงานแล้ว` → `done: true`, current = last index. Cancelled path: stage 1 → index 2, return stage (5) → 3, billing (6) → 4, closed → 5 done.
  - `export function trackUrl(origin: string, job: number, code: string): string` → `${origin}/track?job=${jobNumber(job)}&code=${code}`

- [ ] **Step 1: Write the failing test** — asserts with `node:assert/strict`:
  - 1000 × `generateCode()` all match `/^[A-HJ-NP-Z2-9]{6}$/`
  - `normalizeCode(" k7q-x4p ") === "K7QX4P"`, `normalizeCode("K7QX4O") === null`, `normalizeCode("K7QX4") === null`
  - `parseJobNumber("MLS-00012") === 12`, `parseJobNumber("mls12") === 12`, `parseJobNumber(" 12 ") === 12`, `parseJobNumber("MLS-0") === null`, `parseJobNumber("abc") === null`
  - `customerProgress(["รับเครื่องแล้ว"])` → `{steps: repairSteps, current: 0, done: false}`
  - `customerProgress(["รับเครื่องแล้ว","รออนุมัติราคา","อนุมัติราคาแล้ว","กำลังซ่อม"]).current === 3`
  - `customerProgress(["รับเครื่องแล้ว","รออนุมัติราคา","ลูกค้ายกเลิกซ่อม","ส่งมอบแล้ว"])` → steps `cancelledSteps`, current 3
  - `customerProgress([..., "ลูกค้ายกเลิกซ่อม", ..., "ปิดงานแล้ว"])` → cancelled, current 5, done true
  - `customerProgress(["รับเครื่องแล้ว","ลูกค้ายกเลิกซ่อม","อนุมัติราคาแล้ว","กำลังซ่อม"])` → repair path, current 3
- [ ] **Step 2:** `cd my-web && npx tsx <scratchpad>/tracking.test.ts` → fails (module missing).
- [ ] **Step 3:** Implement `tracking.ts`.
- [ ] **Step 4:** Test prints `ok`; `npx tsc --noEmit -p .` and `npx eslint app/track` clean.
- [ ] **Step 5:** Commit `feat(track): tracking code and progress model`.

### Task 2: Storage, issuing codes, verification

**Files:**
- Create: `my-web/supabase/migrations/20261217090000_repair_tracking.sql`
- Create: `my-web/app/track/tracking-store.ts`
- Modify: `my-web/app/admin/repairs/store.ts` — SQLite DDL in `repairDatabase()` (~line 86) and job insert (~line 475)
- Test: `<scratchpad>/tracking-store.test.ts`

**Interfaces:**
- Consumes: Task 1 `generateCode`, `normalizeCode`, `parseJobNumber`, `customerProgress`; `repairDatabase()`.
- Produces (all in `tracking-store.ts`, `import "server-only"`-free so tsx can run it):
  - `export async function issueTrackingCode(tx: Transaction, jobId: number): Promise<string>` — insert, retry on unique conflict (max 5).
  - `export async function readTrackingCode(jobId: number): Promise<string>` — creates one if missing (old jobs on SQLite).
  - `export async function regenerateTrackingCode(jobId: number): Promise<string>` — replaces the row.
  - `export type TrackedJob = { jobNo: string; equipment: string; serial: string; progress: Progress; updates: { status: string; message: string; next_step: string; next_date: string; recorded_at: string; photoIds: number[] }[] }`
  - `export type TrackResult = { kind: "ok"; job: TrackedJob } | { kind: "notFound" } | { kind: "locked" }`
  - `export async function trackJob(jobInput: string, codeInput: string, ipHash: string): Promise<TrackResult>` — lock check first (count failures for `ipHash` in last 15 min > 10 → locked); then parse/normalize, look up via `active_repair_jobs`, compare with `timingSafeEqual`; on any failure insert an attempt row (and delete rows older than 1 day) and return notFound. `updates` = `state='approved'` rows of `repair_customer_updates`, newest first, with their `repair_customer_pictures`.
  - `export async function trackedPhoto(jobInput: string, codeInput: string, ipHash: string, photoId: number): Promise<Buffer | "locked" | null>` — same verification; photo only if linked to an approved revision of that job.
  - `export function hashIp(ip: string): string` — HMAC-SHA256 with `SESSION_SECRET`.
- Tables (Postgres migration under `mls_private`, mirrored in SQLite DDL):
  - `repair_tracking_codes(job_id integer primary key references repair_jobs, code text not null unique, created_at timestamptz not null default now())`
  - `repair_tracking_attempts(id integer generated by default as identity primary key, ip_hash text not null, created_at timestamptz not null default now())` + index `(ip_hash, created_at)`
  - Backfill in migration: one code per existing job, random from the alphabet (`substr(alphabet, 1+floor(random()*32)::int, 1)` × 6, loop on conflict in a `DO` block).
  - `revoke all ... from public, anon, authenticated, service_role` on both.

- [ ] **Step 1: Write the failing test** against a fresh scratch SQLite DB; seed a job through `saveRepair` (or direct inserts mirroring it) and assert:
  - new job gets a code matching the alphabet; `readTrackingCode` returns the same code twice
  - `trackJob("MLS-0000"+id, code.toLowerCase(), "ip1").kind === "ok"`; `job` has no `customer` key
  - draft customer update not in `updates`; approved one is, with its photo ids
  - wrong code → `notFound`; unknown job → `notFound`; deleted job + right code → `notFound`
  - 11 wrong codes from `"ip2"` → next call with the right code returns `locked`; `"ip3"` with the right code still `ok`
  - after `regenerateTrackingCode`, the old code → `notFound`
  - `trackedPhoto` with approved photo id → Buffer; draft photo id / other job's photo id → null
- [ ] **Step 2:** Run → fails.
- [ ] **Step 3:** Write migration, SQLite DDL, `tracking-store.ts`; call `issueTrackingCode(tx, jobId)` right after the `INSERT INTO repair_jobs` in `store.ts`.
- [ ] **Step 4:** Test prints `ok`; tsc + eslint clean.
- [ ] **Step 5:** Commit `feat(track): tracking codes, rate-limited lookup`.

### Task 3: Admin tracking card

**Files:**
- Create: `my-web/app/admin/repairs/tracking-card.tsx` (server component rendering QR SVG + client buttons)
- Modify: `my-web/app/admin/repairs/actions.ts` — add `regenerateTracking(form: FormData)`
- Modify: `my-web/app/admin/repairs/workspace.tsx` (~line 199, beside `CustomerReview`)
- Modify: `my-web/package.json` — add `qrcode` + `@types/qrcode`

**Interfaces:**
- Consumes: `readTrackingCode`, `regenerateTrackingCode` (Task 2); `trackUrl` (Task 1); `hasAccess`/`actor.roles`.
- Produces: `<TrackingCard job={id} actor={actor} />`.

- [ ] **Step 1:** `npm i qrcode && npm i -D @types/qrcode`.
- [ ] **Step 2:** Implement card per spec sketch: QR (`QRCode.toString(url, {type: "svg"})`), job no, code, buttons `คัดลอกลิงก์` (clipboard + `showToast`), `พิมพ์ใบติดตาม` (`window.print()`, `@media print` shows only the slip: logo, job no, equipment, code, QR, URL), `ออกรหัสใหม่` (only when `actor.owner || actor.roles.includes("cs")`; confirm dialog; server action re-checks the same rule and returns `"forbidden"` otherwise). Origin from request headers (`host`, `x-forwarded-proto`).
- [ ] **Step 3: Browser check** (playwright-core, scratch DB, `npm run dev`): as cs open a job → card shows code + QR; copy link puts the `/track?...` URL on clipboard; regenerate changes the code; as technician the regenerate button is absent.
- [ ] **Step 4:** tsc + eslint clean. Commit `feat(track): tracking card on job page`.

### Task 4: Public `/track` page and photo route

**Files:**
- Create: `my-web/app/track/page.tsx`, `my-web/app/track/track.css`
- Create: `my-web/app/track/photo/route.ts`
- Modify: `my-web/next.config.ts` — headers for `/track/:path*` (`Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`)

**Interfaces:**
- Consumes: `trackJob`, `trackedPhoto`, `hashIp` (Task 2); `TrackedJob`, `Progress` types.
- Produces: routes `/track?job=&code=` and `/track/photo?job=&code=&id=`.

- [ ] **Step 1:** Page: GET form (`job`, `code`, `inputMode`/`autoCapitalize="characters"` on code). With both params → `trackJob`; render notFound / locked messages from Global Constraints, else: job no, equipment, serial, stepper (`progress.steps`, current highlighted, done ✓), updates list (status, message, `ขั้นตอนถัดไป`, `วันนัดหรืออัปเดตครั้งถัดไป` in th-TH Asia/Bangkok, photos via `/track/photo?...`, recorded time). Empty updates → `รับเรื่องแล้ว เจ้าหน้าที่จะอัปเดตความคืบหน้าที่นี่`. Metadata `robots: {index:false, follow:false}`. Mobile-first, reuse site logo and colour tokens from `globals.css`.
- [ ] **Step 2:** Photo route: 404 for null, 429 for `"locked"`, `image/jpeg` with `private, no-store` + `nosniff`.
- [ ] **Step 3: Browser check** at 375px and desktop: QR URL opens result directly; wrong code → generic message; 11 wrong attempts → lock message; draft text absent from page HTML; no customer name in HTML; response has `Referrer-Policy: no-referrer`; no horizontal scroll at 375px.
- [ ] **Step 4:** tsc + eslint + `npm run build` clean. Commit `feat(track): public tracking page`.
- [ ] **Step 5:** Update `my-web/repair-tracking-todo.md` phase 4 `/track` items to done (rate limit included); commit.
- [ ] **Step 6:** Stop and ask the user before applying `20261217090000_repair_tracking.sql` to Supabase.
