-- Place names per grid cell, saved from earlier checks. Cells are public (the share page shows them), so a saved name
-- leaks nothing. The table only grows: nobody can update or delete a row through the API, so a bad actor can add a
-- name (one more flag) but can never remove one (a missed flag). The page shows saved names at once and still asks
-- the live sources; when a live source is down, the saved names stand in for it.
create table public.cell_places (
  cell_id text not null check (cell_id ~ '^-?[0-9]{1,4}:-?[0-9]{1,4}$'),
  source text not null check (source in ('osm', 'wikipedia')),
  name text not null check (length(name) between 2 and 160),
  kind text not null check (length(kind) between 1 and 40),
  lat double precision not null,
  lon double precision not null,
  bbox double precision[] check (bbox is null or cardinality(bbox) = 4),
  added_at timestamptz not null default now(),
  primary key (cell_id, source, name, lat, lon)
);
alter table public.cell_places enable row level security;
create policy "cell_places_read" on public.cell_places for select to anon, authenticated using (true);
grant select on public.cell_places to anon, authenticated;

-- The only way in: names must lie near the cell, each call is capped, and a cell holds at most 6000 names.
create function public.remember_places(cell text, places jsonb) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  s double precision; w double precision; added integer;
begin
  if cell !~ '^-?[0-9]{1,4}:-?[0-9]{1,4}$' or jsonb_typeof(places) <> 'array' or jsonb_array_length(places) > 3000 then return 0; end if;
  if (select count(*) from public.cell_places where cell_id = cell) >= 6000 then return 0; end if;
  s := split_part(cell, ':', 1)::integer * 0.2; w := split_part(cell, ':', 2)::integer * 0.2;
  insert into public.cell_places (cell_id, source, name, kind, lat, lon, bbox)
  select cell, x.source, x.name, left(coalesce(x.kind, x.source), 40), x.lat, x.lon,
         case when x.bbox is not null and cardinality(x.bbox) = 4 then x.bbox end
  from jsonb_to_recordset(places) as x(source text, name text, kind text, lat double precision, lon double precision, bbox double precision[])
  where x.source in ('osm', 'wikipedia') and length(x.name) between 2 and 160
    and x.lat between s - 0.3 and s + 0.5 and x.lon between w - 0.5 and w + 0.7
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end $$;
revoke execute on function public.remember_places(text, jsonb) from public;
grant execute on function public.remember_places(text, jsonb) to anon, authenticated;
