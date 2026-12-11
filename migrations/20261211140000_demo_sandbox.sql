-- Try sharing as a demo (2026-12-11): a throwaway account with no e-mail, whose finds, points, invites and viewers live at
-- most 24 hours.
-- 1. A sandbox account is any account whose e-mail is ntk-sandbox-<uuid>@example.com. The browser makes one with a random
--    password it never shows (src/sandbox.ts). The address cannot receive mail, so nothing is sent to anyone.
-- 2. Every find a sandbox account saves gets expires_at = now() + 24 h, set by a trigger (the API has no grant on the column);
--    its point and its viewers carry the same expiry, and an invite to it never outlives it.
-- 3. RESTRICTIVE policies hide an expired row from everyone, owner included, before any cleanup runs.
-- 4. beat(), called by page views at most once per 10 minutes, deletes the expired rows. No pg_cron.
-- 5. A sandbox account older than 24 h can save nothing more; a sandbox account accepts only invites to sandbox finds, adds
--    nothing to the shared names cache, keeps no account checks, and saves at most 3 finds and 10 invites. At most 300
--    sandbox finds are alive at once.
-- The auth rows of old sandbox accounts stay (the app role cannot delete from auth); they hold no data and no one knows
-- their passwords.

create or replace function public.is_sandbox_account(uid text) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid is not null and exists (select 1 from auth."user" u where u.id = uid and lower(u.email) ~ '^ntk-sandbox-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@example\.com$')
$$;
revoke execute on function public.is_sandbox_account(text) from public, anon, authenticated;

alter table public.finds add column if not exists expires_at timestamptz;
alter table public.find_secrets add column if not exists expires_at timestamptz;
alter table public.find_viewers add column if not exists expires_at timestamptz;
grant select (expires_at) on public.finds to anon, authenticated;
grant select (expires_at) on public.find_secrets to authenticated;
grant select (expires_at) on public.find_viewers to authenticated;
create index if not exists finds_expires_at on public.finds (expires_at) where expires_at is not null;
create index if not exists find_viewers_expires_at on public.find_viewers (expires_at) where expires_at is not null;

create or replace function public.set_expiry() returns trigger language plpgsql security definer set search_path = '' as $$
declare fexp timestamptz;
begin
  if tg_table_name = 'finds' then
    new.expires_at := case when public.is_sandbox_account(new.owner_id) then now() + interval '24 hours' end;
    return new;
  end if;
  select f.expires_at into fexp from public.finds f where f.id = new.find_id;
  if tg_table_name = 'find_invites' then
    if fexp is not null then new.expires_at := least(coalesce(new.expires_at, fexp), fexp); end if;
  else
    new.expires_at := fexp;
  end if;
  return new;
end $$;
drop trigger if exists finds_expiry on public.finds;
create trigger finds_expiry before insert on public.finds for each row execute function public.set_expiry();
drop trigger if exists find_secrets_expiry on public.find_secrets;
create trigger find_secrets_expiry before insert on public.find_secrets for each row execute function public.set_expiry();
drop trigger if exists find_viewers_expiry on public.find_viewers;
create trigger find_viewers_expiry before insert on public.find_viewers for each row execute function public.set_expiry();
drop trigger if exists find_invites_expiry on public.find_invites;
create trigger find_invites_expiry before insert on public.find_invites for each row execute function public.set_expiry();

drop policy if exists finds_not_expired on public.finds;
create policy finds_not_expired on public.finds as restrictive for all to anon, authenticated
  using (expires_at is null or expires_at > now());
drop policy if exists find_secrets_not_expired on public.find_secrets;
create policy find_secrets_not_expired on public.find_secrets as restrictive for all to anon, authenticated
  using (expires_at is null or expires_at > now());
drop policy if exists find_viewers_not_expired on public.find_viewers;
create policy find_viewers_not_expired on public.find_viewers as restrictive for all to anon, authenticated
  using (expires_at is null or expires_at > now());
