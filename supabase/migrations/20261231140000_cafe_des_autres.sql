-- Coffeegeny : les tasses réussies que d'autres ont publiées pour un café au nom proche. Mêmes champs publics que le fil
-- du comptoir ; l'appli garde ensuite celles du même café (coffeeMatch). Ré-exécutable.
create or replace function public.coffee_posts(p_name text)
returns table (id uuid, handle text, method_id text, method_name text, coffee jsonb, roaster text, params jsonb, rating smallint, flavors jsonb, machine text, grinder text)
language sql stable security definer set search_path = public as $$
  with w as (select distinct x from regexp_split_to_table(lower(left(coalesce(p_name, ''), 120)), '[^[:alnum:]]+') as x where length(x) >= 4)
  select x.id, p.handle, x.method_id, x.method_name, x.coffee, x.roaster, x.params, x.rating, x.flavors, x.machine, x.grinder
  from public.posts x join public.public_profiles p on p.user_id = x.user_id
  where auth.uid() is not null
    and x.user_id <> auth.uid()
    and not x.hidden
    and x.rating >= 4
    and x.method_name = ''
    and not public.hidden_between(auth.uid(), x.user_id)
    and (lower(trim(x.coffee ->> 'name')) = lower(trim(p_name)) or exists (select 1 from w where position(w.x in lower(x.coffee ->> 'name')) > 0))
  order by x.rating desc, x.seq desc
  limit 60
$$;
revoke all on function public.coffee_posts(text) from public, anon;
grant execute on function public.coffee_posts(text) to authenticated;
