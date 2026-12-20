-- Coffeegeny : moulin intégré à la machine (Sage Barista Express, etc.). Ré-exécutable.
-- Le moulin porte alors le nom de la machine (setups.grinder) et se relie au catalogue comme un moulin :
-- ses réglages se comparent à ceux des autres possesseurs de la même machine.
alter table public.setups add column if not exists grinder_builtin boolean not null default false;
