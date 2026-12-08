-- Guard the shared name cache (cell_places) against junk names.
-- 1. Squares with the stored OpenStreetMap list (cell_admin.osm_names set) take no more names: the stored list is complete.
-- 2. The shared stranger account, whose password is public on purpose, adds nothing.
-- 3. Each account can add names for at most 40 squares a day; every name records who added it, so junk can be found and removed.
alter table public.cell_places add column added_by text;

create table public.place_writes (
  user_id text not null,
  day date not null default current_date,
  calls integer not null default 0,
  primary key (user_id, day)
);
alter table public.place_writes enable row level security;
-- no policies and no grants: the API can neither read nor write it

create or replace function public.remember_places(cell text, places jsonb) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  s double precision; w double precision; added integer; uid text := auth.uid(); n integer;
begin
  if uid is null then return 0; end if;
  if cell !~ '^-?[0-9]{1,4}:-?[0-9]{1,4}$' or jsonb_typeof(places) <> 'array' or jsonb_array_length(places) > 3000 then return 0; end if;
  if exists (select 1 from auth."user" u where u.id = uid and u.email = 'shared-stranger@example.com') then return 0; end if;
  if exists (select 1 from public.cell_admin a where a.cell_id = cell and a.osm_names is not null) then return 0; end if;
  if (select count(*) from public.cell_places where cell_id = cell) >= 6000 then return 0; end if;
  insert into public.place_writes as p (user_id, day, calls) values (uid, current_date, 1)
    on conflict (user_id, day) do update set calls = p.calls + 1
    returning calls into n;
  if n > 40 then return 0; end if;
  s := split_part(cell, ':', 1)::integer * 0.2; w := split_part(cell, ':', 2)::integer * 0.2;
  insert into public.cell_places (cell_id, source, name, kind, lat, lon, bbox, added_by)
  select cell, x.source, x.name, left(coalesce(x.kind, x.source), 40), x.lat, x.lon,
         case when x.bbox is not null and cardinality(x.bbox) = 4 then x.bbox end, uid
  from jsonb_to_recordset(places) as x(source text, name text, kind text, lat double precision, lon double precision, bbox double precision[])
  where x.source in ('osm', 'wikipedia') and length(x.name) between 2 and 160
    and x.lat between s - 0.3 and s + 0.5 and x.lon between w - 0.5 and w + 0.7
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end $$;
revoke execute on function public.remember_places(text, jsonb) from public, anon;
grant execute on function public.remember_places(text, jsonb) to authenticated;
