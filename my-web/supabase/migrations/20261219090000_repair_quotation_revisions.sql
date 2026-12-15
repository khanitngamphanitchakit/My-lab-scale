set local search_path = mls_private, pg_catalog;

-- Earlier versions of a job's quotation. repair_quotations keeps the current one; when a job with an approved
-- quotation needs more parts or cost, the approved version is copied here before the new one is prepared.
-- resume_status: while the customer decides, the status the job goes back to if they keep the earlier version.
create table repair_quotation_revisions (
  job_id integer not null references repair_jobs(id),
  revision integer not null check (revision >= 0),
  state text not null check (state in ('approved', 'declined')),
  contents text not null,
  reason text not null default '',
  resume_status text,
  saved_by text not null,
  saved_at text not null,
  primary key (job_id, revision)
);

revoke all on repair_quotation_revisions from public, anon, authenticated, service_role;
