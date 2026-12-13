-- The database's own size, for the /evidence page: read live on every view. pg_database_size adds up the size of the
-- database's files; it reads no table rows, so it is cheap. The function runs as its owner so the anonymous role needs
-- no CONNECT-level rights of its own; it returns one number and takes no input.
create function public.db_bytes() returns bigint
language sql stable security definer set search_path = '' as $$
  select pg_catalog.pg_database_size(pg_catalog.current_database());
$$;
revoke execute on function public.db_bytes() from public;
grant execute on function public.db_bytes() to anon, authenticated;

create view public.db_stats with (security_invoker = true) as
  select public.db_bytes() as db_bytes, now() as read_at;
grant select on public.db_stats to anon, authenticated;
