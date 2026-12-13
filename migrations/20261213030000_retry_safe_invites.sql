-- Writes the app may send twice after a network failure (src/retryFetch.ts).
-- 1. The app makes an invite's token itself, so a second copy of the same insert is refused by the primary key instead of
--    making a second link. The token is still a random UUID (crypto.randomUUID); an owner who picks a weak one weakens only
--    their own find. The insert policy (owner of the find), the row caps and the expiry trigger are unchanged.
grant insert (token) on public.find_invites to authenticated;

-- 2. An invite that is used up, asked about by the account that used it: the find id, so a viewer who opens the link again,
--    or whose first try was answered while the connection dropped, lands on the find instead of "already used". It answers
--    only an account that is already a viewer of that find (so it tells nobody anything new) and changes nothing.
--    accept_invite itself is unchanged: two people racing for one link still end with one winner.
create or replace function public.invite_opened_by_me(invite uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select i.find_id
  from public.find_invites i
  join public.find_viewers v on v.find_id = i.find_id and v.viewer_id = (select auth.uid())
  join public.finds f on f.id = i.find_id
  where i.token = invite
    and (v.expires_at is null or v.expires_at > now())
    and (f.expires_at is null or f.expires_at > now())
  limit 1
$$;
revoke execute on function public.invite_opened_by_me(uuid) from public, anon;
grant execute on function public.invite_opened_by_me(uuid) to authenticated;
