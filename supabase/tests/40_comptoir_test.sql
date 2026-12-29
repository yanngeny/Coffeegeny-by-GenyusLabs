-- Le comptoir : rien de privé ne sort, chacun n'agit que pour soi, blocages, signalements et mise en avant.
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
create or replace function public.t_as(n int) returns void language sql as $$ select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-00000000000' || n, false) $$;
grant execute on function public.t_assert(boolean, text), public.t_refused(text, text), public.t_as(int) to authenticated, anon;

-- Cinq personnes, chacune son foyer ; 1 et 2 ont le même moulin.
insert into auth.users select ('c0000000-0000-0000-0000-00000000000' || n)::uuid, jsonb_build_object('display_name', 'PrenomSecret' || n) from generate_series(1, 5) n on conflict do nothing;
insert into public.profiles (id, display_name) select ('c0000000-0000-0000-0000-00000000000' || n)::uuid, 'PrenomSecret' || n from generate_series(1, 5) n on conflict (id) do update set display_name = excluded.display_name;
insert into public.households (id, name, invite_code, created_by) select ('d0000000-0000-0000-0000-00000000000' || n)::uuid, 'FoyerSecret' || n, 'COMPTOIR000' || n, ('c0000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 5) n;
insert into public.household_members (household_id, user_id, role) select ('d0000000-0000-0000-0000-00000000000' || n)::uuid, ('c0000000-0000-0000-0000-00000000000' || n)::uuid, 'owner' from generate_series(1, 5) n;
insert into public.setups (id, household_id, name, machine, grinder) select ('e0000000-0000-0000-0000-00000000000' || n)::uuid, ('d0000000-0000-0000-0000-00000000000' || n)::uuid, 'Cuisine', case when n = 1 then 'Lelit Anna' else 'Gaggia Classic' end, case when n <= 2 then 'DF54' else 'Niche Zero' end from generate_series(1, 5) n;
update public.profiles p set household_id = ('d' || substr(p.id::text, 2))::uuid, current_setup_id = ('e' || substr(p.id::text, 2))::uuid where p.id::text like 'c0000000-%';
insert into public.roasters (id, household_id, name) values ('f0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'Atelier Test');
insert into public.coffees (id, household_id, roaster_id, name, country, notes, price) values ('a1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', 'Alizée', 'Éthiopie', 'NoteSecrete', 14.5);
insert into public.brews (id, household_id, user_id, setup_id, coffee_id, method_id, params, rating, notes) values
  ('b1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'm-espresso', '{"dose":18,"out":36,"grind":17,"time":28,"cost":1.04,"roasted":"2026-12-01"}', 5, 'NoteSecrete');

set role authenticated;
select public.t_as(1);
select public.t_refused($$select * from public.posts$$, 'lecture directe des tasses publiées');
select public.t_refused($$select * from public.public_profiles$$, 'lecture directe des profils');
select public.t_refused($$insert into public.app_admins values (auth.uid())$$, 'se nommer administrateur');
select public.t_refused($$insert into public.spotlights (starts_on, ends_on, roaster, coffee) values (current_date, current_date + 7, 'X', '{"name":"x"}')$$, 'mise en avant directe');
select public.t_refused($$select public.need_admin()$$, 'outil interne');
select public.t_refused($$select * from public.gear_of('c0000000-0000-0000-0000-000000000002')$$, 'matériel d''un autre par l''outil interne');
select public.t_refused($$select public.publish_brew('b1000000-0000-0000-0000-000000000001')$$, 'publier sans pseudo');
select public.t_refused($$select public.set_public_profile('a b')$$, 'pseudo avec espace');
select public.t_refused($$select public.set_public_profile('<b>x</b>')$$, 'pseudo avec balises');
select public.t_refused($$select public.set_public_profile('coffeegeny_team')$$, 'pseudo réservé');
select public.set_public_profile('Un_Df54');
select public.t_assert(public.my_public_profile() ->> 'handle' = 'un_df54', 'pseudo en minuscules');
select public.publish_brew('b1000000-0000-0000-0000-000000000001');
select public.publish_brew('b1000000-0000-0000-0000-000000000001');
select public.t_assert((select count(*) from public.my_published()) = 1, 'publiée une seule fois');

select public.t_as(2);
select public.t_refused($$select public.set_public_profile('un_df54')$$, 'pseudo déjà pris');
select public.set_public_profile('deux');
select public.t_refused($$select public.publish_brew('b1000000-0000-0000-0000-000000000001')$$, 'publier la tasse d''un autre');
select public.unpublish_brew('b1000000-0000-0000-0000-000000000001');
select public.t_assert((select count(*) from public.comptoir_feed()) = 1, 'retirer la tasse d''un autre : sans effet');
select public.t_assert((select row_to_json(f)::text !~* 'secret|cost|roasted|14\.5|@' and f.brew_id is null from public.comptoir_feed() f), 'rien de privé dans le fil');
select public.t_assert((select handle = 'un_df54' and coffee ->> 'name' = 'Alizée' and roaster = 'Atelier Test' and params ->> 'grind' = '17' and grinder = 'DF54' and not mine from public.comptoir_feed()), 'contenu du fil');
-- Matériel : même moulin, pas la même machine ; recherche ; caractères joker neutralisés.
select public.t_assert((select string_agg(handle, ',') from public.find_people('', true)) = 'un_df54', 'même moulin');
select public.t_assert((select count(*) from public.find_people('', false, true)) = 0, 'même machine');
select public.t_assert((select count(*) from public.find_people('lelit')) = 1, 'recherche par machine');
select public.t_assert((select count(*) from public.find_people('%')) = 0, 'joker neutralisé');
select public.t_assert((select count(*) from public.find_people('')) = 0, 'pas de liste de tout le monde');
-- ☕ une fois par personne ; abonnement et notification une seule fois.
select public.like_post((select id from public.comptoir_feed()), true);
select public.like_post((select id from public.comptoir_feed()), true);
select public.t_assert((select likes = 1 and liked from public.comptoir_feed()), 'un seul café offert');
select public.t_refused($$select public.follow_user('c0000000-0000-0000-0000-000000000002', true)$$, 'se suivre soi-même');
select public.follow_user('c0000000-0000-0000-0000-000000000001', true);
select public.follow_user('c0000000-0000-0000-0000-000000000001', false);
select public.follow_user('c0000000-0000-0000-0000-000000000001', true);
select public.t_assert((select count(*) from public.comptoir_feed(true)) = 1, 'fil des abonnements');
select public.t_as(1);
select public.t_assert((select count(*) = 1 and min(title) = 'deux te suit' from public.reminders where rid >= 5000), 'une seule notification');
select public.set_reminders('[]'::jsonb);
select public.t_assert((select count(*) from public.reminders where rid >= 5000) = 1, 'les rappels de l''appli ne l''effacent pas');
-- Tasse corrigée : le comptoir suit.
update public.brews set rating = 3, notes = 'AutreSecret' where id = 'b1000000-0000-0000-0000-000000000001';
select public.t_assert((select rating = 3 from public.comptoir_feed()), 'correction reprise');
-- Blocage, dans les deux sens.
select public.block_user('c0000000-0000-0000-0000-000000000002', true);
select public.t_as(2);
select public.t_assert((select count(*) from public.comptoir_feed()) = 0 and (select count(*) from public.find_people('df54')) = 0, 'bloqué : plus rien de visible');
select public.t_refused($$select public.follow_user('c0000000-0000-0000-0000-000000000001', true)$$, 'bloqué : ne peut plus suivre');
select public.t_as(1);
select public.t_assert(public.my_public_profile() -> 'blocked' -> 0 ->> 'handle' = 'deux', 'liste des bloqués');
select public.block_user('c0000000-0000-0000-0000-000000000002', false);
-- Signalements : trois personnes masquent la tasse ; ni soi-même, ni deux fois la même.
select public.report_post((select id from public.comptoir_feed()));
select public.t_as(2); select public.report_post((select id from public.comptoir_feed())); select public.report_post((select id from public.comptoir_feed()));
select public.t_as(3); select public.report_post((select id from public.comptoir_feed()));
select public.t_assert((select count(*) from public.comptoir_feed()) = 1, 'deux signalements : encore visible');
select public.t_as(4); select public.report_post((select id from public.comptoir_feed()));
select public.t_assert((select count(*) from public.comptoir_feed()) = 0, 'trois signalements : masquée');
-- Administration.
select public.t_refused($$select public.admin_comptoir()$$, 'administration sans droit');
select public.t_refused($$select public.admin_save_spotlight('{"starts_on":"2026-01-01","ends_on":"2026-01-08","roaster":"X","coffee":{"name":"x"}}')$$, 'mise en avant sans droit');
select public.t_refused($$select public.admin_review('b1000000-0000-0000-0000-000000000001', false)$$, 'modération sans droit');
reset role;
insert into public.app_admins values ('c0000000-0000-0000-0000-000000000005') on conflict do nothing;
set role authenticated;
select public.t_as(5);
select public.t_assert((public.admin_comptoir() -> 'reports' -> 0 ->> 'n')::int = 3, 'signalements vus par l''administrateur');
select public.admin_review((public.admin_comptoir() -> 'reports' -> 0 ->> 'post_id')::uuid, false);
select public.t_assert((select count(*) from public.comptoir_feed()) = 1, 'tasse remise au fil');
select public.t_assert(public.current_spotlight() is null, 'pas de mise en avant');
select public.t_refused($$select public.admin_save_spotlight('{"starts_on":"2026-01-01","ends_on":"2026-01-08","roaster":"X","shop_url":"javascript:alert(1)","coffee":{"name":"x"}}')$$, 'adresse dangereuse');
select public.admin_save_spotlight(jsonb_build_object('starts_on', current_date - 1, 'ends_on', current_date + 6, 'roaster', 'Atelier Test', 'coffee', jsonb_build_object('name', 'Alizée')));
select public.admin_save_spotlight(jsonb_build_object('starts_on', current_date + 10, 'ends_on', current_date + 17, 'roaster', 'Plus tard', 'coffee', jsonb_build_object('name', 'Y')));
select public.t_refused($$select public.admin_save_spotlight(jsonb_build_object('starts_on', current_date + 12, 'ends_on', current_date + 19, 'roaster', 'En double', 'coffee', jsonb_build_object('name', 'Z')))$$, 'semaines qui se chevauchent');
select public.admin_save_spotlight(jsonb_build_object('starts_on', current_date + 17, 'ends_on', current_date + 24, 'roaster', 'Juste après', 'coffee', jsonb_build_object('name', 'Z')));
select public.admin_delete_spotlight((s ->> 'id')::uuid) from jsonb_array_elements(public.admin_comptoir() -> 'spotlights') s where s ->> 'roaster' = 'Juste après';
select public.t_as(3);
select public.t_assert(public.current_spotlight() ->> 'roaster' = 'Atelier Test', 'mise en avant de la semaine');
-- Quitter le comptoir efface tout ce qui était public.
select public.t_as(1);
select public.delete_public_profile();
select public.t_as(3);
select public.t_assert((select count(*) from public.comptoir_feed()) = 0, 'tout est parti avec le pseudo');
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select public.t_refused($$select * from public.comptoir_feed()$$, 'anonyme : pas de fil');
select public.t_refused($$select public.current_spotlight()$$, 'anonyme : pas de mise en avant');
reset role;
\echo 'Comptoir : tous les tests passent'
