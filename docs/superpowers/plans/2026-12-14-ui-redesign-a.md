# UI Redesign — Round A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give `/admin` and `/track` the new look (tokens, IBM Plex Sans Thai, flat buttons, grouped sidebar, new login, scale component, overview scale, restyled stock/purchase/track) without changing any behaviour.

**Architecture:** Colours live in CSS custom properties: change the values in `shell.css` (`.admin-page`) and `globals.css` (`:root`) and every page picks them up. Two new pure modules carry the only logic: `scale-model.ts` (what each stage cell of the scale shows) and `shell-links.ts` (which sidebar links an operator sees, grouped). Components render those; tests pin them.

**Tech Stack:** Next.js 16.4 (App Router, `next/font/google`), React server components, plain CSS, Vitest (`npm test`, SQLite temp DB).

**Spec:** `docs/superpowers/specs/2026-12-11-ui-redesign-design.md` (sections 5, 6.1, 6.2, 6.6, 6.7, 6.8, 7 "รอบ A", 8)

**Branch:** `ui-redesign-a` (restore point: tag `before-redesign`). Work in `my-web/`. The dev server on :3000 serves whatever is checked out.

## Global Constraints

- Do not change: routes/query params, `repairs/permissions.ts`, statuses in `repairs/model.ts`, server actions, database, migrations, `track/tracking-store.ts`, `track/client-ip.ts`, `admin/login-limit.ts`, headers in `next.config.ts`.
- Do not touch printed papers: `QuotePaper` + `.quotation-paper`/`.quote-items`/`@media print` in `quotation.css`, `po-paper.tsx` + `.po-paper` in `purchase.css`, `invoice-paper.tsx` + `.iv-paper` in `invoice.css`, `/admin/tracking-slip` (must keep Sarabun/Prompt and its current colours).
- Tokens (exact): ink `#17324D`, ink-2 `#22435F`, bench `#EEF1F3`, paper `#FFFFFF`, graduation `#93A7B9`, muted `#4E5D6C`, rule `#D5DDE4`, teal `#0B7480`, amber `#F2A516`, amber-soft `#FFF4DC`, late `#B3402F`, late-soft `#FBEAE7`. graduation is never a text colour on white; amber only for current position / your turn / near limit.
- Font: IBM Plex Sans Thai 400/500/600/700 via `next/font/google`, fallback `"Leelawadee UI", Tahoma, sans-serif`. Numbers `font-variant-numeric: tabular-nums`.
- Type sizes 12.5 / 15 / 18 / 21.6 / 26 / 31 px; line-height body 1.65, headings 1.3. Radius: buttons/inputs 6px, surfaces 10px, chips 999px.
- Buttons flat: no `box-shadow`, no `transform` on hover/active anywhere in `buttons.css` (sidebar included). Primary = solid ink, secondary = rule border on white, danger = late text.
- Min target 44px; focus ring 3px amber. Motion only: needle slides once (400ms) on login; everything respects `prefers-reduced-motion`.
- No all-caps, no small labels above headings. UI copy reuses existing wording.
- Every sidebar link keeps its existing visibility condition and href; no new links, none removed.
- Read the relevant guide in `node_modules/next/dist/docs/` before using a Next.js API (AGENTS.md).
- Each task ends with `npx tsc --noEmit -p .`, `npx eslint`, `npm test` all passing.

## Review Focus

1. Staff with per-person access overrides (`access` in `Operator`, set on the accounts page) see exactly the links they saw before, no more, no fewer → Task 3 test `matches the old menu for access overrides`.
2. Phones (≤700px): the sidebar still collapses to a top bar and the menu button still opens the grouped menu → Task 3 step "375px check".
3. Printed papers and the tracking slip look the same after the font and token change → Task 1 step "print check" and Task 7.
4. Owner (`admin`) still sees every link, including "จัดการพนักงาน" → Task 3 test `owner sees every link`.
5. A stage with a 30-day limit (วางบิล) or a job far past its limit must not overflow the scale cell → Task 2 tests `caps ticks at 10` and `caps late ticks at 10`.

