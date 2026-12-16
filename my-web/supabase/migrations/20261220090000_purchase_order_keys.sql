set local search_path = mls_private, pg_catalog;

-- The purchase-order form sends a random key with each order. A resend after a lost answer carries the same key
-- and gets the order already saved instead of a second one. Orders saved before this have no key.
alter table purchase_orders add column request_key text unique;
