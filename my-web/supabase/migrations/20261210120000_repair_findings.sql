set local search_path = mls_private, pg_catalog;

-- Parts the technician says must be replaced, recorded with the "วิเคราะห์อาการแล้ว" update.
-- Sales turns these into quotation lines. part_code is set when the item was picked from part_stock.
create table repair_findings (
  update_id integer not null references repair_updates(id),
  position integer not null check (position >= 0),
  job_id integer not null references repair_jobs(id),
  part_code text, description text not null, quantity integer not null check (quantity > 0),
  primary key (update_id, position)
);
create index repair_findings_job on repair_findings(job_id, update_id);

revoke all on repair_findings from public, anon, authenticated, service_role;
