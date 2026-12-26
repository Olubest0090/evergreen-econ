-- Prot deposits are not recorded until the prot presses "Start recording now". Already run on Railway.
create or replace function public.econ_prot_recording_off()
returns trigger language plpgsql security definer as $fn$
begin
  insert into public.econ_settings (key, value)
  values ('prot_deposits_since_' || new.alliance_id, '{"at":"9999-01-01T00:00:00Z"}'::jsonb)
  on conflict (key) do update set value = excluded.value;
  return new;
end;
$fn$;
drop trigger if exists econ_prot_recording_off on public.econ_prots;
create trigger econ_prot_recording_off after insert on public.econ_prots
  for each row execute function public.econ_prot_recording_off();
