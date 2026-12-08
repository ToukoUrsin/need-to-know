-- Area names and a place-name list per 0.2 degree cell for the United States, built offline from the OpenStreetMap extract
-- (Geofabrik, ODbL) and the US Census county boundaries (public domain) by ops/seed. With them a check needs neither the
-- public Nominatim server (one request a second) nor the volunteer Overpass servers for those cells. Cells are public, so
-- nothing here is secret. Only a seed run writes these rows: the API can read them and nothing else.
create table public.cell_admin (
  cell_id text primary key check (cell_id ~ '^-?[0-9]{1,4}:-?[0-9]{1,4}$'),
  names text[] not null check (cardinality(names) between 1 and 6),
  country_code text not null check (country_code ~ '^[a-z]{2}$'),
  osm_names integer check (osm_names is null or osm_names between 0 and 6000),  -- names seeded into cell_places; null: not seeded
  osm_date date                                                                 -- date of the OpenStreetMap extract
);
alter table public.cell_admin enable row level security;
create policy "cell_admin_read" on public.cell_admin for select to anon, authenticated using (true);
grant select on public.cell_admin to anon, authenticated;
