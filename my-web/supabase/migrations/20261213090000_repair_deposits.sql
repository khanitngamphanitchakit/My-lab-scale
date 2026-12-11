set local search_path = mls_private, pg_catalog;

-- Deposit for the inspection fee, taken at check-in (one per job). Finance deducts it when billing.
create table repair_deposits (
  job_id integer primary key references repair_jobs(id),
  update_id integer not null references repair_updates(id),
  amount_satang bigint not null check (amount_satang > 0),
  method text not null check (method in ('เงินสด', 'โอน'))
);

revoke all on repair_deposits from public, anon, authenticated, service_role;
