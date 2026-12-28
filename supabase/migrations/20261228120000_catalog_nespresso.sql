-- Coffeegeny : machines Nespresso ajoutées au catalogue, suite aux demandes des utilisateurs. Ré-exécutable.
-- Gammes Original et Vertuo (sites du fabricant). Machines à capsules : pas de moulin.
insert into public.catalog_gear (kind, brand, model, stepless, grind_step, grind_min, grind_max, coarser_up, created_by, verified) values
  ('machine', 'Nespresso', 'U', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Essenza Mini', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Inissia', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Pixie', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'CitiZ', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'CitiZ Platinum', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Lattissima One', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Lattissima Touch', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Creatista Plus', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Creatista Pro', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Atelier', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Expert', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Vertuo Pop', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Vertuo Next', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Vertuo Plus', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Vertuo Lattissima', null, null, null, null, null, null, true),
  ('machine', 'Nespresso', 'Vertuo Creatista', null, null, null, null, null, null, true)
on conflict (kind, lower(brand), lower(model)) do update set verified = true;
