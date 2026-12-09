-- The English Wikipedia articles a live geosearch returns for a stored US cell are stored in cell_places too (source
-- 'wikipedia', built offline from the enwiki geo_tags and page dumps by ops/seed/wiki-cells.py), so a check there asks
-- Wikipedia nothing. wiki_names marks a cell's stored list as complete, as osm_names does for OpenStreetMap.
-- "if not exists": the seed load adds the same columns before it writes the counts.
alter table public.cell_admin add column if not exists wiki_names integer check (wiki_names is null or wiki_names between 0 and 6000);  -- articles seeded; null: ask live
alter table public.cell_admin add column if not exists wiki_date date;                                                                    -- date of the enwiki dump
