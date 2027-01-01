-- Empreintes de la pompe : chacun garde, voit et efface les siennes ; rien d'un autre compte, même du foyer.
\set ON_ERROR_STOP 1
\set QUIET 1
reset role;
insert into public.setups (id, household_id, name) values ('e9500000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'Pompe');
select public.t_as(1);
set role authenticated;
insert into public.pump_prints (setup_id, device, kind, print) values
  ('e9500000-0000-0000-0000-000000000001', 'aa000000-0000-0000-0000-000000000001', 'phone', '{"pump":[1],"ambient":[2]}'),
  ('e9500000-0000-0000-0000-000000000001', 'aa000000-0000-0000-0000-000000000002', 'tablet', '{"pump":[3],"ambient":[4]}');
insert into public.pump_prints (setup_id, device, kind, print) values ('e9500000-0000-0000-0000-000000000001', 'aa000000-0000-0000-0000-000000000001', 'phone', '{"pump":[9]}')
  on conflict (user_id, setup_id, device) do update set print = excluded.print;
select public.t_assert((select count(*) from public.pump_prints) = 2, 'une empreinte par appareil');
select public.t_refused($$insert into public.pump_prints (setup_id, device, kind, print) values ('e9500000-0000-0000-0000-000000000001', gen_random_uuid(), 'phone', jsonb_build_object('x', repeat('a', 5000)))$$, 'empreinte trop lourde');
select public.t_refused($$insert into public.pump_prints (user_id, setup_id, device, kind, print) values ('c0000000-0000-0000-0000-000000000003', 'e9500000-0000-0000-0000-000000000001', gen_random_uuid(), 'phone', '{}')$$, 'empreinte au nom d''un autre');
select public.t_as(3);
select public.t_assert((select count(*) from public.pump_prints) = 0, 'empreintes des autres invisibles');
select public.t_refused($$insert into public.pump_prints (setup_id, device, kind, print) values ('e9500000-0000-0000-0000-000000000001', gen_random_uuid(), 'phone', '{}')$$, 'poste d''un autre foyer');
delete from public.pump_prints;
select public.t_as(1);
select public.t_assert((select count(*) from public.pump_prints) = 2, 'un autre compte n''efface rien');
delete from public.pump_prints where setup_id = 'e9500000-0000-0000-0000-000000000001';
select public.t_assert((select count(*) from public.pump_prints) = 0, 'oubliées');
set role anon;
select public.t_refused('select count(*) from public.pump_prints', 'sans compte');
reset role;
select 'OK pompe';
