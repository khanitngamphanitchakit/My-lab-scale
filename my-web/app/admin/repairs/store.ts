import "server-only";
import { postgresUrl, database, usesPostgres } from "../../../lib/admin-db.mjs";
import { allowedChange, canRecordEstimate, canReportExtraCost, canReviseApproved, correctionTargets, quotationLocked, handoffAfter, waitingStatus, type Operator } from "./permissions";
import { approvedStatus, type ContactChannel, cancelledByCustomer, cancelledStatus, chargedStatus, deliveredStatus, dispatchStatus, deliveryNote, senderFrom, jobNumber, keptQuoteKind, noChargeStatus, partsAgainKind, partsStage, returnStage, stageOf, workflow } from "./model";
import { calculateQuote, emptyLine, newQuotation, quoteLabel, type Deposit, type Quotation, type QuoteRevision, type QuoteVersion } from "./quotation";
import { canDecideQuotation, canEditQuotation, canOpenJob, hasAccess, operatorName } from "./permissions";
import { refreshOperator } from "../accounts/staff";
import type { AppDatabase, AppTransaction } from "../../../lib/postgres.mjs";
import { analysisStatus, type Finding, type SavedFinding, type StockChoice } from "./findings";
import { jobTimings, type JobTiming } from "./dashboard-model";

async function upgradeSqliteParts(db: AppDatabase) {
  const tx = await db.transaction("write");
  try {
    const stock = await tx.execute("PRAGMA table_info(part_stock)");
    if (!stock.rows.some(row => row.name === "updated_at")) {
      await tx.execute("ALTER TABLE part_stock ADD COLUMN updated_at TEXT");
    }
    const requests = await tx.execute("PRAGMA table_info(part_requests)");
    if (!requests.rows.some(row => row.name === "part_name")) {
      await tx.execute("ALTER TABLE part_requests ADD COLUMN part_name TEXT");
      await tx.execute(`UPDATE part_requests SET part_name=COALESCE(
        (SELECT name FROM part_stock WHERE code=part_requests.part_code), part_code)`);
    }
    if (!requests.rows.some(row => row.name === "stock_at_request")) {
      await tx.execute("ALTER TABLE part_requests ADD COLUMN stock_at_request INTEGER CHECK (stock_at_request >= 0)");
    }
    // Inventory columns and tables (supabase/migrations/20261210090000_parts_inventory.sql).
    const stockColumns: [string, string][] = [
      ["brand","TEXT NOT NULL DEFAULT ''"], ["model","TEXT NOT NULL DEFAULT ''"], ["shelf","TEXT NOT NULL DEFAULT ''"],
      ["unit","TEXT NOT NULL DEFAULT 'ชิ้น'"], ["min_stock","INTEGER NOT NULL DEFAULT 0 CHECK (min_stock >= 0)"],
      ["unit_cost_satang","INTEGER CHECK (unit_cost_satang >= 0)"], ["source","TEXT NOT NULL DEFAULT ''"],
    ];
    for (const [name, type] of stockColumns) {
      if (!stock.rows.some(row => row.name === name)) await tx.execute(`ALTER TABLE part_stock ADD COLUMN ${name} ${type}`);
    }
    const requestColumns: [string, string][] = [
      ["status","TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','issued','rejected'))"],
      ["handled_by","TEXT"], ["handled_at","TEXT"],
    ];
    for (const [name, type] of requestColumns) {
      if (!requests.rows.some(row => row.name === name)) await tx.execute(`ALTER TABLE part_requests ADD COLUMN ${name} ${type}`);
    }
    await tx.execute(`CREATE TABLE IF NOT EXISTS part_movements (
      id INTEGER PRIMARY KEY, part_code TEXT NOT NULL REFERENCES part_stock(code),
      kind TEXT NOT NULL CHECK (kind IN ('receive','issue','adjust')), quantity INTEGER NOT NULL CHECK (quantity <> 0),
      serial TEXT NOT NULL DEFAULT '', moved_on TEXT NOT NULL DEFAULT '', handled_by TEXT NOT NULL DEFAULT '',
      party TEXT NOT NULL DEFAULT '', po_number TEXT NOT NULL DEFAULT '', sales TEXT NOT NULL DEFAULT '',
      job_id INTEGER REFERENCES repair_jobs(id), request_key TEXT REFERENCES part_requests(request_key), order_id INTEGER,
      note TEXT NOT NULL DEFAULT '', recorded_by TEXT NOT NULL, recorded_at TEXT NOT NULL)`);
    await tx.execute("CREATE INDEX IF NOT EXISTS part_movements_part ON part_movements(part_code, id)");
    await tx.execute("CREATE INDEX IF NOT EXISTS part_movements_serial ON part_movements(part_code, serial) WHERE serial <> ''");
    await tx.execute(`CREATE TABLE IF NOT EXISTS part_orders (
      id INTEGER PRIMARY KEY, part_code TEXT REFERENCES part_stock(code),
      part_name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL CHECK (quantity > 0), supplier TEXT NOT NULL DEFAULT '', po_number TEXT NOT NULL DEFAULT '',
      job_id INTEGER REFERENCES repair_jobs(id), note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('ordered','received','cancelled')),
      ordered_by TEXT NOT NULL, ordered_at TEXT NOT NULL, closed_by TEXT, closed_at TEXT)`);
    await tx.execute("CREATE INDEX IF NOT EXISTS part_orders_status ON part_orders(status, id)");
    await tx.execute(`CREATE TABLE IF NOT EXISTS purchase_orders (
      id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, issued_on TEXT NOT NULL, supplier TEXT NOT NULL,
      attn TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', fax TEXT NOT NULL DEFAULT '', reference TEXT NOT NULL DEFAULT '',
      delivery_days INTEGER NOT NULL CHECK (delivery_days BETWEEN 0 AND 365), credit_days INTEGER NOT NULL CHECK (credit_days BETWEEN 0 AND 365),
      discount_satang INTEGER NOT NULL DEFAULT 0 CHECK (discount_satang >= 0), note TEXT NOT NULL DEFAULT '',
      ordered_by TEXT NOT NULL, created_at TEXT NOT NULL)`);
    const orders = await tx.execute("PRAGMA table_info(purchase_orders)");
    if (!orders.rows.some(row => row.name === "request_key")) await tx.execute("ALTER TABLE purchase_orders ADD COLUMN request_key TEXT");
    await tx.execute("CREATE UNIQUE INDEX IF NOT EXISTS purchase_orders_key ON purchase_orders(request_key)");
    await tx.execute(`CREATE TABLE IF NOT EXISTS purchase_order_lines (
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id), position INTEGER NOT NULL CHECK (position >= 0),
      part_code TEXT NOT NULL REFERENCES part_stock(code), description TEXT NOT NULL, unit TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0), unit_price_satang INTEGER NOT NULL CHECK (unit_price_satang >= 0),
      discount_satang INTEGER NOT NULL DEFAULT 0 CHECK (discount_satang >= 0),
      status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','received','cancelled')),
      closed_by TEXT, closed_at TEXT, PRIMARY KEY (po_id, position))`);
    await tx.execute("CREATE INDEX IF NOT EXISTS purchase_order_lines_open ON purchase_order_lines(status, part_code)");
    await tx.execute(`CREATE TABLE IF NOT EXISTS part_photos (
      part_code TEXT PRIMARY KEY REFERENCES part_stock(code) ON UPDATE CASCADE, image BLOB NOT NULL,
      taken_by TEXT NOT NULL, taken_at TEXT NOT NULL)`);
    await tx.commit();
  } finally { await tx.close(); }
}

