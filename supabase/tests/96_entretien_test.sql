-- Entretien : réglé par les membres du foyer, invisible et intouchable pour les autres, taille bornée.
\set ON_ERROR_STOP 1
\set QUIET 1
reset role;
insert into public.setups (id, household_id, name) values ('e9600000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'Entretien');
select public.t_as(1);
set role authenticated;
select public.t_assert((select care from public.setups where id = 'e9600000-0000-0000-0000-000000000001') = '{}', 'rien de demandé au départ');
update public.setups set care = '{"group":{"on":true,"every":50}}' where id = 'e9600000-0000-0000-0000-000000000001';
select public.t_assert((select care->'group'->>'every' from public.setups where id = 'e9600000-0000-0000-0000-000000000001') = '50', 'réglage gardé');
select public.t_refused($$update public.setups set care = '[]' where id = 'e9600000-0000-0000-0000-000000000001'$$, 'pas un objet');
select public.t_refused($$update public.setups set care = jsonb_build_object('x', repeat('a', 2000)) where id = 'e9600000-0000-0000-0000-000000000001'$$, 'trop long');
select public.t_as(3);
update public.setups set care = '{}' where id = 'e9600000-0000-0000-0000-000000000001';
reset role;
select public.t_assert((select care->'group'->>'every' from public.setups where id = 'e9600000-0000-0000-0000-000000000001') = '50', 'un autre foyer n''y touche pas');
select 'OK entretien';
