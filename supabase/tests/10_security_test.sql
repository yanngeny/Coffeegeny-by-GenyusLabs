-- Tests des règles d'accès, joués en CI après les migrations sur une base jetable.
-- Chaque vérification qui échoue arrête le script (ON_ERROR_STOP) et fait échouer le workflow.
\set ON_ERROR_STOP 1
\set QUIET 1
create or replace function public.t_assert(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'ÉCHEC : %', what; end if;
end $$;
grant execute on function public.t_assert(boolean, text) to authenticated;
-- Vérifie qu'un appel est refusé (exception attendue).
create or replace function public.t_refused(q text, what text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'ÉCHEC (accepté à tort) : %', what;
exception when others then
  if sqlerrm like 'ÉCHEC%' then raise; end if;
end $$;
grant execute on function public.t_refused(text, text) to authenticated;

insert into auth.users values
  ('11111111-1111-1111-1111-111111111111', '{"given_name":"Yann"}'),
  ('22222222-2222-2222-2222-222222222222', '{"display_name":"Claire"}'),
  ('33333333-3333-3333-3333-333333333333', '{"display_name":"Intrus"}');
select public.t_assert((select count(*) from public.profiles) = 3, 'profil créé à l’inscription');

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.t_assert(invite_code ~ '^[A-HJKMNP-Z2-9]{12}$', 'code d’invitation de 12 caractères') from public.create_household('Maison');
insert into public.setups (household_id, name) select household_id, 'Cuisine' from public.profiles where id = auth.uid();
insert into public.coffees (household_id, name) select household_id, 'Burundi' from public.profiles where id = auth.uid();
insert into public.custom_methods (household_id, name, base_method) select household_id, 'Chemex maison', 'm-pourover' from public.profiles where id = auth.uid();
insert into public.coffee_photos (coffee_id, household_id, data) select id, household_id, 'AAAA' from public.coffees;
select public.t_assert((select count(*) from public.coffee_photos) = 1, 'photo du paquet enregistrée');
reset role;
select invite_code as code, id as hid from public.households \gset
select id as cid from public.coffees \gset
set role authenticated;

-- Un intrus ne voit rien et ne peut rien écrire.
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select public.t_assert((select count(*) from public.coffees) = 0, 'intrus : aucun café visible');
select public.t_assert((select count(*) from public.households) = 0, 'intrus : aucun foyer visible');
select public.t_refused(format('insert into public.coffees (household_id, name) values (%L, %L)', :'hid', 'Intrus'), 'intrus : écriture dans un autre foyer');
select public.t_assert((select count(*) from public.custom_methods) = 0, 'intrus : aucune méthode perso visible');
select public.t_assert((select count(*) from public.coffee_photos) = 0, 'intrus : aucune photo visible');
select public.t_refused(format('insert into public.coffee_photos (coffee_id, household_id, data) values (%L, %L, %L)', :'cid', :'hid', 'xx'), 'intrus : photo dans un autre foyer');
select public.t_refused(format('insert into public.brews (household_id, coffee_id, method_id, rating) values (%L, gen_random_uuid(), %L, 6)', :'hid', 'm-espresso'), 'note hors de 1 à 5');
select public.t_refused(format('insert into public.custom_methods (household_id, name, base_method) values (%L, %L, %L)', :'hid', 'Intrus', 'm-espresso'), 'intrus : méthode perso dans un autre foyer');
-- Limite d'essais : 10 codes faux, puis même le bon code est refusé.
select public.t_assert((public.join_household('WRONGWRONG01')).id is null, 'code faux sans erreur');
select public.join_household('WRONGWRONG02') \g /dev/null
select public.join_household('WRONGWRONG03') \g /dev/null
select public.join_household('WRONGWRONG04') \g /dev/null
select public.join_household('WRONGWRONG05') \g /dev/null
select public.join_household('WRONGWRONG06') \g /dev/null
select public.join_household('WRONGWRONG07') \g /dev/null
select public.join_household('WRONGWRONG08') \g /dev/null
select public.join_household('WRONGWRONG09') \g /dev/null
select public.join_household('WRONGWRONG10') \g /dev/null
select public.t_refused(format('select public.join_household(%L)', :'code'), 'intrus : 11e essai accepté');

-- Claire rejoint (tirets et minuscules tolérés), lit tout, n'efface que ce qu'elle a créé.
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.t_assert((public.join_household(lower(substr(:'code', 1, 4) || '-' || substr(:'code', 5)))).name = 'Maison', 'Claire rejoint avec le code');
select public.t_assert((select count(*) from public.coffees) = 1, 'Claire voit le café du foyer');
delete from public.coffees where name = 'Burundi';
select public.t_assert((select count(*) from public.coffees where name = 'Burundi') = 1, 'Claire ne supprime pas le café de Yann');
update public.households set name = 'Pirate';
select public.t_assert((select name from public.households) = 'Maison', 'Claire ne renomme pas le foyer');
select public.t_refused(format('select public.regenerate_invite_code(%L)', :'hid'), 'Claire change le code');
select public.t_refused(format('select public.remove_member(%L, %L)', :'hid', '11111111-1111-1111-1111-111111111111'), 'Claire retire Yann');
insert into public.coffees (household_id, name) values (:'hid', 'Kenya de Claire');
delete from public.coffees where name = 'Kenya de Claire';
select public.t_assert((select count(*) from public.coffees where name = 'Kenya de Claire') = 0, 'Claire supprime son propre café');
insert into public.brews (household_id, coffee_id, method_id) select household_id, id, 'm-espresso' from public.coffees;
select public.t_refused(format('insert into public.brews (household_id, user_id, coffee_id, method_id) select household_id, %L, id, %L from public.coffees', '11111111-1111-1111-1111-111111111111', 'm-espresso'), 'Claire signe une tasse au nom de Yann');

-- Yann (propriétaire) : change le code, retire Claire ; les tasses de Claire restent.
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.t_assert(length(public.regenerate_invite_code(:'hid')) = 12, 'nouveau code');
select public.remove_member(:'hid', '22222222-2222-2222-2222-222222222222') \g /dev/null
select public.t_assert((select count(*) from public.household_people(:'hid')) = 1, 'Claire retirée');
select public.t_assert((select count(*) from public.brews) = 1, 'tasses de Claire conservées');
delete from public.brews;
select public.t_assert((select count(*) from public.brews) = 1, 'Yann ne supprime pas la tasse de Claire');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.t_assert((select count(*) from public.coffees) = 0, 'Claire retirée ne voit plus rien');

-- Suppression de compte : Yann seul dans son foyer, tout disparaît.
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.delete_my_account() \g /dev/null
reset role;
select public.t_assert((select count(*) from auth.users where id = '11111111-1111-1111-1111-111111111111') = 0, 'identifiant supprimé');
select public.t_assert((select count(*) from public.households) = 0, 'foyer supprimé avec son dernier membre');
select public.t_assert((select count(*) from public.coffees) = 0, 'cafés supprimés avec le foyer');

drop function public.t_assert(boolean, text);
drop function public.t_refused(text, text);
\echo 'Sécurité de la base : tous les tests passent'
