-- Run once if PROTS.sql already applied without prot_gov.
alter table public.econ_members add column if not exists prot_gov boolean not null default false;
create index if not exists econ_members_alliance_idx on public.econ_members (alliance_id);
notify pgrst, 'reload schema';
