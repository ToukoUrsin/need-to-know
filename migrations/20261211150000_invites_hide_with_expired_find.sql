-- The RESTRICTIVE policy on find_invites looked up the find through the caller's own view of finds, where an expired find is
-- already hidden, so "no expired find" was always true and the owner still listed the invites of an expired demo find
-- (scripts/sandbox-checks.ts, check 17). The lookup now goes through a definer function that sees the row.
create or replace function public.find_expired(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.finds f where f.id = fid and f.expires_at is not null and f.expires_at <= now())
$$;
revoke execute on function public.find_expired(uuid) from public, anon;
grant execute on function public.find_expired(uuid) to authenticated;

drop policy if exists find_invites_not_expired on public.find_invites;
create policy find_invites_not_expired on public.find_invites as restrictive for all to anon, authenticated
  using (not public.find_expired(find_id));
