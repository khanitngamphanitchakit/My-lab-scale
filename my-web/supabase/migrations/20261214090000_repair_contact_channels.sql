set local search_path = mls_private, pg_catalog;

-- How the customer first contacted the company about this job, chosen at check-in (one per job).
create table repair_contact_channels (
  job_id integer primary key references repair_jobs(id),
  channel text not null check (channel in ('โทรศัพท์', 'อีเมล', 'LINE', 'Facebook', 'มาที่บริษัท', 'อื่น ๆ')),
  -- Phone number, email, LINE ID, Facebook name or link, a walk-in's call-back contact, or what "อื่น ๆ" means.
  detail text not null default '' check (length(detail) <= 200)
);

revoke all on repair_contact_channels from public, anon, authenticated, service_role;
