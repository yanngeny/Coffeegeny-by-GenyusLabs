-- SOS réglage : ce que voit et peut faire quelqu'un qui n'a pas de compte. S'appuie sur les comptes de 40_comptoir_test.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
insert into public.brews (id, household_id, user_id, setup_id, coffee_id, method_id, params, rating, notes, brewed_at) values
  ('b1000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'm-espresso', '{"dose":18,"out":36,"grind":18,"time":20.6,"cost":1.04,"roasted":"2026-12-01"}', 2, 'NoteSecrete', now() + interval '1 minute')
  on conflict do nothing;
delete from public.reminders;
create temp table tok (t text, id uuid);
grant all on tok to authenticated, anon;

set role authenticated;
select public.t_as(2);
select public.t_refused($$select public.create_sos('b1000000-0000-0000-0000-000000000002')$$, 'SOS sur la tasse d''un autre');
select public.t_refused($$select * from public.sos$$, 'lecture directe des SOS');
select public.t_as(1);
insert into tok select x ->> 'token', (x ->> 'id')::uuid from public.create_sos('b1000000-0000-0000-0000-000000000002', array['fast', 'sour', '<script>']) x;
select public.t_assert((select x ->> 'token' from public.create_sos('b1000000-0000-0000-0000-000000000002', array['fast', 'sour']) x) = (select t from tok), 'même lien si on redemande');
select public.t_assert(jsonb_array_length(public.my_sos()) = 1, 'mon SOS');

-- Sans compte : la page, sans rien de privé, et des réponses bornées.
reset role; set role anon;
select set_config('request.jwt.claim.sub', '', false);
select public.t_assert((select length(t) = 64 from tok), 'lien impossible à deviner');
select public.t_assert(public.sos_get('nimporte') is null, 'lien inconnu');
select public.t_assert((select public.sos_get(t)::text !~* 'secret|cost|14\.5|@|script|user_id|brew' from tok), 'rien de privé sur la page');
select public.t_assert((select public.sos_get(t) ->> 'coffee' = 'Alizée' and public.sos_get(t) -> 'problems' = '["fast", "sour"]' and jsonb_array_length(public.sos_get(t) -> 'tries') = 1 and not (public.sos_get(t) ->> 'mine')::boolean from tok), 'contenu de la page');
select public.t_refused($$select public.sos_reply((select t from tok), '<b>x</b>', 17, 36)$$, 'prénom avec balises');
select public.t_refused($$select public.sos_reply((select t from tok), 'x', -1, 36)$$, 'mouture négative');
select public.t_refused($$select public.sos_reply((select t from tok), 'x', null, 99999)$$, 'poids délirant');
select public.t_refused($$select public.sos_reply((select t from tok), 'x', 'NaN', 36)$$, 'mouture NaN');
select public.t_refused($$select public.sos_reply((select t from tok), 'x', null, null)$$, 'réglage vide');
select public.t_refused($$select public.sos_reply('nimporte', 'x', 17, 36)$$, 'réponse à un lien inconnu');
select public.t_refused($$select public.my_sos_replies()$$, 'liste des réponses');
select public.t_refused($$select public.create_sos('b1000000-0000-0000-0000-000000000002')$$, 'créer sans compte');
select public.t_refused($$select * from public.sos_replies$$, 'lecture directe des réponses');
select public.sos_reply(t, 'Max', 16.5, 36) from tok;
select public.sos_reply(t, 'Zoé-Lou', null, 34) from tok;
select public.sos_reply(t, '', 17, null) from tok, generate_series(1, 18);
select public.t_refused($$select public.sos_reply((select t from tok), 'Trop', 17, 36)$$, 'vingt et unième réponse');

reset role; set role authenticated;
select public.t_as(1);
select public.t_assert(jsonb_array_length(public.my_sos() -> 0 -> 'replies') = 20, 'vingt réponses reçues');
select public.t_assert((select count(*) = 8 from public.reminders), 'huit notifications au plus');
select public.t_assert(exists (select 1 from public.reminders where title = 'Max te propose un réglage' and body = 'Mouture 16,5 · 36 g · Alizée'), 'texte de la notification');
select public.t_refused($$select public.sos_reply((select t from tok), 'Moi', 17, 36)$$, 'répondre à son propre SOS');
select public.t_as(2);
select public.close_sos((select id from tok));
select public.t_assert(public.sos_get((select t from tok)) is not null, 'fermer le SOS d''un autre : sans effet');
select public.t_as(1);
select public.close_sos((select id from tok));
select public.t_assert(public.sos_get((select t from tok)) is null and jsonb_array_length(public.my_sos()) = 0, 'SOS fermé');
reset role;
\echo 'SOS : tous les tests passent'
