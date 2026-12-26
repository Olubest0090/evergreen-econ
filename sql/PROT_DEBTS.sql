-- Prot loans/grants from Evergreen. Already run on Railway. Safe to run more than once.
create table if not exists public.econ_prot_debts (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null unique,
  alliance_id bigint not null,
  kind        text not null check (kind in ('loan','grant')),
  amounts     jsonb not null,
  status      text not null default 'open' check (status in ('open','collected','waived')),
  created_by  text not null,
  created_at  timestamptz not null default now(),
  closed_by   text,
  closed_at   timestamptz
);
create index if not exists econ_prot_debts_alliance_idx on public.econ_prot_debts (alliance_id);
alter table public.econ_prot_debts enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.econ_prot_debts to service_role;
  end if;
end $$;
notify pgrst, 'reload schema';
