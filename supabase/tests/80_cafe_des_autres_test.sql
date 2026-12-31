-- Réglages des autres pour un café : seulement les tasses publiées, réussies, visibles, et rien de privé.
\set ON_ERROR_STOP 1
\set QUIET 1
reset role;
delete from public.blocks where blocker::text like 'c0000000-%' or blocked::text like 'c0000000-%';
insert into public.public_profiles (user_id, handle) values ('c0000000-0000-0000-0000-000000000001', 'un_df54') on conflict (user_id) do nothing;
insert into public.public_profiles (user_id, handle) values ('c0000000-0000-0000-0000-000000000003', 'trois') on conflict (user_id) do nothing;
insert into public.brews (id, household_id, user_id, setup_id, coffee_id, method_id, params, rating, notes) values
  ('b1000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'm-espresso', '{"dose":18,"out":36,"grind":17,"milk":120,"mix":-1,"cost":1.1}', 5, 'NoteSecrete'),
  ('b1000000-0000-0000-0000-0000000000a2', 'd0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'm-espresso', '{"dose":18,"out":20}', 2, '');
delete from public.posts where user_id = 'c0000000-0000-0000-0000-000000000001';
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', false);
select public.publish_brew('b1000000-0000-0000-0000-0000000000a1');
select public.publish_brew('b1000000-0000-0000-0000-0000000000a2');
set role authenticated;
select public.t_assert((select count(*) from public.coffee_posts('Alizée')) = 0, 'pas ses propres tasses');
select public.t_as(3);
select public.t_assert((select count(*) from public.coffee_posts('ALIZÉE guji')) = 1, 'nom proche, tasse réussie seulement');
select public.t_assert((select row_to_json(f)::text !~* 'secret|cost|mix|1\.1' and params ->> 'milk' = '120' from public.coffee_posts('Alizée') f), 'rien de privé, boisson comprise');
select public.t_assert((select count(*) from public.coffee_posts('Santa Rosa')) = 0, 'autre café');
select public.t_assert((select count(*) from public.coffee_posts('')) = 0, 'sans nom');
select public.block_user('c0000000-0000-0000-0000-000000000001', true);
select public.t_assert((select count(*) from public.coffee_posts('Alizée')) = 0, 'personne bloquée');
reset role;
set role anon;
select public.t_refused($$select * from public.coffee_posts('Alizée')$$, 'sans compte');
reset role;
select 'Réglages des autres : tous les tests passent' as resultat;
