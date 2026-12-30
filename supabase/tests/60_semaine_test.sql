-- Café de la semaine annoncé le lundi : une seule fois, à ceux qui l'ont autorisé, jamais pour une publicité.
begin;
insert into auth.users (id) values ('c6000000-0000-0000-0000-000000000001'), ('c6000000-0000-0000-0000-000000000002'), ('c6000000-0000-0000-0000-000000000003');
insert into public.profiles (id, display_name) select id, 'S' from auth.users where id::text like 'c6000000%' on conflict (id) do nothing;
update public.profiles set lang = 'en' where id = 'c6000000-0000-0000-0000-000000000001';
update public.profiles set week_notice = false where id = 'c6000000-0000-0000-0000-000000000002';
delete from public.push_subscriptions;
delete from public.spotlights;
delete from public.reminders;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('c6000000-0000-0000-0000-000000000001', 'https://p/1', 'a', 'b'), ('c6000000-0000-0000-0000-000000000001', 'https://p/1b', 'a', 'b'), ('c6000000-0000-0000-0000-000000000002', 'https://p/2', 'a', 'b');
insert into public.spotlights (starts_on, ends_on, roaster, coffee) values ('2027-01-04', '2027-01-11', 'Atelier', '{"name":"Alizée"}');
insert into public.spotlights (starts_on, ends_on, roaster, coffee, sponsored) values ('2027-01-11', '2027-01-18', 'Pub', '{"name":"Payé"}', true);
select public.t_assert(public.announce_spotlight('2027-01-04 07:55+01') = 0, 'pas avant 8 h');
select public.t_assert(public.announce_spotlight('2027-01-04 12:00+01') = 0, 'plus après midi');
select public.t_assert(public.announce_spotlight('2027-01-05 09:00+01') = 0, 'pas le mardi');
select public.t_assert(public.announce_spotlight('2027-01-04 08:00+01') = 1, 'une personne prévenue, même avec deux téléphones');
select public.t_assert((select title || '|' || body from public.reminders) = 'New coffee of the week|Alizée · Atelier', 'texte dans sa langue');
select public.t_assert(public.announce_spotlight('2027-01-04 08:05+01') = 0, 'une seule fois');
select public.t_assert(public.announce_spotlight('2027-01-11 09:00+01') = 0, 'jamais une publicité');
select public.t_assert(public.announce_spotlight('2027-01-18 09:00+01') = 0, 'rien sans mise en avant');
set local role authenticated;
select public.t_refused($$select public.announce_spotlight()$$, 'réservée à la base');
reset role;
rollback;
\echo 'Café de la semaine : tous les tests passent'
