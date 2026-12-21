-- Partie communautaire : catalogue commun et réglages partagés (anonymes, 3 foyers au moins).
\set ON_ERROR_STOP 1
\set QUIET 1
create or replace function public.t_assert(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'ÉCHEC : %', what; end if;
end $$;
create or replace function public.t_refused(q text, what text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'ÉCHEC (accepté à tort) : %', what;
exception when others then
  if sqlerrm like 'ÉCHEC%' then raise; end if;
end $$;
grant execute on function public.t_assert(boolean, text) to authenticated;
grant execute on function public.t_refused(text, text) to authenticated;

insert into auth.users values
  ('a0000000-0000-0000-0000-000000000001', '{"display_name":"A"}'), ('a0000000-0000-0000-0000-000000000002', '{"display_name":"B"}'),
  ('a0000000-0000-0000-0000-000000000003', '{"display_name":"C"}'), ('a0000000-0000-0000-0000-000000000004', '{"display_name":"D"}'),
  ('a0000000-0000-0000-0000-000000000005', '{"display_name":"E"}');
select id as df54 from public.catalog_gear where kind = 'grinder' and model = 'DF54' \gset

-- Chaque foyer : un poste avec un DF54, un Kenya de chez Félix, une recette validée.
create or replace function pg_temp.foyer(u uuid, share boolean, g numeric, coffee text) returns void language plpgsql as $$
declare hid uuid; sid uuid; cid uuid; rid uuid;
begin
  perform set_config('request.jwt.claim.sub', u::text, true);
  hid := (public.create_household('F')).id;
  insert into public.setups (household_id, name, grinder_id) values (hid, 'Cuisine', (select id from public.catalog_gear where model = 'DF54')) returning id into sid;
  insert into public.roasters (household_id, name) values (hid, ' Les Cafés  Félix') returning id into rid;
  insert into public.coffees (household_id, name, roaster_id) values (hid, coffee, rid) returning id into cid;
  insert into public.recipes (household_id, coffee_id, setup_id, method_id, status, params)
    values (hid, cid, sid, 'm-espresso', 'ok', jsonb_build_object('dose', 18, 'out', 36, 'grind', g, 'time', 28));
  if share then update public.households set share_community = true where id = hid; end if;
end $$;
grant execute on function pg_temp.foyer(uuid, boolean, numeric, text) to authenticated;
set role authenticated;
select pg_temp.foyer('a0000000-0000-0000-0000-000000000001', true, 16, 'Kenya AA');
select pg_temp.foyer('a0000000-0000-0000-0000-000000000002', true, 18, 'kenya  aa');
select pg_temp.foyer('a0000000-0000-0000-0000-000000000003', false, 30, 'Kenya AA');
select pg_temp.foyer('a0000000-0000-0000-0000-000000000004', true, 20, 'Brésil');

-- E : rien de partagé à 3 foyers pour ce Kenya (A et B seulement ; C ne partage pas) ; tous cafés : A, B, D.
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000005';
select public.t_assert((select count(*) from public.community_settings(:'df54', 'm-espresso', 'Les Cafés Félix', 'Kenya AA') where scope = 'coffee') = 0, 'moins de 3 foyers : rien sur ce café');
select public.t_assert((select households from public.community_settings(:'df54', 'm-espresso', 'Les Cafés Félix', 'Kenya AA') where scope = 'grinder') = 3, 'foyer qui ne partage pas exclu');
select public.t_assert((select grind from public.community_settings(:'df54', 'm-espresso') where scope = 'grinder') = 18, 'médiane de la mouture');
select public.t_assert((select ratio from public.community_settings(:'df54', 'm-espresso') where scope = 'grinder') = 2, 'médiane du ratio');
select public.t_assert((select count(*) from public.community_settings(:'df54', 'm-piston')) = 0, 'autre méthode : rien');
-- A ne compte pas son propre foyer : il ne reste que B et D.
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
select public.t_assert((select count(*) from public.community_settings(:'df54', 'm-espresso')) = 0, 'son propre foyer exclu');
-- Personne ne lit les recettes des autres foyers directement.
select public.t_assert((select count(*) from public.recipes) = 1, 'A ne voit que sa recette');
-- C partage à son tour : le Kenya atteint 3 foyers (A exclu → B, C… non : vu par E, A, B, C).
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000003';
update public.households set share_community = true where id in (select household_id from public.household_members where user_id = auth.uid());
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000005';
select public.t_assert((select households from public.community_settings(:'df54', 'm-espresso', 'les cafés félix', 'KENYA AA') where scope = 'coffee') = 3, 'même café, 3 foyers');
select public.t_assert((select grind from public.community_settings(:'df54', 'm-espresso', 'les cafés félix', 'KENYA AA') where scope = 'coffee') = 18, 'médiane du café');

-- Catalogue : lecture pour tous, tenu par l'équipe (aucun ajout ni modification par les utilisateurs).
select public.t_assert((select count(*) from public.catalog_gear where kind = 'grinder' and verified) >= 30, 'catalogue vérifié lisible');
select public.t_refused($q$insert into public.catalog_gear (kind, brand, model) values ('grinder', 'X', 'Y')$q$, 'ajout au catalogue par un utilisateur');
select public.t_refused($q$update public.catalog_gear set grind_max = 999 where model = 'DF54'$q$, 'catalogue modifié par un utilisateur');
-- Matériel inconnu : une demande à son nom, visible de soi seul, une fois par modèle.
insert into public.gear_requests (kind, name) values ('grinder', 'Moulin Mystère 3000');
select public.t_refused($q$insert into public.gear_requests (kind, name) values ('grinder', ' moulin mystère 3000 ')$q$, 'même demande deux fois');
select public.t_refused($q$insert into public.gear_requests (kind, name, created_by) values ('grinder', 'Autre', 'a0000000-0000-0000-0000-000000000001')$q$, 'demande au nom d’un autre');
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
select public.t_assert((select count(*) from public.gear_requests) = 0, 'demandes des autres invisibles');
-- Partager : seulement le propriétaire du foyer (règle existante sur households).
reset role;
drop function public.t_assert(boolean, text);
drop function public.t_refused(text, text);
\echo 'Communauté : tous les tests passent'
