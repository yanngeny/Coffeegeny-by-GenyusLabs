-- Rappels par notifications : chacun ne voit, n'écrit et ne supprime que ses abonnements et ses rappels.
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

insert into auth.users values ('b0000000-0000-0000-0000-000000000001', '{"display_name":"P"}'), ('b0000000-0000-0000-0000-000000000002', '{"display_name":"Q"}')
  on conflict do nothing;
set role authenticated;

-- P s'abonne et dépose deux rappels (un passé, ignoré ; un dans le futur).
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
select public.save_push_subscription('https://push.example/abc', 'cle', 'auth');
select public.set_reminders(jsonb_build_array(
  jsonb_build_object('rid', 1, 'at', now() - interval '1 hour', 'title', 'Passé'),
  jsonb_build_object('rid', 2, 'at', now() + interval '1 day', 'title', 'Kenya est prêt', 'body', 'Fin du repos')));
select public.t_assert((select count(*) from public.reminders) = 1, 'seul le rappel à venir est gardé');
select public.t_assert((select count(*) from public.push_subscriptions) = 1, 'abonnement rangé');
select public.t_refused($$insert into public.reminders (rid, fire_at, title) values (3, now(), 'x')$$, 'écriture directe d''un rappel');
select public.t_refused($$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://x', 'a', 'b')$$, 'écriture directe d''un abonnement');
select public.t_refused($$select public.save_push_subscription('http://pas-https', 'a', 'b')$$, 'abonnement sans https');
-- Nouveau calcul : les rappels à venir sont remplacés d'un bloc.
select public.set_reminders(jsonb_build_array(jsonb_build_object('rid', 4, 'at', now() + interval '2 days', 'title', 'Paquet presque vide')));
select public.t_assert((select string_agg(title, ',') from public.reminders) = 'Paquet presque vide', 'rappels remplacés');

-- Q ne voit rien de P ; le même téléphone passe sur le compte de Q : l'abonnement change de propriétaire.
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000002';
select public.t_assert((select count(*) from public.reminders) = 0, 'rappels de P invisibles');
select public.t_assert((select count(*) from public.push_subscriptions) = 0, 'abonnement de P invisible');
delete from public.reminders;
select public.save_push_subscription('https://push.example/abc', 'cle2', 'auth2');
select public.t_assert((select count(*) from public.push_subscriptions) = 1, 'abonnement repris par Q');
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';
select public.t_assert((select count(*) from public.push_subscriptions) = 0, 'P n''a plus l''abonnement');
select public.t_assert((select count(*) from public.reminders) = 1, 'la suppression de Q n''a pas touché P');

-- Sans connexion : rien.
reset role;
set role anon;
select public.t_refused($$select public.set_reminders('[]'::jsonb)$$, 'anonyme : pas de rappels');
reset role;
\echo 'Rappels : tous les tests passent'
