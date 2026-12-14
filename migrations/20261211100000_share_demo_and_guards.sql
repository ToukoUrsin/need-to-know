-- Share a find: the demo accounts, the sample find, and tighter guards (2026-12-11).
-- 1. Two shared demo accounts have public passwords on purpose (in src/pages/Find.tsx): a signed-in stranger who was invited
--    nowhere, and an invited friend who was invited to the sample find only. They can read, and nothing else: they cannot save
--    finds, keep account checks, accept invites or add names to the shared names cache.
-- 2. remember_places gets a per-account daily cap on names as well as on calls.
-- 3. finds.demo marks the sample find; only a seed run can set it, and anyone can read it.

create table public.demo_accounts (
  email text primary key check (email ~ '^[a-z0-9.+-]+@example\.com$'),
  role text not null check (role in ('stranger', 'friend'))
);
alter table public.demo_accounts enable row level security;
-- no policies and no grants: the API can neither read nor write it
insert into public.demo_accounts (email, role) values
  ('shared-stranger@example.com', 'stranger'),
  ('demo-invited-friend@example.com', 'friend')
on conflict do nothing;

create or replace function public.is_demo_account(uid text) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid is not null and exists (select 1 from auth."user" u join public.demo_accounts d on d.email = lower(u.email) where u.id = uid)
$$;
revoke execute on function public.is_demo_account(text) from public, anon, authenticated;

-- the sample find: readable by everyone, set only by a seed run (no insert or update grant)
alter table public.finds add column if not exists demo boolean not null default false;
grant select (demo) on public.finds to anon, authenticated;

-- Row caps, now also: a demo account saves nothing.
create or replace function public.limit_rows() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.is_demo_account(new.owner_id) then
    raise exception 'demo_account_read_only' using errcode = 'P0001', hint = 'The shared demo accounts can read, not save. Create your own account to save a find.';
  end if;
  if tg_table_name = 'inat_checks' and (select count(*) from public.inat_checks where owner_id = new.owner_id) >= 20 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  if tg_table_name = 'finds' and (select count(*) from public.finds where owner_id = new.owner_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  if tg_table_name = 'find_invites' and (select count(*) from public.find_invites where owner_id = new.owner_id and created_at > now() - interval '1 day') >= 100 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists find_invites_limit on public.find_invites;
create trigger find_invites_limit before insert on public.find_invites for each row execute function public.limit_rows();

-- Accept an invite: unchanged, except that a demo account cannot accept one (its password is public, so whatever it can see,
-- everyone can). The row lock makes two accepts of the same link at the same moment queue: exactly one gets in.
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
  if not found or inv.expires_at < now() or inv.uses_left < 1 then raise exception 'this invite has expired or was already used' using errcode = 'P0002'; end if;
  if inv.owner_id = me then return inv.find_id; end if;
  insert into public.find_viewers (find_id, viewer_id, owner_id) values (inv.find_id, me, inv.owner_id) on conflict do nothing;
  update public.find_invites set uses_left = uses_left - 1 where token = invite;
  return inv.find_id;
end $$;
revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated;

-- The names cache: demo accounts add nothing, and each account adds at most 40 squares and 12,000 names a day.
alter table public.place_writes add column if not exists names integer not null default 0;

create or replace function public.remember_places(cell text, places jsonb) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  s double precision; w double precision; added integer; uid text := auth.uid(); n integer; total integer;
begin
  if uid is null then return 0; end if;
  if cell !~ '^-?[0-9]{1,4}:-?[0-9]{1,4}$' or jsonb_typeof(places) <> 'array' or jsonb_array_length(places) > 3000 then return 0; end if;
  if public.is_demo_account(uid) then return 0; end if;
  if exists (select 1 from public.cell_admin a where a.cell_id = cell and a.osm_names is not null) then return 0; end if;
  if (select count(*) from public.cell_places where cell_id = cell) >= 6000 then return 0; end if;
  insert into public.place_writes as p (user_id, day, calls) values (uid, current_date, 1)
    on conflict (user_id, day) do update set calls = p.calls + 1
    returning calls, p.names into n, total;
  if n > 40 or total >= 12000 then return 0; end if;
  s := split_part(cell, ':', 1)::integer * 0.2; w := split_part(cell, ':', 2)::integer * 0.2;
  insert into public.cell_places (cell_id, source, name, kind, lat, lon, bbox, added_by)
  select cell, x.source, x.name, left(coalesce(x.kind, x.source), 40), x.lat, x.lon,
         case when x.bbox is not null and cardinality(x.bbox) = 4 then x.bbox end, uid
  from (select * from jsonb_to_recordset(places) as r(source text, name text, kind text, lat double precision, lon double precision, bbox double precision[])
        limit greatest(0, 12000 - total)) as x
  where x.source in ('osm', 'wikipedia') and length(x.name) between 2 and 160
    and x.lat between s - 0.3 and s + 0.5 and x.lon between w - 0.5 and w + 0.7
  on conflict do nothing;
  get diagnostics added = row_count;
  update public.place_writes set names = names + added where user_id = uid and day = current_date;
  return added;
end $$;
revoke execute on function public.remember_places(text, jsonb) from public, anon;
grant execute on function public.remember_places(text, jsonb) to authenticated;
