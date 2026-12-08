set local search_path = mls_private, pg_catalog;

create table part_stock (
  code text primary key, name text not null,
  on_hand integer not null check (on_hand >= 0), updated_at text not null
);
create table part_requests (
  request_key text primary key, job_id integer not null references repair_jobs(id),
  part_code text not null, part_name text not null, quantity integer not null check (quantity > 0),
  stock_at_request integer not null check (stock_at_request >= 0), requested_by text not null, requested_at text not null
);
create index part_requests_job on part_requests(job_id, requested_at);

revoke all on part_stock, part_requests from public, anon, authenticated, service_role;
