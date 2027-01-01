-- Coffeegeny : l'empreinte du bruit de la pompe (quelques nombres, jamais de son) gardée sur le compte, une par poste
-- et par appareil. Chacun ne voit que les siennes, même dans un foyer partagé. Ré-exécutable.
create table if not exists public.pump_prints (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  setup_id uuid not null references public.setups (id) on delete cascade,
  device uuid not null,
  kind text not null check (kind in ('phone', 'tablet', 'computer')),
  print jsonb not null check (jsonb_typeof(print) = 'object' and length(print::text) <= 3000),
  updated_at timestamptz not null default now(),
  primary key (user_id, setup_id, device)
);
create index if not exists pump_prints_setup_idx on public.pump_prints (setup_id);
alter table public.pump_prints enable row level security;
drop policy if exists pump_prints_all on public.pump_prints;
create policy pump_prints_all on public.pump_prints for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.setups s where s.id = setup_id and public.is_member(s.household_id)));
revoke all on public.pump_prints from anon;
grant select, insert, update, delete on public.pump_prints to authenticated;
