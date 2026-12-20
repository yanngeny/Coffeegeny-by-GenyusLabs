-- Coffeegeny : fiche café enrichie, note globale des tasses, photo du paquet. Ré-exécutable.
alter table public.coffees add column if not exists producer text not null default '';
alter table public.coffees add column if not exists lot text not null default '';
alter table public.coffees add column if not exists harvest text not null default '';
alter table public.coffees add column if not exists price numeric check (price is null or (price >= 0 and price <= 10000));
alter table public.coffees add column if not exists blend jsonb not null default '[]'::jsonb; -- [{ "name": "Brésil", "pct": 60 }, …]

alter table public.brews add column if not exists rating smallint check (rating is null or rating between 1 and 5);

-- Photo du paquet : une miniature JPEG (≈ 30 Ko, en base64), à part pour ne pas alourdir le chargement du foyer.
create table if not exists public.coffee_photos (
  coffee_id uuid primary key references public.coffees (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  data text not null check (length(data) <= 300000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists coffee_photos_household_idx on public.coffee_photos (household_id);
alter table public.coffee_photos enable row level security;
drop policy if exists coffee_photos_select on public.coffee_photos;
drop policy if exists coffee_photos_insert on public.coffee_photos;
drop policy if exists coffee_photos_update on public.coffee_photos;
drop policy if exists coffee_photos_delete on public.coffee_photos;
create policy coffee_photos_select on public.coffee_photos for select to authenticated using (public.is_member(household_id));
create policy coffee_photos_insert on public.coffee_photos for insert to authenticated
  with check (public.is_member(household_id) and created_by = auth.uid() and exists (select 1 from public.coffees c where c.id = coffee_id and c.household_id = coffee_photos.household_id));
create policy coffee_photos_update on public.coffee_photos for update to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy coffee_photos_delete on public.coffee_photos for delete to authenticated using (public.is_member(household_id));
grant select, insert, update, delete on public.coffee_photos to authenticated;