---

### Task 1: Tokens, font, flat buttons

**Files:**
- Modify: `my-web/app/layout.tsx`, `my-web/app/globals.css`, `my-web/app/admin/shell.css` (the `.admin-page` variable block, `.button` rules, `:focus-visible`), `my-web/app/admin/buttons.css`, `my-web/app/admin/repairs/tracking.css` (slip only)

**Interfaces:**
- Produces CSS variables every later task uses, on `.admin-page` and `:root`: `--ink #17324D`, `--ink-2 #22435F`, `--bench #EEF1F3`, `--graduation #93A7B9`, `--muted #4E5D6C`, `--rule #D5DDE4`, `--teal #0B7480`, `--amber #F2A516`, `--amber-soft #FFF4DC`, `--late #B3402F`, `--late-soft #FBEAE7`, `--sans` and `--display` = Plex stack.
- Existing names keep working, remapped: `--brand`→ink, `--brand-strong`/`--navy`→ink-2, `--brand-soft #E8EEF4` (light ink tint, designer call), `--brand-line #B9C7D4`, `--side`→ink, `--canvas`→bench, `--paper #F4F6F8`, `--success`→teal, `--success-soft #E3F1F2`, `--warning #795313` (kept: amber fails as text), `--warning-soft`→amber-soft, `--danger`→late, `--danger-soft`→late-soft. In `globals.css` `:root`: `--orange`→amber, `--aqua`→teal.

- [ ] **Step 1: Font.** In `layout.tsx` add `IBM_Plex_Sans_Thai({ subsets: ["thai","latin"], weight: ["400","500","600","700"], variable: "--font-plex", display: "swap" })` and its `.variable` on `<html>`. Keep `Sarabun` and `Prompt` (their files only download where used: the tracking slip). Set `--sans` and `--display` to `var(--font-plex), "Leelawadee UI", Tahoma, sans-serif` in both `globals.css` and `shell.css`.
- [ ] **Step 2: Tokens.** Replace the `.admin-page` variable values and add the new names exactly as in Interfaces; same in `globals.css` `:root`. Global `:focus-visible` → `outline: 3px solid var(--amber)`.
- [ ] **Step 3: Flat buttons.** In `buttons.css` delete every `box-shadow` and `transform` on `.button/.ghost-button/.file-button/.row-menu-button`, `.stock-filters button` and `.shell-create…` (the whole "raised" section and the blue sidebar-button section go; Task 3 restyles the sidebar). Keep the row-menu (⋮) rules and their hover colours. `.button` radius 6px; `.ghost-button` = white background, `1px solid var(--rule)`, ink text.
- [ ] **Step 4: Pin the tracking slip.** In `tracking.css` give `.tracking-slip` `font-family: var(--font-sarabun), "Leelawadee UI", Tahoma, sans-serif; --muted: #465e70;` and its `h1` `font-family: var(--font-prompt), var(--font-sarabun), sans-serif`. Add `.tracking-slip` to the paper exclusion list in the `globals.css` heading-font rule.
- [ ] **Step 5: Check.** `grep -nE "box-shadow|transform" app/admin/buttons.css` → only lines inside the row-menu popover (`.row-menu { … box-shadow … }`). Run tsc, eslint, `npm test` → all pass.
- [ ] **Step 6: Print check.** With the dev server, open a job's quotation print, a PO, an invoice and `/admin/tracking-slip?job=<id>`; print to PDF and compare against the same pages on tag `before-redesign` (`git stash; git checkout before-redesign` in a second worktree or compare screenshots taken before Step 1). Expected: identical.
- [ ] **Step 7: Commit** `style(redesign): tokens, IBM Plex Sans Thai, flat buttons`.

### Task 2: Scale component

**Files:**
- Create: `my-web/app/admin/scale-model.ts`, `my-web/app/admin/scale.tsx`, `my-web/app/admin/scale.css`
- Test: `my-web/tests/scale.test.ts`

