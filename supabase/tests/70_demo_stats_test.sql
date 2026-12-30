-- Compteurs de la démo : on peut ajouter un, jamais lire ni écrire autre chose.
begin;
delete from public.demo_stats;
set local role anon;
select public.count_event('demo');
select public.count_event('demo');
select public.count_event('n’importe quoi');
select public.count_event(null);
select public.t_refused($$select * from public.demo_stats$$, 'compteurs illisibles sans compte');
select public.t_refused($$insert into public.demo_stats values (current_date, 'demo', 5)$$, 'pas d’écriture directe');
reset role;
select public.t_assert((select count(*) = 1 and sum(n) = 2 from public.demo_stats where event = 'demo'), 'deux démos comptées, l’inconnu ignoré');
update public.demo_stats set n = 20000;
set local role anon;
select public.count_event('demo');
reset role;
select public.t_assert((select n from public.demo_stats) = 20000, 'plafond');
set local role authenticated;
select public.t_refused($$select * from public.demo_stats$$, 'illisibles pour un compte');
select public.t_refused($$select public.count_event('demo')$$, 'un compte connecté ne compte pas');
reset role;
rollback;
\echo 'Compteurs de la démo : tous les tests passent'
