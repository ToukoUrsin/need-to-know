-- Only signed-in accounts add place names; everyone still reads them.
revoke execute on function public.remember_places(text, jsonb) from anon;

-- The private point must lie inside the find's public square, so the square on the share page is never a decoy.
create function public.point_in_cell(fid uuid, plat double precision, plon double precision) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.finds f where f.id = fid
    and plat >= f.cell_south and plat < f.cell_north and plon >= f.cell_west and plon < f.cell_east)
$$;
revoke execute on function public.point_in_cell(uuid, double precision, double precision) from public, anon;
grant execute on function public.point_in_cell(uuid, double precision, double precision) to authenticated;

drop policy "secret_owner_insert" on public.find_secrets;
create policy "secret_owner_insert" on public.find_secrets for insert to authenticated
  with check ((select auth.uid()) = owner_id and public.owns_find(find_id) and public.point_in_cell(find_id, lat, lon));
