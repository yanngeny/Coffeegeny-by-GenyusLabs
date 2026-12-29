-- Mise en avant : une seule à la fois. Deux semaines programmées ne peuvent plus se chevaucher. Ré-exécutable.
create or replace function public.admin_save_spotlight(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare
  sid uuid := coalesce(nullif(p ->> 'id', '')::uuid, gen_random_uuid());
begin
  perform public.need_admin();
  lock table public.spotlights in share row exclusive mode; -- deux administrateurs en même temps
  if exists (select 1 from public.spotlights s where s.id <> sid and s.starts_on < (p ->> 'ends_on')::date and s.ends_on > (p ->> 'starts_on')::date) then raise exception 'semaine déjà prise'; end if;
  insert into public.spotlights (id, starts_on, ends_on, roaster, intro, shop_url, coffee, photo, sponsored)
    values (sid, (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, trim(p ->> 'roaster'), coalesce(trim(p ->> 'intro'), ''), coalesce(trim(p ->> 'shop_url'), ''), p -> 'coffee', coalesce(p ->> 'photo', ''), coalesce((p ->> 'sponsored')::boolean, false))
  on conflict (id) do update set starts_on = excluded.starts_on, ends_on = excluded.ends_on, roaster = excluded.roaster, intro = excluded.intro, shop_url = excluded.shop_url,
    coffee = excluded.coffee, photo = case when p ? 'photo' then excluded.photo else spotlights.photo end, sponsored = excluded.sponsored;
  return sid;
end $$;
revoke all on function public.admin_save_spotlight(jsonb) from public, anon;
grant execute on function public.admin_save_spotlight(jsonb) to authenticated;
