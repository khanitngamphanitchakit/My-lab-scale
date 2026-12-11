set local search_path = mls_private, pg_catalog;

-- Delivery order / invoice / tax invoice, one per repair job. Numbers IV{BE yy}-{mm}{4 digits}, never reused.
create table repair_invoices (
  job_id integer primary key references repair_jobs(id),
  update_id integer not null references repair_updates(id),
  number text not null unique check (number ~ '^IV[0-9]{2}-(0[1-9]|1[0-2])[0-9]{4}$'),
  issued_on text not null,
  contents text not null,
  total_satang bigint not null check (total_satang >= 0),
  issued_by text not null,
  created_at text not null
);

-- Tax details last used for a customer name, filled in again on that customer's next invoice.
create table repair_tax_customers (
  customer text primary key,
  tax_id text not null default '',
  branch text not null default '',
  address text not null default '',
  customer_code text not null default '',
  updated_at text not null
);

revoke all on repair_invoices, repair_tax_customers from public, anon, authenticated, service_role;
