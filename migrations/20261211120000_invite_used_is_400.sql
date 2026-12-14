-- A used or expired invite answered HTTP 500 (errcode P0002 is not mapped by the Data API). Raise P0001 instead, which
-- the Data API returns as HTTP 400 with the same message. Nothing else changes.
create or replace function public.accept_invite(invite uuid) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me text := (select auth.uid());
  inv public.find_invites%rowtype;
begin
  if me is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if public.is_demo_account(me) then raise exception 'a shared demo account cannot accept invites' using errcode = '42501'; end if;
  select * into inv from public.find_invites where token = invite for update;
  if not found or inv.expires_at < now() or inv.uses_left < 1 then raise exception 'this invite has expired or was already used' using errcode = 'P0001'; end if;
  if inv.owner_id = me then return inv.find_id; end if;
  insert into public.find_viewers (find_id, viewer_id, owner_id) values (inv.find_id, me, inv.owner_id) on conflict do nothing;
  update public.find_invites set uses_left = uses_left - 1 where token = invite;
  return inv.find_id;
end $$;
revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated;
