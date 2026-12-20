-- Coffeegeny : matériel du poste (panier, eau, balance) et méthodes personnalisées du foyer. Ré-exécutable.
alter table public.setups add column if not exists basket text not null default '';
alter table public.setups add column if not exists water text not null default '';
alter table public.setups add column if not exists scale text not null default '';

-- Méthode perso : un nom et une méthode modèle dont elle reprend les champs (ratio, chrono, cible).
create table if not exists public.custom_methods (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  base_method text not null check (base_method like 'm-%'),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists custom_methods_household_idx on public.custom_methods (household_id);
alter table public.custom_methods enable row level security;

-- Mêmes règles que les cafés : tout le foyer lit, ajoute et modifie ; le propriétaire ou l'auteur supprime.
drop policy if exists custom_methods_select on public.custom_methods;
drop policy if exists custom_methods_insert on public.custom_methods;
drop policy if exists custom_methods_update on public.custom_methods;
drop policy if exists custom_methods_delete on public.custom_methods;
create policy custom_methods_select on public.custom_methods for select to authenticated using (public.is_member(household_id));
create policy custom_methods_insert on public.custom_methods for insert to authenticated with check (public.is_member(household_id) and created_by = auth.uid());
create policy custom_methods_update on public.custom_methods for update to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy custom_methods_delete on public.custom_methods for delete to authenticated using (public.is_owner(household_id) or created_by = auth.uid());
grant select, insert, update, delete on public.custom_methods to authenticated;
