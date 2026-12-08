-- Species poached where iNaturalist leaves them open. Public, read-only through the Data API; changed only by migrations.
create table public.watchlist (
  id bigint generated always as identity primary key,
  taxon text not null,
  south double precision, west double precision, north double precision, east double precision,
  why text not null,
  source text not null
);
alter table public.watchlist enable row level security;
create policy "watchlist_read" on public.watchlist for select to anon, authenticated using (true);
grant select on public.watchlist to anon, authenticated;
insert into public.watchlist (taxon, south, west, north, east, why, source) values
 ('Dudleya', 32.5, -124.5, 42.0, -114.1, 'Dudleya succulents are dug up on the California coast for export', 'California Department of Fish and Wildlife, Dudleya poaching cases 2018-2021'),
 ('Dionaea muscipula', null, null, null, null, 'Venus flytrap poaching is a felony in North Carolina', 'N.C. General Statute 14-129.3 (2014)'),
 ('Panax quinquefolius', null, null, null, null, 'wild American ginseng is dug illegally across its range', 'CITES Appendix II'),
 ('Cypripedium', null, null, null, null, 'lady''s-slipper orchids are dug up and sold; most never survive the move', 'CITES Appendix II (all Orchidaceae)'),
 ('Ariocarpus', null, null, null, null, 'living-rock cacti are collected from the wild for the plant trade', 'CITES Appendix I'),
 ('Pediocactus', null, null, null, null, 'small cacti dug for collectors', 'US Endangered Species Act listings'),
 ('Sclerocactus', null, null, null, null, 'small cacti dug for collectors', 'US Endangered Species Act listings');

-- One row that a daily job touches, so the free-plan backend never sits idle for 7 days during judging.
create table public.heartbeat (id integer primary key check (id = 1), beat_at timestamptz not null default now(), beats bigint not null default 0);
insert into public.heartbeat (id) values (1);
alter table public.heartbeat enable row level security;
create policy "heartbeat_read" on public.heartbeat for select to anon, authenticated using (true);
grant select on public.heartbeat to anon, authenticated;
create function public.beat() returns timestamptz language sql volatile security definer set search_path = ''
  as $$ update public.heartbeat set beat_at = now(), beats = beats + 1 where id = 1 returning beat_at $$;
revoke execute on function public.beat() from public;
grant execute on function public.beat() to anon, authenticated;

-- Public counts over private rows: how many finds keep a hidden point, without revealing any.
create function public.find_stats() returns table (finds bigint, hidden_points bigint, invited_viewers bigint)
language sql stable security definer set search_path = ''
as $$ select (select count(*) from public.finds where is_public), (select count(*) from public.find_secrets), (select count(*) from public.find_viewers) $$;
revoke execute on function public.find_stats() from public;
grant execute on function public.find_stats() to anon, authenticated;
