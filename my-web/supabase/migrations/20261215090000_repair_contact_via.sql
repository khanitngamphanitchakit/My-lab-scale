set local search_path = mls_private, pg_catalog;

-- For channel "อื่น ๆ": what the channel was (e.g. a dealer); detail stays the call-back contact.
alter table repair_contact_channels
  add column via text not null default '' check (length(via) <= 100);
