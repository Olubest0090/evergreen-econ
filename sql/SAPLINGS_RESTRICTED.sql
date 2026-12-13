-- Run this in the Supabase SQL editor once.
-- Adds restricted flag for saplings (no grant / warchest requests).

alter table econ_members
  add column if not exists restricted boolean not null default false;

comment on column econ_members.restricted is
  'True when member holds a sapling (restricted) Discord role; site access but no grant/warchest requests.';
