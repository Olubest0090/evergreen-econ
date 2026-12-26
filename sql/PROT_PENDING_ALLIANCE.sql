-- A deposit held from a prot bank can only be claimed by a member of that prot
alter table public.econ_pending_deposits add column if not exists alliance_id bigint;

create or replace function public.econ_claim_pending()
returns integer
language plpgsql
security definer
as $$
declare
  r record;
  n int := 0;
  mem_id uuid;
begin
  for r in
    select p.*
    from public.econ_pending_deposits p
    where p.claimed_at is null
  loop
    select m.id into mem_id
    from public.econ_members m
    where m.nation_id = r.nation_id and m.status = 'active'
      and (r.alliance_id is null or m.alliance_id = r.alliance_id)
    limit 1;
    if mem_id is null then
      continue;
    end if;
    perform public.econ_credit_deposit(mem_id, r.resource, r.amount, r.bankrec_id, r.note);
    update public.econ_pending_deposits
      set claimed_at = now(), claimed_member_id = mem_id
      where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

notify pgrst, 'reload schema';