let initialization: Promise<unknown> | undefined;
export async function repairDatabase() {
  const db = database();
  if (postgresUrl()) return db;
  if (usesPostgres()) return db;
  initialization ??= db.batch([
    `CREATE TABLE IF NOT EXISTS repair_jobs (
      id INTEGER PRIMARY KEY, customer TEXT NOT NULL, equipment TEXT NOT NULL, serial TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_intake_changes (
      job_id INTEGER PRIMARY KEY REFERENCES repair_jobs(id), version INTEGER NOT NULL,
      deleted INTEGER NOT NULL, changed_by TEXT NOT NULL)`,
    `CREATE VIEW IF NOT EXISTS active_repair_jobs AS
      SELECT j.*, COALESCE(c.version,0) AS version FROM repair_jobs j
      LEFT JOIN repair_intake_changes c ON c.job_id=j.id WHERE COALESCE(c.deleted,0)=0`,
    `CREATE TABLE IF NOT EXISTS repair_updates (
      id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES repair_jobs(id),
      request_key TEXT NOT NULL UNIQUE, status TEXT NOT NULL, note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    "CREATE INDEX IF NOT EXISTS repair_updates_job ON repair_updates(job_id,id)",
    `CREATE TABLE IF NOT EXISTS repair_estimates (
      update_id INTEGER PRIMARY KEY REFERENCES repair_updates(id),
      amount_satang INTEGER NOT NULL CHECK (amount_satang >= 0))`,
    `CREATE TABLE IF NOT EXISTS repair_quotations (job_id INTEGER PRIMARY KEY REFERENCES repair_jobs(id),
      version INTEGER NOT NULL, contents TEXT NOT NULL)`,
    // Earlier quotation versions (supabase/migrations/20261219090000_repair_quotation_revisions.sql).
    `CREATE TABLE IF NOT EXISTS repair_quotation_revisions (
      job_id INTEGER NOT NULL REFERENCES repair_jobs(id), revision INTEGER NOT NULL CHECK (revision >= 0),
      state TEXT NOT NULL CHECK (state IN ('approved','declined')), contents TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
      resume_status TEXT, saved_by TEXT NOT NULL, saved_at TEXT NOT NULL, PRIMARY KEY (job_id, revision))`,
    `CREATE TABLE IF NOT EXISTS repair_actors (
      update_id INTEGER PRIMARY KEY REFERENCES repair_updates(id), username TEXT NOT NULL, roles TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_overrides (update_id INTEGER PRIMARY KEY REFERENCES repair_updates(id))`,
    `CREATE TABLE IF NOT EXISTS repair_photos (
      id INTEGER PRIMARY KEY, update_id INTEGER NOT NULL REFERENCES repair_updates(id), image BLOB NOT NULL)`,
    "CREATE INDEX IF NOT EXISTS repair_photos_update ON repair_photos(update_id)",
    `CREATE TABLE IF NOT EXISTS repair_references (
      update_id INTEGER PRIMARY KEY REFERENCES repair_updates(id), kind TEXT NOT NULL, reference TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_customer_updates (
      id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES repair_jobs(id),
      source_update INTEGER NOT NULL REFERENCES repair_updates(id),
      state TEXT NOT NULL CHECK(state IN ('draft','approved')), status TEXT NOT NULL,
      message TEXT NOT NULL, next_step TEXT NOT NULL, next_date TEXT NOT NULL,
      admin_id INTEGER NOT NULL REFERENCES admins(id),
      recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    "CREATE INDEX IF NOT EXISTS repair_customer_job ON repair_customer_updates(job_id,id)",
    `CREATE TABLE IF NOT EXISTS repair_customer_pictures (
      revision INTEGER NOT NULL REFERENCES repair_customer_updates(id),
      photo_id INTEGER NOT NULL REFERENCES repair_photos(id), PRIMARY KEY(revision,photo_id))`,
    `create table if not exists part_stock (
      code text primary key, name text not null,
      on_hand integer not null check (on_hand >= 0), updated_at text not null
    )`,
    `create table if not exists part_requests (
      request_key text primary key, job_id integer not null references repair_jobs(id),
      part_code text not null, part_name text not null, quantity integer not null check (quantity > 0),
      stock_at_request integer not null check (stock_at_request >= 0), requested_by text not null, requested_at text not null
    )`,
    `create index if not exists part_requests_job on part_requests(job_id, requested_at)`,
    `CREATE TABLE IF NOT EXISTS repair_findings (
      update_id INTEGER NOT NULL REFERENCES repair_updates(id), position INTEGER NOT NULL CHECK (position >= 0),
      job_id INTEGER NOT NULL REFERENCES repair_jobs(id), part_code TEXT, description TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0), PRIMARY KEY (update_id, position))`,
    `CREATE INDEX IF NOT EXISTS repair_findings_job ON repair_findings(job_id, update_id)`,
    `CREATE TABLE IF NOT EXISTS repair_deposits (
      job_id INTEGER PRIMARY KEY REFERENCES repair_jobs(id), update_id INTEGER NOT NULL REFERENCES repair_updates(id),
      amount_satang INTEGER NOT NULL CHECK (amount_satang > 0), method TEXT NOT NULL CHECK (method IN ('เงินสด','โอน')))`,
    `CREATE TABLE IF NOT EXISTS repair_invoices (
      job_id INTEGER PRIMARY KEY REFERENCES repair_jobs(id), update_id INTEGER NOT NULL REFERENCES repair_updates(id),
      number TEXT NOT NULL UNIQUE, issued_on TEXT NOT NULL, contents TEXT NOT NULL, total_satang INTEGER NOT NULL,
      issued_by TEXT NOT NULL, created_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_tax_customers (customer TEXT PRIMARY KEY, tax_id TEXT NOT NULL DEFAULT '',
      branch TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', customer_code TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_contact_channels (
      job_id INTEGER PRIMARY KEY REFERENCES repair_jobs(id), channel TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', via TEXT NOT NULL DEFAULT '')`,
    // Customer tracking (supabase/migrations/20261217090000_repair_tracking.sql). Older jobs get a code on first read.
    `CREATE TABLE IF NOT EXISTS repair_tracking_codes (
      job_id INTEGER PRIMARY KEY REFERENCES repair_jobs(id), code TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS repair_tracking_attempts (
      id INTEGER PRIMARY KEY, ip_hash TEXT NOT NULL, created_at TEXT NOT NULL)`,
    "CREATE INDEX IF NOT EXISTS repair_tracking_attempts_ip ON repair_tracking_attempts(ip_hash, created_at)",
    "CREATE INDEX IF NOT EXISTS repair_tracking_attempts_time ON repair_tracking_attempts(created_at)",
    `CREATE TABLE IF NOT EXISTS staff_login_attempts (
      id INTEGER PRIMARY KEY, ip_hash TEXT NOT NULL, created_at TEXT NOT NULL)`,
    "CREATE INDEX IF NOT EXISTS staff_login_attempts_ip ON staff_login_attempts(ip_hash, created_at)",
    "CREATE INDEX IF NOT EXISTS staff_login_attempts_time ON staff_login_attempts(created_at)",
  ], "write").then(() => upgradeSqliteParts(db)).catch(error => { initialization = undefined; throw error; });
  await initialization;
  return db;
}

export type RepairJob = { id: number; customer: string; equipment: string; serial: string; status: string; updated: string; latest: number; version: number; quotationStatus: string | null;
  /** Part requests the job may still send (one per approval, see partRoundsSql); read by listJobs only. */ partRounds?: number };
type Entry = { id: number; is_override: number; status: string; note: string; created_at: string; kind: string | null; reference: string | null; username: string | null; amount_satang: number | null };
type Photo = { id: number; update_id: number };
export type CustomerUpdate = {
  id: number; state: "draft" | "approved"; status: string; message: string;
  next_step: string; next_date: string; admin_id: number; recorded_at: string; photoIds: number[];
};

// Returning to intake or assessment starts a new approval cycle for the same job.
const quotationCycleStatuses = [
  ...workflow[0].options, ...workflow[1].options, waitingStatus(0), waitingStatus(1),
  "ตรวจสภาพภายนอกแล้ว", "กำลังตรวจอาการ",
];
export function jobSummaryQuery(id?: number) {
  const sql = `SELECT j.*, u.status, u.id AS latest, u.created_at AS updated,
    (SELECT q.status FROM repair_updates q WHERE q.job_id=j.id AND q.status IN (${quotationCycleStatuses.map(() => "?").join(",")})
     ORDER BY q.id DESC LIMIT 1) AS "quotationStatus"
    FROM active_repair_jobs j JOIN repair_updates u ON u.id=(SELECT MAX(id) FROM repair_updates WHERE job_id=j.id)`;
  return id === undefined ? {sql: sql + " ORDER BY u.id DESC", args: quotationCycleStatuses}
    : {sql: sql + " WHERE j.id=?", args: [...quotationCycleStatuses, id]};
}

// Approvals and free assessments of one job, each allowing one part request; keeping the earlier quotation allows none.
// A manager sending the job back to the parts step may allow one more (allowsPartsAgain), recorded at that moment.
export const partRoundsSql = (job: string) => `SELECT COUNT(*) FROM repair_updates u WHERE u.job_id=${job} AND ((u.status IN (?,?)
  AND NOT EXISTS (SELECT 1 FROM repair_references r WHERE r.update_id=u.id AND r.kind=?))
  OR EXISTS (SELECT 1 FROM repair_references r WHERE r.update_id=u.id AND r.kind=?))`;
export const partRoundsArgs = [approvedStatus, noChargeStatus, keptQuoteKind, partsAgainKind];

/** On a step back to the parts step: parts were issued, every request is answered and none is left to send. */
async function allowsPartsAgain(tx: AppTransaction, job: number) {
  const row = (await tx.execute({sql: `SELECT (${partRoundsSql("?")}) AS rounds,
      COUNT(DISTINCT CASE WHEN status<>'rejected' THEN requested_at END) AS sent,
      COUNT(CASE WHEN status='issued' THEN 1 END) AS issued, COUNT(CASE WHEN status='pending' THEN 1 END) AS pending
    FROM part_requests WHERE job_id=?`, args: [job, ...partRoundsArgs, job]})).rows[0];
  return Number(row.issued) > 0 && Number(row.pending) === 0 && Number(row.sent) >= Number(row.rounds);
}

export async function listJobs() {
  const db = await repairDatabase();
  const summary = jobSummaryQuery();
  // The same count requestParts checks: approvals minus the requests already sent (rejected ones do not count).
  return (await db.execute({sql: `SELECT s.*, (${partRoundsSql("s.id")}) -
      (SELECT COUNT(DISTINCT requested_at) FROM part_requests WHERE job_id=s.id AND status<>'rejected') AS "partRounds"
    FROM (${summary.sql}) s ORDER BY s.latest DESC`, args: [...partRoundsArgs, ...summary.args]})).rows.map(row => ({...row})) as unknown as RepairJob[];
}

export type Activity = { id: number; job_id: number; status: string; created_at: string; username: string | null; equipment: string; customer: string };
export type JobDates = { job_id: number; opened: string; decision: string | null; decided: string | null; closed: string | null };
export type HistoryEntry = { job_id: number; status: string; created_at: string };
export type DashboardData = { now: number; history: HistoryEntry[]; recent: Activity[]; dates: JobDates[]; quotes: { job_id: number; contents: string }[]; invoices: { job_id: number; total_satang: number }[] };

// Everything the dashboard reads, in one read transaction. Plain SQL works on SQLite and Postgres.
export async function readDashboard(): Promise<DashboardData> {
  const db = await repairDatabase();
  const [recent, dates, quotes, history] = await db.batch([
    {sql: `SELECT u.id,u.job_id,u.status,u.created_at,a.username,j.equipment,j.customer FROM repair_updates u
           JOIN active_repair_jobs j ON j.id=u.job_id LEFT JOIN repair_actors a ON a.update_id=u.id
           WHERE u.status NOT LIKE ? ORDER BY u.id DESC LIMIT 60`, args: ["รอเริ่มขั้นตอน%"]},
    {sql: `SELECT j.id AS job_id,
             (SELECT MIN(created_at) FROM repair_updates WHERE job_id=j.id) AS opened,
             (SELECT status FROM repair_updates WHERE job_id=j.id AND status IN (?,?) ORDER BY id DESC LIMIT 1) AS decision,
             (SELECT created_at FROM repair_updates WHERE job_id=j.id AND status IN (?,?) ORDER BY id DESC LIMIT 1) AS decided,
             (SELECT MAX(created_at) FROM repair_updates WHERE job_id=j.id AND status=?) AS closed
           FROM active_repair_jobs j`,
      args: [approvedStatus, cancelledStatus, approvedStatus, cancelledStatus, "ปิดงานแล้ว"]},
    {sql: "SELECT q.job_id,q.contents FROM repair_quotations q JOIN active_repair_jobs j ON j.id=q.job_id", args: []},
    {sql: `SELECT u.job_id,u.status,u.created_at FROM repair_updates u JOIN active_repair_jobs j ON j.id=u.job_id
           ORDER BY u.job_id,u.id`, args: []},
  ], "read");
  const plain = <T,>(rows: unknown[]) => rows.map(row => ({...(row as object)})) as T[];
  // Issued invoice totals; an empty list until the repair_invoices migration is applied.
  const invoices = await db.execute("SELECT i.job_id,i.total_satang FROM repair_invoices i JOIN active_repair_jobs j ON j.id=i.job_id")
    .then(result => plain<{ job_id: number; total_satang: number }>(result.rows), () => []);
  return { now: Date.now(), history: plain<HistoryEntry>(history.rows), recent: plain<Activity>(recent.rows), dates: plain<JobDates>(dates.rows),
    quotes: plain<{ job_id: number; contents: string }>(quotes.rows), invoices };
}

/** How long each open job has sat in its current stage; the history query is the dashboard's. */
export async function readTimings(jobs: RepairJob[]): Promise<Record<number, JobTiming>> {
  const { history, now } = await readStageHistory();
  return jobTimings(jobs, history, now);
}

/** Every update of the open jobs only (closed jobs need no timing), oldest first per job. */
export async function readStageHistory(): Promise<{ now: number; history: HistoryEntry[] }> {
  const db = await repairDatabase();
  const { rows } = await db.execute({ sql: `SELECT u.job_id,u.status,u.created_at FROM repair_updates u JOIN active_repair_jobs j ON j.id=u.job_id
           WHERE (SELECT l.status FROM repair_updates l WHERE l.job_id=j.id ORDER BY l.id DESC LIMIT 1) <> ?
           ORDER BY u.job_id,u.id`, args: ["ปิดงานแล้ว"] });
  return { now: Date.now(), history: rows.map(row => ({ job_id: Number(row.job_id), status: String(row.status), created_at: String(row.created_at) })) };
}

export async function readJob(id: number) {
  const db = await repairDatabase();
  // Each database call is several round trips, so the reads run side by side: three at a time, to leave connections for others.
  const [[jobs, entries, photos, customerUpdates, quotations, pictures], [findings, deposit], [contactChannel, quoteRevisions]] = await Promise.all([db.batch([
    jobSummaryQuery(id),
    {sql: `SELECT u.id,u.status,u.note,u.created_at,r.kind,r.reference,a.username,e.amount_satang,
           EXISTS (SELECT 1 FROM repair_overrides o WHERE o.update_id=u.id) AS is_override FROM repair_updates u
           LEFT JOIN repair_actors a ON a.update_id=u.id
           LEFT JOIN repair_estimates e ON e.update_id=u.id
           LEFT JOIN repair_references r ON r.update_id=u.id WHERE u.job_id=? ORDER BY u.id DESC`, args: [id]},
    {sql: `SELECT p.id,p.update_id FROM repair_photos p JOIN repair_updates u ON u.id=p.update_id
           WHERE u.job_id=? ORDER BY p.id`, args: [id]},
    {sql: "SELECT * FROM repair_customer_updates WHERE job_id=? ORDER BY id DESC", args: [id]},
    {sql:"SELECT version,contents FROM repair_quotations WHERE job_id=?", args:[id]},
    {sql: `SELECT p.revision,p.photo_id FROM repair_customer_pictures p
           JOIN repair_customer_updates c ON c.id=p.revision WHERE c.job_id=? ORDER BY p.photo_id`, args: [id]},
  ], "read"),
    (async () => [await readFindings(db, id), await readDeposit(db, id)] as const)(),
    (async () => [await readContactChannel(db, id), await readQuoteRevisions(db, id)] as const)(),
  ]);
  if (!jobs.rows.length) return null;
  const revisions = customerUpdates.rows.map(row => ({
    ...row, photoIds: pictures.rows.filter(picture => picture.revision === row.id).map(picture => Number(picture.photo_id))
  })) as unknown as CustomerUpdate[];
  const saved = quotations.rows[0];
  const quotation: QuoteVersion | null = saved ? {version:Number(saved.version), quote:JSON.parse(String(saved.contents))} : null;
  return { quotation, job: {...jobs.rows[0]} as unknown as RepairJob, entries: entries.rows as unknown as Entry[],
    photos: photos.rows as unknown as Photo[], revisions, findings, deposit, contactChannel, quoteRevisions };
}

let depositsWarned = false;
// Deposits are now part of the quotation; this table only holds those taken at check-in before 2026-12-23.
// Read on its own so a database without the table still opens jobs.
async function readDeposit(db: AppDatabase, job: number): Promise<Deposit | null> {
  try {
    const {rows} = await db.execute({sql:"SELECT amount_satang,method FROM repair_deposits WHERE job_id=?", args:[job]});
    return rows[0] ? {amount_satang:Number(rows[0].amount_satang), method:String(rows[0].method)} : null;
  } catch (error) {
    if (!depositsWarned) console.warn("repair_deposits is not readable; apply migration 20261213090000_repair_deposits.sql:", String(error));
    depositsWarned = true;
    return null;
  }
}

let revisionsFound = false;
/** Whether earlier quotation versions can be kept: false until the repair_quotation_revisions migration is applied. */
export async function quoteRevisionsReady() {
  if (revisionsFound) return true;
  try { await (await repairDatabase()).execute("SELECT 1 FROM repair_quotation_revisions WHERE 1=0"); return revisionsFound = true; }
  catch { return false; }
}

async function readQuoteRevisions(db: AppDatabase, job: number): Promise<QuoteRevision[]> {
  if (!await quoteRevisionsReady()) return [];
  const {rows} = await db.execute({sql:`SELECT revision,state,contents,reason,resume_status,saved_by,saved_at FROM repair_quotation_revisions
    WHERE job_id=? ORDER BY revision DESC`, args:[job]});
  return rows.map(row => ({revision:Number(row.revision), state:row.state === "declined" ? "declined" : "approved", reason:String(row.reason),
    resume:row.resume_status == null ? null : String(row.resume_status), savedBy:String(row.saved_by), savedAt:String(row.saved_at),
    quote:JSON.parse(String(row.contents)) as Quotation}));
}

let channelsWarned = false;
// Read on its own so a database without the repair_contact_channels table still opens jobs.
async function readContactChannel(db: AppDatabase, job: number): Promise<ContactChannel | null> {
  try {
    // The via column comes with a later migration; read without it until then.
    const {rows} = await db.execute({sql:"SELECT channel,detail,via FROM repair_contact_channels WHERE job_id=?", args:[job]})
      .catch(() => db.execute({sql:"SELECT channel,detail,'' AS via FROM repair_contact_channels WHERE job_id=?", args:[job]}));
    return rows[0] ? {channel:String(rows[0].channel), detail:String(rows[0].detail ?? ""), via:String(rows[0].via ?? "")} : null;
  } catch (error) {
    if (!channelsWarned) console.warn("repair_contact_channels is not readable; apply migration 20261214090000_repair_contact_channels.sql:", String(error));
    channelsWarned = true;
    return null;
  }
}

/** Whether the contact channel can be recorded: false until the repair_contact_channels migration is applied. */
export async function contactChannelsReady() {
  try { await (await repairDatabase()).execute("SELECT 1 FROM repair_contact_channels WHERE 1=0"); return true; }
  catch { return false; }
}

/** Whether the "อื่น ๆ" channel name has its own column: false until the repair_contact_via migration is applied. */
export async function contactViaReady() {
  try { await (await repairDatabase()).execute("SELECT via FROM repair_contact_channels WHERE 1=0"); return true; }
  catch { return false; }
}

let findingsWarned = false;
// Read on its own so a database without the repair_findings table still opens jobs.
async function readFindings(db: AppDatabase, job: number): Promise<SavedFinding[]> {
  try {
    const {rows} = await db.execute({sql:`SELECT update_id,position,part_code,description,quantity FROM repair_findings
      WHERE job_id=? ORDER BY update_id,position`, args:[job]});
    return rows.map(row => ({update_id:Number(row.update_id), position:Number(row.position),
      part_code:row.part_code == null ? null : String(row.part_code), description:String(row.description), quantity:Number(row.quantity)}));
  } catch (error) {
    if (!findingsWarned) console.warn("repair_findings is not readable; apply migration 20261210120000_repair_findings.sql:", String(error));
    findingsWarned = true;
    return [];
  }
}

/** Parts the technician can pick when listing what must be replaced. */
export async function readStockChoices(): Promise<StockChoice[]> {
  try {
    const {rows} = await (await repairDatabase()).execute("SELECT code,name,brand,model,on_hand FROM part_stock ORDER BY name,code");
    return rows.map(row => ({code:String(row.code), name:String(row.name), brand:String(row.brand ?? ""), model:String(row.model ?? ""), on_hand:Number(row.on_hand)}));
  } catch { return []; }
}

type ReviewInput = Pick<CustomerUpdate, "state" | "status" | "message" | "next_step" | "next_date" | "photoIds">;

export function jobQuotation({job, entries, quotation}: NonNullable<Awaited<ReturnType<typeof readJob>>>): QuoteVersion {
  if (quotation) return quotation;
  const estimate = entries.find(entry => entry.amount_satang !== null);
  return {version:0, quote:unsavedQuotation(job.id, job.customer, estimate && {note:estimate.note, satang:Number(estimate.amount_satang)})};
}

const today = () => new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Bangkok"}).format(new Date());

/** The quotation of a job that never saved one: its estimate, if any, as the one line. */
function unsavedQuotation(job: number, customer: string, estimate?: {note: string; satang: number}) {
  const quote = newQuotation(customer,"QT-"+jobNumber(job),today());
  if (estimate) quote.lines.push({...emptyLine(), description:estimate.note, price:(estimate.satang / 100).toFixed(2), vatEnabled:true});
  return quote;
}

export async function saveCustomerReview(job: number, source: number, version: number, input: ReviewInput) {
  const db = await repairDatabase();
  const tx = await db.transaction("write");
  try {
    const check = await tx.execute({
      sql: `SELECT (SELECT MAX(id) FROM repair_updates WHERE job_id=?) AS source,
                   (SELECT COALESCE(MAX(id),0) FROM repair_customer_updates WHERE job_id=?) AS version
            FROM active_repair_jobs WHERE id=?`,
      args: [job, job, job],
    });
    if (check.rows[0]?.source !== source || check.rows[0].version !== version) {
      return "ข้อมูลใบงานเปลี่ยนแล้ว กรุณาโหลดหน้าล่าสุดก่อนบันทึกอีกครั้ง";
    }
    const revision = await tx.execute({
      sql: `INSERT INTO repair_customer_updates(job_id,source_update,state,status,message,next_step,next_date,admin_id)
            VALUES (?,?,?,?,?,?,?,1) RETURNING id`,
      args: [job,source,input.state,input.status,input.message,input.next_step,input.next_date],
    });
    for (const id of input.photoIds) {
      const attached = await tx.execute({
        sql: `INSERT INTO repair_customer_pictures(revision,photo_id) SELECT CAST(? AS INTEGER),p.id FROM repair_photos p
              JOIN repair_updates u ON u.id=p.update_id WHERE p.id=? AND u.job_id=?`,
        args: [Number(revision.rows[0].id),id,job],
      });
      if (!attached.rowsAffected) return "ไม่พบรูปที่เลือกในใบงานนี้";
    }
    await tx.commit();
    return null;
  } finally { await await tx.close(); }
}

export async function readPhoto(id: number, actor: Operator) {
  const db = await repairDatabase();
  const result = await db.execute({sql: `SELECT p.image,(SELECT status FROM repair_updates WHERE job_id=u.job_id ORDER BY id DESC LIMIT 1) AS status
    FROM repair_photos p JOIN repair_updates u ON u.id=p.update_id
    JOIN active_repair_jobs j ON j.id=u.job_id WHERE p.id=?`, args: [id]});
  return result.rows[0] && canOpenJob(actor,String(result.rows[0].status)) ? result.rows[0].image as ArrayBuffer : undefined;
}

type RepairInput = { job: number; latest: number; customer: string; equipment: string; serial: string;
  status: string; note: string; key: string; photos: Buffer[]; kind: string; reference: string; estimateSatang?: number | null;
  quotation?: QuoteVersion | null; decisionVersion?: number; contact?: Pick<Quotation,"recipient"|"department"|"address"|"phone"|"email">;
  findings?: Finding[]; contactChannel?: ContactChannel | null;
  /** The customer turned down the extra cost: approve the earlier quotation again and go on from where the job was. */
  keepEarlier?: boolean };

async function writeQuote(tx: AppTransaction, job: number, {version, quote}: QuoteVersion, author: string) {
  if (version === 0) {
    quote = {...quote};
    delete quote.revision;
    const result = await tx.execute({sql:`INSERT INTO repair_quotations(contents,job_id,version)
      SELECT ?,id,1 FROM active_repair_jobs WHERE id=? ON CONFLICT(job_id) DO NOTHING`,args:[JSON.stringify({...quote, author}),job]});
    return result.rowsAffected === 1;
  }
  // The person who first saved the quotation stays its author.
  const saved = await tx.execute({sql:"SELECT contents FROM repair_quotations WHERE job_id=? AND version=?",args:[job,version]});
  if (!saved.rows.length) return false;
  const previous = JSON.parse(String(saved.rows[0].contents)) as Quotation;
  const keep = typeof previous.author === "string" && previous.author.trim() ? previous.author : author;
  // Which revision this is belongs to the server, and every revision keeps the original number.
  quote = {...quote, revision:previous.revision, number:previous.revision ? previous.number : quote.number};
  const result = await tx.execute({sql:`UPDATE repair_quotations SET contents=?, version=version+1
      WHERE job_id=? AND version=? AND job_id IN (SELECT id FROM active_repair_jobs)`,args:[JSON.stringify({...quote, author:keep}),job,version]});
  return result.rowsAffected === 1;
}

/** Copies the approved quotation to the earlier versions and turns the current one into the next revision, with the same lines. */
async function startRevision(tx: AppTransaction, job: number, author: string, reason: string, resume: string | null) {
  const read = async () => (await tx.execute({sql:"SELECT version,contents FROM repair_quotations WHERE job_id=?",args:[job]})).rows[0];
  let row = await read();
  if (!row) {
    const customer = String((await tx.execute({sql:"SELECT customer FROM repair_jobs WHERE id=?",args:[job]})).rows[0].customer);
    const estimate = (await tx.execute({sql:`SELECT u.note,e.amount_satang FROM repair_estimates e JOIN repair_updates u ON u.id=e.update_id
      WHERE u.job_id=? ORDER BY u.id DESC LIMIT 1`,args:[job]})).rows[0];
    const quote = unsavedQuotation(job, customer, estimate && {note:String(estimate.note), satang:Number(estimate.amount_satang)});
    if (!await writeQuote(tx,job,{version:0,quote},author)) return false;
    row = await read();
  }
  const quote = JSON.parse(String(row.contents)) as Quotation;
  await keepRevision(tx, job, quote, "approved", reason, resume, author);
  const last = Number((await tx.execute({sql:"SELECT MAX(revision) AS n FROM repair_quotation_revisions WHERE job_id=?",args:[job]})).rows[0].n);
  const next: Quotation = {...quote, revision:last + 1, date:today()};
  const result = await tx.execute({sql:"UPDATE repair_quotations SET contents=?, version=version+1 WHERE job_id=? AND version=?",
    args:[JSON.stringify(next),job,Number(row.version)]});
  return result.rowsAffected === 1;
}

async function keepRevision(tx: AppTransaction, job: number, quote: Quotation, state: QuoteRevision["state"], reason: string, resume: string | null, author: string) {
  await tx.execute({sql:`INSERT INTO repair_quotation_revisions(job_id,revision,state,contents,reason,resume_status,saved_by,saved_at) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(job_id,revision) DO UPDATE SET state=excluded.state,contents=excluded.contents,reason=excluded.reason,
      resume_status=excluded.resume_status,saved_by=excluded.saved_by,saved_at=excluded.saved_at`,
    args:[job, quote.revision ?? 0, state, JSON.stringify(quote), reason, resume, author, new Date().toISOString()]});
}

/** Puts the approved quotation back after the customer turned the revision down. Returns where the job goes on, or null when there is none. */
async function restoreEarlier(tx: AppTransaction, job: number, author: string) {
  const earlier = (await tx.execute({sql:`SELECT contents,reason,resume_status,saved_at FROM repair_quotation_revisions
    WHERE job_id=? AND resume_status IS NOT NULL`,args:[job]})).rows[0];
  const current = (await tx.execute({sql:"SELECT contents FROM repair_quotations WHERE job_id=?",args:[job]})).rows[0];
  if (!earlier || !current) return null;
  await keepRevision(tx, job, JSON.parse(String(current.contents)) as Quotation, "declined", String(earlier.reason), null, author);
  await tx.execute({sql:"UPDATE repair_quotations SET contents=?, version=version+1 WHERE job_id=?",args:[String(earlier.contents),job]});
  return {status:String(earlier.resume_status), since:String(earlier.saved_at), label:quoteLabel(JSON.parse(String(earlier.contents)) as Quotation)};
}

const lockedQuoteText = "ลูกค้าอนุมัติใบเสนอราคานี้แล้ว แก้ไขโดยตรงไม่ได้ ให้กด “พบอะไหล่/ค่าใช้จ่ายเพิ่ม” ในใบงานเพื่อออกฉบับแก้ไขให้ลูกค้ายืนยันใหม่";

export async function saveQuotation(actor: Operator, job: number, data: QuoteVersion) {
  const tx = await (await repairDatabase()).transaction("write");
  try {
    const active = await refreshOperator(tx,actor);
    const current = (await tx.execute(jobSummaryQuery(job))).rows[0];
    if (!active || !canEditQuotation(active) || !canOpenJob(active,String(current?.status))) return "บัญชีนี้ไม่มีสิทธิ์แก้ไขใบเสนอราคา";
    if (quotationLocked(current?.quotationStatus == null ? null : String(current.quotationStatus))) return lockedQuoteText;
    if (!await writeQuote(tx,job,data,operatorName(active))) return "ใบเสนอราคามีการเปลี่ยนแปลง กรุณาโหลดข้อมูลล่าสุด";
    await tx.commit();
    return null;
  } finally { await await tx.close(); }
}

type IntakeFields = Pick<RepairInput, "customer" | "equipment" | "serial" | "note" | "reference">;

export async function changeIntake(actor: Operator, job: number, latest: number, version: number, edit: IntakeFields | null) {
  const db = await repairDatabase();
  const tx = await db.transaction("write");
  try {
    const {rows} = await tx.execute({sql: `SELECT j.version, u.id AS first_id,
        (SELECT MAX(id) FROM repair_updates WHERE job_id=j.id) AS latest,
        (SELECT status FROM repair_updates WHERE job_id=j.id ORDER BY id DESC LIMIT 1) AS status
      FROM active_repair_jobs j JOIN repair_updates u ON u.job_id=j.id
      WHERE j.id=? ORDER BY u.id LIMIT 1`, args:[job]});
    const row = rows[0];
    if (!row) return "ไม่พบใบงานนี้";
    const active = await refreshOperator(tx,actor);
    if (!active || !canOpenJob(active,String(row.status)) || !hasAccess(active,edit ? "editIntake" : "deleteJob")) return "บัญชีนี้ไม่มีสิทธิ์แก้ไขหรือลบใบงานนี้";
    if (row.version !== version || row.latest !== latest) return "ใบงานมีการเปลี่ยนแปลง กรุณาโหลดข้อมูลล่าสุดก่อนลองอีกครั้ง";
    if (edit) {
      await tx.execute({sql:"UPDATE repair_jobs SET customer=?,equipment=?,serial=? WHERE id=?", args:[edit.customer,edit.equipment,edit.serial,job]});
      await tx.execute({sql:"UPDATE repair_updates SET note=? WHERE id=?", args:[edit.note,row.first_id]});
      if (edit.reference) {
        await tx.execute({sql:`INSERT INTO repair_references(update_id,kind,reference) VALUES (?,?,?)
          ON CONFLICT(update_id) DO UPDATE SET reference=excluded.reference`, args:[row.first_id,workflow[0].records[0],edit.reference]});
      } else {
        await tx.execute({sql:"DELETE FROM repair_references WHERE update_id=?", args:[row.first_id]});
      }
    }
    await tx.execute({sql:`INSERT INTO repair_intake_changes(job_id,version,deleted,changed_by) VALUES (?,?,?,?)
      ON CONFLICT(job_id) DO UPDATE SET version=excluded.version,deleted=excluded.deleted,changed_by=excluded.changed_by`,
      args:[job,version+1,edit ? 0 : 1,actor.username]});
    // A deleted job no longer needs its parts: close its open requests so purchasing does not wait on them.
    if (!edit) await tx.execute({sql:`UPDATE part_requests SET status='rejected', handled_by=?, handled_at=?
      WHERE job_id=? AND COALESCE(status,'pending')='pending'`, args:["ใบงานถูกลบ", new Date().toISOString(), job]});
    await tx.commit();
    return null;
  } finally { await await tx.close(); }
}

export async function saveRepair(input: RepairInput, actor: Operator, handoff: boolean, correction: boolean) {
  const db = await repairDatabase();
  const keepsRevisions = await quoteRevisionsReady();
  const tx = await db.transaction("write");
  try {
    const active = await refreshOperator(tx,actor);
    if (!active) return "forbidden";
    actor = active;
    const seen = await tx.execute({sql: `SELECT j.id FROM repair_updates u LEFT JOIN active_repair_jobs j ON j.id=u.job_id
      WHERE u.request_key=?`, args: [input.key]});
    if (seen.rows.length) return seen.rows[0].id === null ? null : Number(seen.rows[0].id);
    let jobId = input.job;
    let current: string | null = null;
    if (jobId) {
      const result = await tx.execute({sql: `SELECT u.id,u.status FROM repair_updates u JOIN active_repair_jobs j ON j.id=u.job_id
        WHERE j.id=? ORDER BY u.id DESC LIMIT 1`, args: [jobId]});
      if (result.rows[0]?.id !== input.latest) return null;
      current = String(result.rows[0].status);
    }
    if (current && !canOpenJob(actor,current)) return "forbidden";
    const summary = current ? (await tx.execute(jobSummaryQuery(jobId))).rows[0] : undefined;
    const quotationStatus = typeof summary?.quotationStatus === "string" ? summary.quotationStatus : null;
    if (input.keepEarlier && (!keepsRevisions || !current || correction || input.quotation || input.status !== approvedStatus ||
        !canDecideQuotation(actor,current))) return "forbidden";
    if (input.decisionVersion !== undefined) {
      if (!current || !canDecideQuotation(actor,current) || ![approvedStatus,cancelledStatus].includes(input.status)) return "forbidden";
      const saved = await tx.execute({sql:"SELECT version FROM repair_quotations WHERE job_id=?",args:[jobId]});
      if (Number(saved.rows[0]?.version ?? 0) !== input.decisionVersion) return null;
    }
    const approved = !correction && input.status === approvedStatus;
    const sendNext = handoff || approved;
    if (sendNext && !hasAccess(actor,"handoff") || input.photos.length && !hasAccess(actor,"photos")) return "forbidden";
    if (current && !correction && input.status !== "ออกใบแจ้งหนี้แล้ว" && !hasAccess(actor,"updateJob")) return "forbidden";
    if (input.status === dispatchStatus && (!current || stageOf(current) !== workflow[returnStage] || !hasAccess(actor, "handoff"))) return "forbidden";
    let note = input.note;
    if (input.status === deliveredStatus) {
      if (current === dispatchStatus && !note) {
        const verb = quotationStatus === cancelledStatus ? "ส่งคืนเครื่อง" : "ส่งมอบเครื่อง";
        note = deliveryNote(verb, "self", operatorName(actor), "");
      }
      // Company deliveries must carry the sender and go through dispatch, including saves from older clients.
      const companyDelivery = senderFrom(note) !== null;
      if (companyDelivery !== (current === dispatchStatus)) return "forbidden";
    }
    const cancelled = !correction && input.status === cancelledStatus;
    const noCharge = !correction && input.status === noChargeStatus;
    const nextStage = cancelled ? returnStage : approved || noCharge ? partsStage : handoffAfter.indexOf(input.status) + 1;
    if (input.estimateSatang != null && (correction || !current || !canRecordEstimate(actor,current,input.status))) return "forbidden";
    let revising = false;
    if (correction) {
      if (!hasAccess(actor,"rollback") || !current || handoff || !input.note.trim() ||
          !correctionTargets(current, quotationStatus).includes(input.status)) return "forbidden";
    } else if (current && input.status === chargedStatus && stageOf(current) !== workflow[1]) {
      // "พบค่าใช้จ่ายเพิ่ม": a free job sent back to quotation from the parts or repair stage,
      // or an approved one whose quotation must be revised.
      revising = canReviseApproved(actor, current, quotationStatus);
      if (handoff || (!revising && !canReportExtraCost(actor, current, quotationStatus))) return "forbidden";
      if (revising && (!keepsRevisions || input.quotation || !input.note.trim())) return "forbidden";
    } else if (!allowedChange(actor,current,input.status) || (handoff && !nextStage)) return "forbidden";
    // Parts to replace belong only to the technician's analysis.
    if (input.findings?.length && (correction || !current || input.status !== analysisStatus)) return "forbidden";
    if (!jobId) {
      const result = await tx.execute({sql: "INSERT INTO repair_jobs(customer,equipment,serial) VALUES (?,?,?) RETURNING id",
        args: [input.customer, input.equipment, input.serial]});
      jobId = Number(result.rows[0].id);
      if (input.contact && Object.values(input.contact).some(Boolean)) {
        const date = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Bangkok"}).format(new Date());
        const quote = {...newQuotation(input.customer,"QT-"+jobNumber(jobId),date), ...input.contact};
        await writeQuote(tx,jobId,{version:0,quote},"");
      }
    }
    if (input.quotation) {
      if (!current || correction || !canEditQuotation(actor) || quotationLocked(quotationStatus)) return "forbidden";
      if (!await writeQuote(tx,jobId,input.quotation,operatorName(actor))) return null;
    }
    const author = operatorName(actor);
    const reopened = correction && quotationLocked(quotationStatus) && [waitingStatus(0), waitingStatus(1)].includes(input.status);
    const earlier = input.keepEarlier ? await restoreEarlier(tx,jobId,author) : null;
    if (input.keepEarlier && !earlier) return "forbidden";
    // Any other answer, or a manager's correction, settles the revision the customer was deciding on.
    if (keepsRevisions && (approved || cancelled || correction)) {
      await tx.execute({sql:"UPDATE repair_quotation_revisions SET resume_status=NULL WHERE job_id=? AND resume_status IS NOT NULL",args:[jobId]});
    }
    // Going back before the approval opens the quotation for editing, so the approved version is kept first.
    if ((revising || (reopened && keepsRevisions)) && !await startRevision(tx,jobId,author,input.note.trim(),revising ? current : null)) return null;
    // The customer can only confirm a quotation that lists something; otherwise the bill would have no items.
    // Older jobs without a quotation were priced by an estimate, which jobQuotation turns into its one line.
    if (approved) {
      const saved = (await tx.execute({sql:"SELECT contents FROM repair_quotations WHERE job_id=?",args:[jobId]})).rows[0];
      const priced = saved ? (JSON.parse(String(saved.contents)) as Quotation).lines.length > 0
        : (await tx.execute({sql:"SELECT 1 FROM repair_estimates e JOIN repair_updates u ON u.id=e.update_id WHERE u.job_id=? LIMIT 1",args:[jobId]})).rows.length > 0;
      if (!priced) return "emptyQuote";
    }
    const entry = await tx.execute({sql: "INSERT INTO repair_updates(job_id,request_key,status,note) VALUES (?,?,?,?) RETURNING id",
      args: [jobId, input.key, input.status, note]});
    const entryId = Number(entry.rows[0].id);
    // The contact channel is chosen only at check-in.
    if (input.contactChannel) {
      if (current) return "forbidden";
      const {channel, detail, via} = input.contactChannel;
      await tx.execute(via ? {sql:"INSERT INTO repair_contact_channels(job_id,channel,detail,via) VALUES (?,?,?,?)", args:[jobId, channel, detail, via]}
        : {sql:"INSERT INTO repair_contact_channels(job_id,channel,detail) VALUES (?,?,?)", args:[jobId, channel, detail]});
    }
    let estimateSatang = input.estimateSatang;
    if (estimateSatang == null && !noCharge && !revising && current && !correction && canRecordEstimate(actor,current,input.status)) {
      let quote = input.quotation?.quote;
      if (!quote) {
        const result = await tx.execute({sql:"SELECT contents FROM repair_quotations WHERE job_id=?", args:[jobId]});
        if (result.rows.length) quote = JSON.parse(String(result.rows[0].contents)) as Quotation;
      }
      if (quote?.lines.length) estimateSatang = calculateQuote(quote)?.base;
    }
    if (estimateSatang != null) {
      await tx.execute({sql: "INSERT INTO repair_estimates(update_id,amount_satang) VALUES (?,?)",
        args: [entryId, estimateSatang]});
    }
    if (correction) await tx.execute({sql: "INSERT INTO repair_overrides(update_id) VALUES (?)", args: [entryId]});
    const auditSql = "INSERT INTO repair_actors(update_id,username,roles) VALUES (?,?,?)";
    const roles = JSON.stringify(actor.owner ? ["admin"] : actor.roles);
    await tx.execute({sql:auditSql,args:[entryId,actor.username,roles]});
    const partsAgain = correction && input.status === waitingStatus(partsStage) && await allowsPartsAgain(tx,jobId);
    if (earlier || partsAgain || input.reference) {
      await tx.execute({sql: "INSERT INTO repair_references(update_id,kind,reference) VALUES (?,?,?)",
        args: [entryId, ...(earlier ? [keptQuoteKind, earlier.label.slice(0,200)] : partsAgain ? [partsAgainKind, "ช่างส่งคำขอเบิกได้อีก 1 ครั้ง"]
          : [input.kind, input.reference])]});
    }
    for (const image of input.photos) {
      await tx.execute({sql: "INSERT INTO repair_photos(update_id,image) VALUES (?,?)", args: [entryId,image]});
    }
    if (input.findings?.length) {
      for (const [position, item] of input.findings.entries()) {
        await tx.execute({sql:`INSERT INTO repair_findings(update_id,position,job_id,part_code,description,quantity) VALUES (?,?,?,?,?,?)`,
          args:[entryId, position, jobId, item.part_code, item.description, item.quantity]});
      }
    }
    if (sendNext || cancelled || noCharge || nextStage === 1) {
      const handoffNote = earlier ? "ลูกค้าไม่รับส่วนที่เพิ่ม ทำงานต่อจากขั้นเดิมตามใบเสนอราคา " + earlier.label
        : nextStage === 1 ? "ส่งงานให้ช่างเทคนิคตรวจอาการ"
        : cancelled ? "ลูกค้ายกเลิกการซ่อม ส่งให้ " + workflow[nextStage].role + " ส่งคืนเครื่อง แล้วจึงออกบิลค่าตรวจเช็ค"
        : noCharge ? "ไม่มีค่าใช้จ่าย ไม่ต้องออกใบเสนอราคา ส่งให้ " + workflow[nextStage].role
        : "ส่งงานให้ " + workflow[nextStage].role;
      const next = await tx.execute({sql:"INSERT INTO repair_updates(job_id,request_key,status,note) VALUES (?,?,?,?) RETURNING id",
        args:[jobId,input.key + ":next",earlier?.status ?? waitingStatus(nextStage),handoffNote]});
      await tx.execute({sql:auditSql,args:[Number(next.rows[0].id),actor.username,roles]});
    }
    // Parts still waiting to be issued are not needed any more; purchasing must not go on with them.
    if (cancelled) await tx.execute({sql:`UPDATE part_requests SET status='rejected', handled_by=?, handled_at=?
      WHERE job_id=? AND COALESCE(status,'pending')='pending'`, args:[cancelledByCustomer, new Date().toISOString(), jobId]});
    // Purchasing may have issued the last part while the customer was deciding: then the job is the technician's again.
    if (earlier) {
      const issued = await tx.execute({sql:"SELECT 1 FROM part_requests WHERE job_id=? AND status='issued' AND handled_at>=? LIMIT 1", args:[jobId, earlier.since]});
      if (issued.rows.length) await (await import("./parts-store")).returnJobWhenPartsIssued(tx,actor,jobId);
    }
    await tx.commit();
    return jobId;
  } finally {
    await await tx.close();
  }
}