**Interfaces:**
- Consumes: `workflow`, `stageLimitDays` from `app/admin/repairs/model.ts`.
- Produces:
  - `export type StageMark = { title: string; state: "done" | "current" | "todo"; ticks: number; lateTicks: number }`
  - `export function scaleMarks(stage: number, daysInStage: number, limits: readonly number[] = stageLimitDays): StageMark[]` — one entry per `workflow` stage (8). `stage` clamped to 0..7. `ticks = min(limits[i] ?? 0, 10)`. `lateTicks` only on the current stage: `min(max(0, floor(daysInStage) - limit), 10)`, 0 when the stage has no limit.
  - `export function Scale({ stage, daysInStage = 0, animate = false, label }: { stage: number; daysInStage?: number; animate?: boolean; label?: string })` — large only (no small size: the owner found it unreadable in queue rows; the queue uses text in round B). 8 cells; done cells teal, current cell holds the amber needle, todo cells graduation ticks, late ticks in `--late`, stage title under every cell. `role="img"` with `aria-label={label ?? \`ขั้นที่ ${stage+1} จาก 8: ${title}\`}`. `animate` adds class `scale-animate` (needle slides from cell 0, 400ms, once; none under reduced motion).
  - `export function ScaleSummary({ rows }: { rows: { title: string; limit: number; onTime: number; near: number; late: number }[] })` — one bar per row, segments teal / amber / late with the number written beside each bar, plus a legend "ตรงเวลา / ใกล้กำหนด / เกินกำหนด" with totals (same words as `timelinessLabels`). Accepts `DashboardView["pipeline"]` as is.

- [ ] **Step 1: Write the failing tests** in `tests/scale.test.ts`:
  - `has one mark per stage`: `scaleMarks(0, 0)` has length 8; titles equal `workflow.map(s => s.title)`.
  - `marks done, current and todo`: `scaleMarks(3, 0).map(m => m.state)` equals `["done","done","done","current","todo","todo","todo","todo"]`.
  - `ticks follow the stage limits`: `scaleMarks(0,0)[1].ticks === 3`, `[3].ticks === 5`, `[7].ticks === 0`.
  - `caps ticks at 10`: `scaleMarks(0,0)[6].ticks === 10`.
  - `counts late days on the current stage only`: `scaleMarks(3, 7)[3].lateTicks === 2`; `scaleMarks(3, 3)[3].lateTicks === 0`; `scaleMarks(3, 7)[2].lateTicks === 0`.
  - `caps late ticks at 10`: `scaleMarks(3, 50)[3].lateTicks === 10`.
  - `clamps the stage`: `scaleMarks(-1, 0)[0].state === "current"`; `scaleMarks(99, 0)[7].state === "current"`.
