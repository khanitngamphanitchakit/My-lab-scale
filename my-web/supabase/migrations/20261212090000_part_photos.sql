set local search_path = mls_private, pg_catalog;

-- A photo of a stock part, taken by the technician who added a part that was not yet in the system.
create table part_photos (
  part_code text primary key references part_stock(code) on update cascade,
  image bytea not null,
  taken_by text not null,
  taken_at text not null
);

revoke all on part_photos from public, anon, authenticated, service_role;
