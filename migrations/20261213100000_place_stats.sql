-- How many place names the database holds, for the /evidence page: one row, counted in the database, read by anyone.
-- Counting 3.6 million rows takes seconds, so the count is taken here (at deploy) and again after each seed load
-- (ops/seed/load.sh calls refresh_place_stats), not on every page view. counted_at says when.
create table public.place_stats (
  id integer primary key default 1 check (id = 1),
  place_names bigint not null,
  squares integer not null,
  counted_at timestamptz not null default now()
);
alter table public.place_stats enable row level security;
create policy "place_stats_read" on public.place_stats for select to anon, authenticated using (true);
grant select on public.place_stats to anon, authenticated;

-- place_names: every row of cell_places (seeded, and names saved by checks since); squares: the squares whose area names
-- were seeded (cell_admin), the squares a US check reads from the database
create function public.refresh_place_stats() returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.place_stats (id, place_names, squares, counted_at)
  select 1, (select count(*) from public.cell_places), (select count(*) from public.cell_admin), now()
  on conflict (id) do update set place_names = excluded.place_names, squares = excluded.squares, counted_at = excluded.counted_at;
$$;
revoke execute on function public.refresh_place_stats() from public, anon, authenticated;

select public.refresh_place_stats();