- [ ] **Step 2:** `npx vitest run tests/scale.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `scale-model.ts`, then `scale.tsx` + `scale.css` (server components, no client JS).
- [ ] **Step 4:** `npx vitest run tests/scale.test.ts` → PASS; tsc, eslint, `npm test` pass.
- [ ] **Step 5: Commit** `feat(redesign): stage scale component`.

### Task 3: Grouped sidebar

**Files:**
- Create: `my-web/app/admin/shell-links.ts`
- Modify: `my-web/app/admin/shell.tsx`, `my-web/app/admin/shell.css` (sidebar rules and the ≤700px block)
- Test: `my-web/tests/shell-links.test.ts`

**Interfaces:**
- Consumes: `canSet, canManageIntake, canViewOverview, canViewReceiving, hasAccess, hasOrderButton, canOpenBillQueue, canOpenDeliverQueue, canOpenNotifyQueue, matchesQueue, menuLabels` from `repairs/permissions.ts`.
- Produces:
  - `export type ShellKey = QueueFilter | "stock" | "orders" | "receiving" | "dashboard" | "overview" | "accounts" | "profile"`
  - `export type ShellLink = { key: ShellKey; href: string; label: string; count?: number }`
  - `export type ShellGroup = { title: string; links: ShellLink[] }`
  - `export function shellMenu(actor: Operator, jobs: Pick<RepairJob, "status" | "quotationStatus">[]): { create: boolean; groups: ShellGroup[] }` — `create` = `canSet(actor,"รับเครื่องแล้ว")`. Groups in this order, each dropped when it has no links:
    - "งานซ่อม": mine*, analysis, quotation, parts, notify, deliver, bill, billing*, handover*, all*, closed*
    - "อะไหล่": stock, orders, receiving
    - "รายงาน": dashboard, overview
    - "บัญชี": accounts, profile
    
    Each link uses the condition, href and label it has in `shell.tsx` today (all: "จัดการใบงานทั้งหมด" when `canManageIntake`; accounts: "จัดการพนักงาน" for owner else "รายชื่อพนักงาน"; notify/deliver/bill labels "แจ้งซ่อมเสร็จ"/"ส่งมอบเครื่อง"/"วางบิล"; orders "สั่งซื้ออะไหล่" → `/admin?view=stock&tab=orders`). `*` = carries `count` = jobs matching `matchesQueue(actor, status, key, quotationStatus)`, exactly as today; no other link gets a count.

- [ ] **Step 1: Write the failing tests** in `tests/shell-links.test.ts`. Copy today's conditions into a test-only `oldHrefs(actor): string[]` (one line per link from `shell.tsx` at tag `before-redesign`). Then:
  - `matches the old menu for every department`: for each operator in `team()` plus `{username:"x",owner:false,roles:["cs","technician"]}`, sorted hrefs of `shellMenu(op, []).groups.flatMap(g => g.links)` (plus `/admin?job=new` when `create`) equal sorted `oldHrefs(op)`.
  - `matches the old menu for access overrides`: same check for a technician with `access: { stock: true, closed: false, dashboard: true }` and a cs with `access: { all: false, accounts: true }`.
  - `owner sees every link`: `owner` from `tests/helpers.ts` → 4 groups, `create === true`, and its hrefs equal `oldHrefs(owner)` (18 links when every condition holds for the owner).
  - `counts jobs like before`: two jobs whose status matches `mine` for the technician → the `mine` link has `count: 2`; `analysis` link has no `count`.
  - `drops empty groups`: an operator with no roles and every access key false → no "อะไหล่"/"รายงาน" groups.
- [ ] **Step 2:** `npx vitest run tests/shell-links.test.ts` → FAIL.
- [ ] **Step 3:** Implement `shell-links.ts`; rewrite the menu in `shell.tsx` to render `[+ รับเครื่องใหม่]` (class `shell-create`, ink-2 solid, href `/admin?job=new`) then each group as `<nav aria-label={title}><h2>{title}</h2>…links…</nav>`, `aria-current="page"` when `link.key === section`. Keep `ShellMenu`, logo, user box, logout form unchanged. Style: sidebar background ink, links white text, current link `--brand-soft` background with ink text, group titles 12.5px muted-on-ink (`#B9C7D4`), counts tabular.
- [ ] **Step 4:** tests pass; tsc, eslint, `npm test` pass.
- [ ] **Step 5: 375px check.** Dev tools at 375px: top bar shows logo + menu button; button opens the grouped menu; no horizontal scroll. Desktop: every group visible, current page highlighted.
- [ ] **Step 6: Commit** `feat(redesign): grouped sidebar menu`.

### Task 4: Login page

**Files:**
- Modify: `my-web/app/admin/page.tsx` (only the JSX inside `if (!actor) { … }`), `my-web/app/admin/shell.css` (`.staff-login`, `.login-*`; remove `.login-progress*`)

**Interfaces:**
- Consumes: `Scale` from Task 2.

