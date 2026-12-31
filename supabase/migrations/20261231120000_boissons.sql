-- Coffeegeny : boissons (lait, eau, tonic, glaçons). Les quantités sont dans params ; le comptoir les montre aussi.
-- Ré-exécutable. Même fonction que dans 20261229200000_comptoir.sql, avec cinq champs publics de plus.
create or replace function public.fill_post(p_brew uuid) returns void language sql security definer set search_path = public as $$
  update public.posts x set
    method_id = case when b.method_id like 'm-%' then b.method_id else coalesce(cm.base_method, 'm-espresso') end,
    method_name = case when b.method_id like 'm-%' then '' else left(coalesce(cm.name, ''), 40) end,
    coffee = (select coalesce(jsonb_object_agg(k, left(v, 200)), '{}'::jsonb)
              from jsonb_each_text(to_jsonb(c)) as e(k, v)
              where k in ('name', 'country', 'region', 'process', 'altitude', 'sca', 'variety', 'roast', 'species', 'profile') and coalesce(v, '') <> ''),
    roaster = left(coalesce(r.name, ''), 80),
    params = (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(b.params) as e(k, v)
              where k in ('dose', 'out', 'water', 'grind', 'time', 'temp', 'preinf', 'bloom', 'pours', 'steep', 'steepH', 'tds', 'milk', 'added', 'tonic', 'iced', 'foam') and jsonb_typeof(v) = 'number'),
    rating = b.rating,
    flavors = b.flavors,
    machine = left(coalesce(s.machine, ''), 80),
    grinder = left(coalesce(case when s.grinder_builtin then s.machine else s.grinder end, ''), 80)
  from public.brews b
    join public.coffees c on c.id = b.coffee_id
    left join public.roasters r on r.id = c.roaster_id
    left join public.setups s on s.id = b.setup_id
    left join public.custom_methods cm on 'x-' || cm.id::text = b.method_id
  where b.id = p_brew and x.brew_id = b.id
$$;
revoke all on function public.fill_post(uuid) from public, anon, authenticated;
