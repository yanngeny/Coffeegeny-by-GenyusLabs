-- Coffeegeny : stock et fraîcheur des paquets. Ré-exécutable.
--   roast_date  date de torréfaction du paquet en cours
--   bag_weight  poids d'un paquet (g), repris à chaque « nouveau paquet »
--   stock_g     grammes restants au moment stock_at ; le reste estimé = stock_g − doses des tasses depuis stock_at
alter table public.coffees add column if not exists roast_date date;
alter table public.coffees add column if not exists bag_weight numeric;
alter table public.coffees add column if not exists stock_g numeric;
alter table public.coffees add column if not exists stock_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coffees_bag_weight_check') then
    alter table public.coffees add constraint coffees_bag_weight_check check (bag_weight is null or (bag_weight > 0 and bag_weight <= 10000));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'coffees_stock_check') then
    alter table public.coffees add constraint coffees_stock_check check (stock_g is null or (stock_g >= 0 and stock_g <= 20000));
  end if;
end $$;