drop policy if exists find_invites_not_expired on public.find_invites;
create policy find_invites_not_expired on public.find_invites as restrictive for all to anon, authenticated
  using (not exists (select 1 from public.finds f where f.id = find_invites.find_id and f.expires_at is not null and f.expires_at <= now()));

-- Row caps (unchanged), plus the sandbox rules.
create or replace function public.limit_rows() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.is_demo_account(new.owner_id) then
    raise exception 'demo_account_read_only' using errcode = 'P0001', hint = 'The shared demo accounts can read, not save. Create your own account to save a find.';
  end if;
  if public.is_sandbox_account(new.owner_id) then
    if tg_table_name = 'inat_checks' then
      raise exception 'sandbox_saves_no_checks' using errcode = 'P0001', hint = 'A demo account keeps no account checks.';
    end if;
    if exists (select 1 from auth."user" u where u.id = new.owner_id and u."createdAt" < now() - interval '24 hours') then
      raise exception 'sandbox_expired' using errcode = 'P0001', hint = 'This demo account is more than 24 hours old. Start a new demo.';
    end if;
    if tg_table_name = 'finds' and ((select count(*) from public.finds where owner_id = new.owner_id) >= 3
        or (select count(*) from public.finds where expires_at > now()) >= 300) then
      raise exception 'too_many_rows' using errcode = 'P0001', hint = 'A demo account saves at most 3 finds.';
    end if;
    if tg_table_name = 'find_invites' and (select count(*) from public.find_invites where owner_id = new.owner_id) >= 10 then
      raise exception 'too_many_rows' using errcode = 'P0001';
    end if;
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

-- Accept an invite: as before, and a sandbox account accepts only an invite to a sandbox find.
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
  if not found or inv.expires_at < now() or inv.uses_left < 1
     or exists (select 1 from public.finds f where f.id = inv.find_id and f.expires_at <= now()) then
    raise exception 'this invite has expired or was already used' using errcode = 'P0001';
  end if;
  if public.is_sandbox_account(me) and not exists (select 1 from public.finds f where f.id = inv.find_id and f.expires_at is not null) then
    raise exception 'a demo guest can open only demo invites' using errcode = '42501';
  end if;
  if inv.owner_id = me then return inv.find_id; end if;
  insert into public.find_viewers (find_id, viewer_id, owner_id) values (inv.find_id, me, inv.owner_id) on conflict do nothing;
  update public.find_invites set uses_left = uses_left - 1 where token = invite;
  return inv.find_id;
end $$;
revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated;

-- The names cache: as before, and sandbox accounts add nothing.
create or replace function public.remember_places(cell text, places jsonb) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  s double precision; w double precision; added integer; uid text := auth.uid(); n integer; total integer;
begin
  if uid is null then return 0; end if;
  if cell !~ '^-?[0-9]{1,4}:-?[0-9]{1,4}$' or jsonb_typeof(places) <> 'array' or jsonb_array_length(places) > 3000 then return 0; end if;
  if public.is_demo_account(uid) or public.is_sandbox_account(uid) then return 0; end if;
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

-- The heartbeat (at most one write per 10 minutes) also deletes what has expired. Deleting a find deletes its point,
-- invites and viewers (on delete cascade).
create or replace function public.beat() returns timestamptz language plpgsql volatile security definer set search_path = '' as $$
declare b timestamptz;
begin
  update public.heartbeat set beat_at = now(), beats = beats + 1
    where id = 1 and beat_at < now() - interval '10 minutes' returning beat_at into b;
  if b is not null then
    delete from public.finds where expires_at is not null and expires_at <= now();
    delete from public.find_viewers where expires_at is not null and expires_at <= now();
    delete from public.find_secrets where expires_at is not null and expires_at <= now();
    return b;
  end if;
  return (select beat_at from public.heartbeat where id = 1);
end $$;
