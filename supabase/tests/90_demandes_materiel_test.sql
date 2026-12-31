-- Demandes de matériel : le poste prend le nom et les graduations du modèle ajouté ou relié, et personne d'autre ne change.
\set ON_ERROR_STOP 1
\set QUIET 1
reset role;
insert into public.setups (id, household_id, name, machine, grinder, grinder_builtin, grind_step, grind_min, grind_max) values
  ('e9000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'A', 'Zeta Uno', 'Zeta Uno', true, 0.5, null, null),
  ('e9000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'B', '', 'Moulin zeta', false, 0.5, 2, 9),
  ('e9000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000001', 'C', 'Zetta', '', false, 0.5, null, null);
delete from public.app_admins;
insert into public.app_admins (user_id) values ('c0000000-0000-0000-0000-000000000003');
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', false);
set role authenticated;
insert into public.gear_requests (kind, name) values ('machine', 'Zeta Uno'), ('grinder', 'Zeta Uno'), ('grinder', 'Moulin zeta'), ('machine', 'Zetta');
select public.t_refused($$insert into public.gear_requests (kind, name, status) values ('machine', 'X', 'done')$$, 'état choisi par l’utilisateur');
select public.t_refused($$select public.admin_gear()$$, 'liste réservée à l’administrateur');
select public.t_refused($$select public.link_setup('e9000000-0000-0000-0000-000000000001', null)$$, 'lien direct interdit');
select public.t_as(3);
select public.t_assert((select count(*) from jsonb_array_elements(public.admin_gear()) x where x ->> 'name' ilike '%zet%') = 3, 'machine et moulin intégré : une seule ligne');
select public.t_assert((select (x ->> 'builtin')::boolean from jsonb_array_elements(public.admin_gear()) x where x ->> 'name' = 'Zeta Uno'), 'moulin intégré');
select public.admin_gear_add((select (x ->> 'id')::uuid from jsonb_array_elements(public.admin_gear()) x where x ->> 'name' = 'Zeta Uno'), '{"brand":"Zeta","model":"Uno Pro","builtin":true,"stepless":false,"grind_step":1,"grind_min":1,"grind_max":30,"coarser_up":true}');
select public.admin_gear_add((select (x ->> 'id')::uuid from jsonb_array_elements(public.admin_gear()) x where x ->> 'name' = 'Moulin zeta'), '{"brand":"Zeta","model":"Mill","stepless":true,"grind_min":0,"grind_max":90,"coarser_up":true}');
select public.admin_gear_done((select (x ->> 'id')::uuid from jsonb_array_elements(public.admin_gear()) x where x ->> 'name' = 'Zetta'), null);
select public.t_assert((select count(*) from jsonb_array_elements(public.admin_gear()) x where x ->> 'name' ilike '%zet%') = 0, 'plus rien à traiter');
reset role;
select public.t_assert((select machine = 'Zeta Uno Pro' and grinder = 'Zeta Uno Pro' and machine_id is not null and grinder_id is not null and grind_step = 1 and grind_max = 30 from public.setups where id = 'e9000000-0000-0000-0000-000000000001'), 'poste relié, graduations reprises');
select public.t_assert((select grinder = 'Zeta Mill' and grinder_id is not null and grind_min = 2 and grind_max = 9 and grind_step = 0.5 and not grind_stepless from public.setups where id = 'e9000000-0000-0000-0000-000000000002'), 'graduations données par la personne gardées');
select public.t_assert((select machine = 'Zetta' and machine_id is null from public.setups where id = 'e9000000-0000-0000-0000-000000000003'), 'refus : nom gardé');
select public.t_assert((select status from public.gear_requests where name = 'Zetta') = 'refused', 'état refusé');
-- Ajout direct au catalogue (tableau de bord) : relié par le nom, sans accents ni casse.
insert into public.catalog_gear (kind, brand, model, verified) values ('machine', 'Zét', 'TA', true) on conflict do nothing;
select public.t_assert((select machine_id is not null from public.setups where id = 'e9000000-0000-0000-0000-000000000003'), 'ajout au catalogue : poste relié tout seul');
select public.t_assert((select status from public.gear_requests where name = 'Zetta') = 'done', 'demande close');
delete from public.setups where id::text like 'e9000000%';
delete from public.catalog_gear where brand ilike 'z_t%';
delete from public.gear_requests where name ilike '%zet%';
select 'Demandes de matériel : tous les tests passent' as resultat;
