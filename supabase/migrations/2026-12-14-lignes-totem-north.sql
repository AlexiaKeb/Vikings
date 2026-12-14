-- Autorise les collections Totem et North dans les designs du Studio.
alter table public.custom_designs drop constraint if exists custom_designs_line_check;
alter table public.custom_designs add constraint custom_designs_line_check
  check (line in ('totem', 'clan', 'north', 'heritage', 'humour'));
