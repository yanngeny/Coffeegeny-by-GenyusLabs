-- Coffeegeny : machines à grains demandées par les utilisateurs, et graduation des moulins intégrés. Ré-exécutable.
-- Sources : fiches et questions fréquentes De’Longhi et Philips. De’Longhi automatiques : molette de 1 à 7 avec
-- demi-crans (13 réglages). Philips : 12 réglages. La Specialista : 6, Prestigio et Maestro : 8.
insert into public.catalog_gear (kind, brand, model, stepless, grind_step, grind_min, grind_max, coarser_up, created_by, verified) values
  ('machine', 'De’Longhi', 'Autentica', null, null, null, null, null, null, true),
  ('machine', 'De’Longhi', 'Magnifica Evo Next', null, null, null, null, null, null, true),
  ('grinder', 'De’Longhi', 'Autentica', false, 0.5, 1, 7, true, null, true),
  ('grinder', 'De’Longhi', 'Magnifica Evo Next', false, 0.5, 1, 7, true, null, true),
  ('grinder', 'De’Longhi', 'Magnifica Evo', false, 0.5, 1, 7, true, null, true),
  ('grinder', 'De’Longhi', 'La Specialista', false, 1, 1, 6, true, null, true),
  ('grinder', 'De’Longhi', 'La Specialista Prestigio', false, 1, 1, 8, true, null, true),
  ('grinder', 'De’Longhi', 'La Specialista Maestro', false, 1, 1, 8, true, null, true),
  ('grinder', 'Philips', 'Série 2200', false, 1, 1, 12, true, null, true),
  ('grinder', 'Philips', 'Série 3200', false, 1, 1, 12, true, null, true),
  ('grinder', 'Philips', '3200 Series LatteGo', false, 1, 1, 12, true, null, true)
on conflict (kind, lower(brand), lower(model)) do update set verified = true, stepless = excluded.stepless, grind_step = excluded.grind_step,
  grind_min = excluded.grind_min, grind_max = excluded.grind_max, coarser_up = excluded.coarser_up;
