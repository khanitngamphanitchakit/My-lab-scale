# UI Redesign Round B Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the daily working screens (queue list, job page, phone delivery path, dashboard) per spec 6.3–6.6 without changing who can do what, and clear the round-A deferred minors.

**Architecture:** One new pure timing model (`jobTimings`, `stageText`, `timingText`) feeds both the queue table and the job header. Queue links move from the sidebar into tabs built by the same predicates (`queueTabs` in `shell-links.ts`). The job page keeps every existing show-condition and only regroups the already-rendered components into a "ต้องทำตอนนี้" panel and folded reference sections.

**Tech Stack:** Next.js 16.4 App Router (server components + a few client components), TypeScript, plain CSS files per area, Vitest on temp SQLite.

**Spec:** `docs/superpowers/specs/2026-12-11-ui-redesign-design.md` (sections 6.1 round-B line, 6.3, 6.4, 6.5, 6.6, 7 "รอบ B", 11). Round-A review minors: `.superpowers/sdd/2026-12-14-ui-redesign-a/progress.md` lines starting `Final: minor`.

**Branch:** `ui-redesign-b`, cut from `ui-redesign-a` (round A is NOT merged to main; owner's decision 2026-12-14).

## Global Constraints

- No behaviour change: every button, form and link appears under exactly the same condition as before; routes, server actions and permissions are untouched.
- Never touch `QuotePaper`, `invoice-paper.tsx`, `.iv-paper`, `.po-paper`, `.quotation-paper`, `.tracking-slip` rules.
- Stage column copy: `<stage title> (<n>/8)`, e.g. "ซ่อมและควบคุมคุณภาพ (4/8)". Time column: late "● เกิน N วัน (D จาก M วัน)", near "● เหลือ N วัน", normal "D จาก M วัน"; the dot is decoration, the words carry the meaning.
- Shadow appears in one place only: the "ต้องทำตอนนี้" panel (spec 5.2).
- Do not run anything that writes to the live Supabase DB (my-web/.env.local). Tests use `npm test` (temp SQLite). Browser checks are read-only page loads.
- All user-facing copy in Thai.

## Review Focus

1. A person without "mine" access (finance-only with `bill`, a custom-access account with only `parts`) can still reach every queue they reached before — the tabs must not live only on a page they cannot open.
2. "แก้ไขข้อมูลรับเครื่อง" from the ⋮ row menu (`view=editJob#intake-editor`) must land on an open intake editor even though it now lives in a folded section.
3. A job whose history has no entry in its current stage (old data) gets a timing from `job.updated`, never NaN or a crash.
4. A job page where two action components show at once (e.g. parts form + ExtraCost, or NotifyStep for owner) shows both in the panel, in the old order.
5. 375px phone, delivery path: the sticky confirm button must not cover the last form field or the timeline.

---

### Task 1: Round-A leftovers

**Files:**
- Modify: `my-web/app/admin/scale-model.ts`, `my-web/app/globals.css`, `my-web/app/admin/repairs/workspace.css`, `my-web/app/admin/repairs/dashboard.css`, `my-web/app/admin/shell.tsx`
- Test: `my-web/tests/scale.test.ts`

**Interfaces:** Produces nothing new; `scaleMarks` signature unchanged.

- [ ] **Step 1: Failing test** in `tests/scale.test.ts`:
```ts
it("treats a stage that is not a number as the first stage", () => {
  const marks = scaleMarks(Number.NaN, Number.NaN);
  expect(marks[0].state).toBe("current");
  expect(marks.every(mark => mark.lateTicks === 0)).toBe(true);
});
```
- [ ] **Step 2:** `npx vitest run tests/scale.test.ts` → Expected: FAIL (no stage is current).
- [ ] **Step 3:** In `scaleMarks`, use `Number.isFinite(stage) ? stage : 0` and `Number.isFinite(daysInStage) ? daysInStage : 0`.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5: CSS/markup minors (no test; ledger as verified by inspection):**
  - `globals.css` focus rule: keep the 3px amber outline, add `box-shadow: 0 0 0 5px var(--ink)` so the ring reaches 3:1 on white.
  - Links coloured `--brand` with `text-decoration: none` (`.handover-contact a`, `.dash-card-head a`, `.text-link`): set `text-decoration: underline; text-underline-offset: 2px`.
  - `shell.tsx`: each `<nav className="shell-group">` uses `aria-labelledby` pointing at its `<h2 id>` instead of `aria-label`.
  - Ghost-button hover: move the hover/active rule from `workspace.css` into `buttons.css` as `:where(.admin-page) .ghost-button:hover { background: var(--paper); border-color: var(--ink); }`, and set every ghost/queue button radius to 6px.
- [ ] **Step 6:** `npx tsc --noEmit -p .` and `npm test` → exit 0. Commit `round B: round-A leftovers`.

### Task 2: Timing model

**Files:**
- Modify: `my-web/app/admin/repairs/dashboard-model.ts`
- Test: `my-web/tests/timing.test.ts` (new)

**Interfaces:**
- Produces: `export type JobTiming = { stage: number; days: number; limit: number; state: Timeliness; overDays: number; daysLeft: number }`
- `export function jobTimings(jobs: Pick<RepairJob,"id"|"status"|"updated">[], history: Pick<HistoryEntry,"job_id"|"status"|"created_at">[], now: number): Record<number, JobTiming>` — closed jobs ("ปิดงานแล้ว") are left out.
- `export function stageText(status: string): string` → `${workflow[i].title} (${i + 1}/8)` with `i = stageIndex(status)`.
- `export function timingText(t: JobTiming | undefined): string` → `undefined` gives "ปิดงานแล้ว".
- Rules (the dashboard's existing ones, now shared): entered = `stageEntered(...) ?? job.updated`; `left = entered + limit·day − now`; `limit = stageLimitDays[stage] ?? 30`; state late if `left < 0`, near if `left <= day`, else onTime. `overDays = late ? ceil(−left/day) : 0`; `daysLeft = left > 0 ? max(1, ceil(left/day)) : 0`; `days = late ? limit + overDays : floor((now − entered)/day)`.
- Text: late → `เกิน ${overDays} วัน (${days} จาก ${limit} วัน)`; near → `เหลือ ${daysLeft} วัน`; onTime → `${days} จาก ${limit} วัน`.
- `buildDashboard` is refactored to read `jobTimings` (its `timing` map) — its outputs must not change.

- [ ] **Step 1: Failing tests** `tests/timing.test.ts` (fixed `now`, history built in the test, no DB):
  - "a job 7 days into a 5-day stage reads เกิน 2 วัน (7 จาก 5 วัน)" — repair stage status "กำลังซ่อม", entered `now − 7d + 1h` → `timingText` equals `"เกิน 2 วัน (7 จาก 5 วัน)"`, state `"late"`.
  - "half a day left reads เหลือ 1 วัน" — stage 4 ("พร้อมส่งคืน", limit 1), entered `now − 12h` → `"เหลือ 1 วัน"`, state `"near"`.
  - "on time reads days of limit" — "วิเคราะห์อาการแล้ว" (limit 3) entered `now − 26h` → `"1 จาก 3 วัน"`.
  - "falls back to the job's last update when history has no entry in this stage" — empty history, `updated = now − 2d`, status "กำลังซ่อม" → `"2 จาก 5 วัน"`.
  - "closed jobs have no timing" — status "ปิดงานแล้ว" → key absent; `timingText(undefined)` is `"ปิดงานแล้ว"`.
  - "stage text numbers the stage out of 8" — `stageText("กำลังซ่อม")` is `"ซ่อมและควบคุมคุณภาพ (4/8)"`; `stageText("รับเครื่องแล้ว")` is `"รับแจ้งและตรวจรับ (1/8)"`.
- [ ] **Step 2:** `npx vitest run tests/timing.test.ts` → FAIL (exports missing).
- [ ] **Step 3:** Implement the three exports and switch `buildDashboard` to `jobTimings`.
- [ ] **Step 4:** `npm test` → all pass (existing workflow/dashboard tests unchanged).
- [ ] **Step 5:** Commit `round B: shared stage timing`.

### Task 3: Load timings for the work pages

**Files:**
- Modify: `my-web/app/admin/repairs/store.ts`, `my-web/app/admin/page.tsx`
- Test: `my-web/tests/workflow.test.ts`

**Interfaces:**
- Produces: `export async function readTimings(): Promise<Record<number, JobTiming>>` — runs only the history query already in `readDashboard` (`SELECT u.job_id,u.status,u.created_at … ORDER BY u.job_id,u.id`), loads jobs with `listJobs()`'s query result passed in: signature `readTimings(jobs: RepairJob[])`.
- `page.tsx` adds `readTimings(jobs)` for the `RepairWorkspace` branch only (after `listJobs()` resolves), and passes `timings` to `RepairWorkspace` → `JobQueue` and the job header.

- [ ] **Step 1: Failing test** in `workflow.test.ts`: "reads a timing for every open job" — create a job with `saveRepair` as the existing tests do, call `readTimings(await listJobs())`, expect the job's entry `{ stage: 0, state: "onTime" }` (`toMatchObject`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; wire into `page.tsx` (`timings` prop typed `Record<number, JobTiming>`).
- [ ] **Step 4:** `npm test`, `npx tsc --noEmit -p .` → pass.
- [ ] **Step 5:** Commit `round B: load stage timings for work pages`.

### Task 4: Queue tabs and a shorter sidebar

**Files:**
- Modify: `my-web/app/admin/shell-links.ts`, `my-web/app/admin/shell.tsx`, `my-web/app/admin/repairs/workspace.tsx` (list branch), `my-web/app/admin/shell.css`
- Test: `my-web/tests/shell-links.test.ts`

**Interfaces:**
- Produces: `export const tabKeys = ["mine","analysis","quotation","parts","notify","deliver","bill","billing","handover"] as const`
- `export function queueTabs(actor: Operator, jobs: Pick<RepairJob,"status"|"quotationStatus">[]): ShellLink[]` — same show-conditions and labels as the current sidebar entries for those keys (`mine` labelled `menuLabels.mine`), every tab carries `count` from `matchesQueue`.
- `shellMenu` "งานซ่อม" group becomes: one entry `{ key: "mine", href: tabs[0].href, label: "งานของฉัน", count: tabs[0].count }` when `queueTabs` is non-empty, then `all` and `closed` as today. Ruling recorded in spec terms: the entry points at the first tab the person may open, so someone without `mine` still lands on their own queue.
- Shell `aria-current`: section in `tabKeys` highlights the "งานของฉัน" entry.

- [ ] **Step 1: Failing tests** in `tests/shell-links.test.ts`:
  - Change `newHrefs` to `[...sidebar hrefs, ...queueTabs hrefs]` deduplicated and sorted; the three existing equality tests ("every department", "access overrides", "owner") must keep passing against unchanged `oldHrefs`.
  - "sidebar keeps one work entry that opens the first allowed tab": finance → sidebar "งานซ่อม" first link label "งานของฉัน", href equals `queueTabs(finance, [])[0].href`.
  - "custom account with only parts reaches parts": `{ username: "p", owner: false, roles: [], access: { parts: true } }` → `queueTabs` hrefs equal `["/admin?queue=parts"]` and the sidebar entry href is the same.
  - "tabs count like matchesQueue": two "รับเครื่องแล้ว" jobs → tech's `analysis` tab count equals `jobs.filter(j => matchesQueue(tech, j.status, "analysis", null)).length`.
- [ ] **Step 2:** Run → FAIL (`queueTabs` missing).
- [ ] **Step 3:** Implement `queueTabs` (move the nine candidates out of `shellMenu`), rebuild the group, update `shell.tsx` current-state.
- [ ] **Step 4:** In the list branch of `RepairWorkspace`, render `<nav className="queue-tabs" aria-label="คิวงาน">` above `JobQueue` when `filter` is in `tabKeys` and there are ≥2 tabs: each tab a `Link` with label, count in `<b>`, `aria-current="page"` on the active one. CSS: ink underline on current, tabular-nums counts, horizontal scroll on phones (`overflow-x: auto`).
- [ ] **Step 5:** `npm test`, tsc, eslint → pass. Commit `round B: queue tabs`.

### Task 5: Queue table

**Files:**
- Modify: `my-web/app/admin/repairs/job-queue.tsx`, `my-web/app/admin/repairs/workspace.css`
- Create: `my-web/app/admin/repairs/queue-order.ts`
- Test: `my-web/tests/timing.test.ts`

**Interfaces:**
- Consumes: `JobTiming`, `stageText`, `timingText` (Task 2); `timings` prop (Task 3).
- Produces: `export function queueOrder<T extends { id: number }>(jobs: T[], timings: Record<number, JobTiming>): T[]` — stable: late first (larger `overDays` first), then near, then the rest in incoming order.

- [ ] **Step 1: Failing test** "late jobs come first, biggest overrun first, others keep their order": ids 1 onTime, 2 late(1), 3 near, 4 late(5), 5 missing timing → `[4, 2, 3, 1, 5]`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement `queueOrder`. **Step 4:** Run → PASS.
- [ ] **Step 5: Table** (all action logic untouched; apply `queueOrder` to `visible` after the existing quotation reorder):
  - Columns: `เลข Job` | `เครื่อง / ลูกค้า` (equipment bold, customer below) | `ขั้นตอน` (`stageText`, then the existing status line, notes and `workAction` below it) | `อยู่ในขั้นนี้` (`timingText`, class `late`/`near` on the cell; `statusOnly` keeps its "สถานะการตอบรับ" column instead) | `จัดการ` (unchanged conditions).
  - Row gets class `my-turn` when `matchesQueue(actor, job.status, "mine", job.quotationStatus)`; CSS: `box-shadow: inset 3px 0 0 var(--amber)` on the first cell.
  - `workflow-rail`: same buttons and counts, restyled as one wrapping row of chips above the table (`aria-pressed` kept).
  - Empty state for personal `mine` with no search term: heading "ไม่มีงานที่รอคุณ"; every other empty text unchanged.
- [ ] **Step 6:** tsc, eslint, `npm test` → pass. Commit `round B: queue table`.

### Task 6: Job page — header, "ต้องทำตอนนี้", folded references

**Files:**
- Create: `my-web/app/admin/repairs/job-header.tsx`
- Modify: `my-web/app/admin/repairs/workspace.tsx` (job branch, default view only), `my-web/app/admin/repairs/workspace.css`
- Test: `my-web/tests/timing.test.ts`

**Interfaces:**
- Consumes: `Scale` (`stage`, `daysInStage`, `label`), `JobTiming`, `timingText`.
- Produces: `export function waitingTitle(opts: { closed: boolean; waitingOn: { title: string } | null; role: string }): string` in `job-header.tsx` → closed "ปิดงานแล้ว", else `waitingOn.title`, else `รอ${role}`.
- `JobHeader({ job, timing, facts, actions })` server component: job number + S/N, equipment, status pill, `<Scale stage={timing?.stage ?? 7} daysInStage={timing?.days ?? 0} label=...>` with stage names visible, line "ผู้รับผิดชอบ · อยู่ขั้นนี้ {timingText}", the existing `job-facts` list, and the existing `job-views` tabs.

- [ ] **Step 1: Failing test** "waiting title": three cases above.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement `waitingTitle`. **Step 4:** PASS.
- [ ] **Step 5: Restructure the default view** (not `quotationMenu`/`awaitingResponse`/`partsMenu`/`analysisMenu`, not `customerReview` — those keep their layout and only get `JobHeader`):
  - Build `const now: ReactNode[]` in this exact order, each item with its existing condition: StartRepair; finish-work section; analysis form (only when `analysing`); QuotationPanel with `decision` (only when `decision`); billing section; parts form (`จัดการอะไหล่`); ExtraCost; NotifyStep; DeliverStep; closing section.
  - Render `<section className="now-panel" aria-labelledby="now-title"><h2 id="now-title">ต้องทำตอนนี้</h2>{now}</section>` when any item is truthy; otherwise `<section className="now-panel waiting">` with `waitingTitle(...)` and, when `waitingOn`, its `HandoverHead` + lead exactly as today.
  - Below, `<details className="surface ref-fold">` sections in this order, each only when its content renders today: "ใบเสนอราคา" (the read-only QuotationPanel or `beforeQuotation`), "อะไหล่ที่ขอเบิก" (PartsPanel), "ใบแจ้งหนี้" (InvoiceDocument), "ติดตามงานซ่อม" (TrackingCard), "ข้อมูลรับเครื่อง" (IntakeEditor, `open` when `editIntake`). Each summary line: title + `<small>กดเพื่อดู</small>`.
  - Layout: two columns on ≥1000px (panel + folds left, history right); one column below.
  - CSS: `.now-panel { border-left: 4px solid var(--amber); box-shadow: 0 2px 10px #17324d1f }`; `.now-panel.waiting` has no amber border and no shadow.
- [ ] **Step 6:** tsc, eslint, `npm test` → pass. Read-only browser load of `/admin?job=<id>` for one open job and `view=editJob` link opens the intake fold. Commit `round B: job page action panel`.

### Task 7: Phone delivery path (≤700px)

**Files:**
- Modify: `my-web/app/admin/repairs/workspace.css`, `my-web/app/admin/repairs/job-header.tsx` (class hooks only)

- [ ] **Step 1:** Under `@media (max-width: 700px)`:
  - `.queue-table` rows become cards: hide `thead`, each `tr` a grid block with the job/equipment line, stage + time line, and the action buttons at full width (`min-height: 48px`).
  - Job header compact: hide `.scale` stage names, keep ticks; facts list single column.
  - `.handover-submit` inside the now-panel: `position: sticky; bottom: 0` with a white backing strip and `padding-bottom: env(safe-area-inset-bottom)`; the panel gets `padding-bottom` equal to the button height so the last field stays visible.
- [ ] **Step 2:** No unit test (CSS only). Ruling to ledger; owner checks on 192.168.1.124:3000 at 375px. tsc + `npm test` → pass. Commit `round B: phone delivery path`.

### Task 8: Dashboard stage bars

**Files:**
- Modify: `my-web/app/admin/repairs/dashboard.tsx`, `my-web/app/admin/repairs/dashboard.css`

- [ ] **Step 1:** Replace the `dash-pipe` list and its legend with `<ScaleSummary rows={view.pipeline} />` plus the line "ปิดงานแล้วทั้งหมด {view.closed}". All KPI tiles, money card, trend and activity stay.
- [ ] **Step 2:** Delete the now-unused `.dash-pipe`, `.dash-bar`, `.dash-legend` rules (grep first: no other user).
- [ ] **Step 3:** tsc, eslint, `npm test` → pass. Commit `round B: dashboard stage bars`.

### Task 9: Acceptance

- [ ] `npx tsc --noEmit -p .`, `npx eslint app tests`, `npm test` → all exit 0.
- [ ] `git diff before-redesign -- my-web/app/admin/repairs/quotation-paper* my-web/app/admin/invoice/invoice-paper.tsx` → empty; no edits to `.iv-paper`/`.po-paper`/`.quotation-paper`/`.tracking-slip` rules.
- [ ] Owner checklist (in the final message): each department's queue tabs vs before; a job at each stage shows the right panel; ⋮ → แก้ไข opens the intake fold; phone delivery path at 375px; dashboard numbers equal the old ones.