- [ ] **Step 1:** Left pane: keep `<LoginIntroLogo />`; `h2` = "ติดตามงานซ่อมและสอบเทียบ ทุกขั้นในที่เดียว"; one `<p>` = "ทุกแผนกเห็นงานที่รอตัวเอง และส่งต่องานถึงกันได้ในระบบเดียว"; then `<Scale stage={3} animate label="ตัวอย่างสเกลขั้นตอนงานซ่อม 8 ขั้น" />`. Remove the two empty `<p>`s. Right pane, form, `action={login}`, both error messages: unchanged.
- [ ] **Step 2:** Left pane background ink, text white; scale titles readable on ink (use `#D5DDE4` for titles there).
- [ ] **Step 3:** Check: sign in fails → "ข้อมูลเข้าสู่ระบบไม่ถูกต้อง…" shows; sign in works; at 375px the panes stack and nothing scrolls sideways; with reduced motion the needle does not move. tsc, eslint, `npm test` pass.
- [ ] **Step 4: Commit** `feat(redesign): login page`.

### Task 5: Manager overview

**Files:**
- Modify: `my-web/app/admin/repairs/manager-overview.tsx`, `my-web/app/admin/page.tsx` (data line only: also call `readDashboard()` when `overview` is true)

**Interfaces:**
- Consumes: `ScaleSummary` (Task 2); `readDashboard` (`repairs/store.ts`); `buildDashboard`, `parseRange` (`repairs/dashboard-model.ts`).
- Produces: `ManagerOverview({ jobs, data, showAll }: { jobs: RepairJob[]; data: DashboardData; showAll: boolean })`.

- [ ] **Step 1:** In `page.tsx` change `dashboard ? readDashboard() : null` to load it when `dashboard || overview`, and pass `data` to `ManagerOverview`. Keep the `dashboardData ? <Dashboard…>` branch reached only when not overview (overview is checked first, as today).
- [ ] **Step 2:** Replace the "จำนวนใบงานตามสถานะ" list with "งานเปิดแยกตามขั้นตอน" = `<ScaleSummary rows={buildDashboard(jobs, data, "month").pipeline} />`. Keep the "งานเปิดที่เว้นช่วงอัปเดตนานที่สุด" table as the "ค้างนานสุด" list (same columns, same 10 rows).
- [ ] **Step 3:** Check as manager: the numbers on the bars add up to the open job count shown on the dashboard. tsc, eslint, `npm test` pass.
- [ ] **Step 4: Commit** `feat(redesign): overview stage summary`.

### Task 6: Stock, purchase and /track restyle

**Files:**
- Modify: `my-web/app/admin/stock/stock.css`, `my-web/app/admin/stock/pickers.css`, `my-web/app/admin/purchase/purchase.css` (everything except `.po-paper` and print rules), `my-web/app/track/track.css`

- [ ] **Step 1:** Stock/purchase: tabs (`.stock-tabs`) become an underline tab bar under the heading (current tab ink text + 3px ink underline, others muted); `.stock-pill` colours from teal/amber-soft/late tokens; numbers tabular. No `.tsx` changes needed — markup already has the tabs and table columns from spec 6.7.
- [ ] **Step 2:** `/track`: replace hard-coded colours (`#fff1e8`, `#8a3a06`, `#f7c3a0`, `--orange`, `--aqua`) with late-soft/late/rule and amber/teal tokens; current step dot amber, done dots teal; button radius 6px.
- [ ] **Step 3:** Check `/track` at 375px: no sideways scroll; wrong code shows the error box; `curl -sI http://localhost:3000/track` still shows `Referrer-Policy: no-referrer` and `X-Frame-Options: DENY`. Stock page: tabs, filters, table usable. tsc, eslint, `npm test` pass.
- [ ] **Step 4: Commit** `style(redesign): stock, purchase and track pages`.

### Task 7: Round A acceptance

- [ ] **Step 1:** `npm test`, `npx tsc --noEmit -p .`, `npx eslint` → all pass.
- [ ] **Step 2:** Run `web-design-guidelines` and `design:accessibility-review` on the sidebar, login, overview, stock and `/track`; fix contrast/focus findings.
- [ ] **Step 3:** Owner signs in as each department (cs, technician, sales, purchasing, delivery, finance, manager, owner) on a copy database and compares menus and buttons with `before-redesign`; prints quotation, PO, invoice, tracking slip and compares PDFs. (Owner's check; Claude prepares the list.)
- [ ] **Step 4:** With the owner's OK, merge `ui-redesign-a` into `main` (goes live through auto-sync).
