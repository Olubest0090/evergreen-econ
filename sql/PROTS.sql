-- Prot program, part 1. Safe to run more than once.
create table if not exists public.econ_prots (
  alliance_id bigint primary key check (alliance_id > 0),
  name text not null,
  added_by text not null,
  created_at timestamptz not null default now()
);
alter table public.econ_prots enable row level security;

-- null = Evergreen. Used once prot login is added.
alter table public.econ_members add column if not exists alliance_id bigint;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.econ_prots to service_role;
  end if;
end $$;
notify pgrst, 'reload schema';
