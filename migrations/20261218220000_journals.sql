-- Field journals (2026-12-18). Every account has one journal: a public page listing its finds (/j/<handle or id>).
-- One journal invite opens the exact point of every find in that journal, including finds added later, for the account
-- that accepts it. Row level security decides it, by journal membership:
-- 1. journals: public (title, handle), owner_id not readable. A journal is made by the database the first time its owner
--    saves a find or asks for it (my_journal()); nobody inserts one through the API. The owner may rename it.
-- 2. finds.journal_id: set by a trigger from the find's owner, never by the client (no grant).
-- 3. journal_members / journal_invites: as find_viewers / find_invites, one level up. An invite works once by default.
-- 4. find_secrets gets one more SELECT policy: a member of the find's journal reads its point. finds gets the same for a
--    find its owner made private. Both ask a definer function, so the check sees the membership row, not the caller's view.
-- 5. Demo accounts read and save nothing new; sandbox ("Try sharing as a demo") journals live as long as their finds,
--    and a sandbox account opens only sandbox journal invites. beat() deletes expired journals with the rest.
-- 6. A third shared demo account, a member of the sample journal only (password public on purpose, src/demo.ts).

alter table public.demo_accounts drop constraint if exists demo_accounts_role_check;
alter table public.demo_accounts add constraint demo_accounts_role_check check (role in ('stranger', 'friend', 'member'));
insert into public.demo_accounts (email, role) values ('demo-journal-member@example.com', 'member') on conflict do nothing;

create table public.journals (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null unique,
  handle text unique check (handle ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'),
  title text not null default '' check (length(title) <= 80 and not public.has_coordinates(title)),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  demo boolean not null default false
);
create index journals_expires_at on public.journals (expires_at) where expires_at is not null;
alter table public.journals enable row level security;
create policy journals_read on public.journals for select to anon, authenticated using (true);
create policy journals_owner_update on public.journals for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy journals_not_expired on public.journals as restrictive for all to anon, authenticated
  using (expires_at is null or expires_at > now());
grant select (id, handle, title, created_at, expires_at, demo) on public.journals to anon, authenticated;
grant update (handle, title) on public.journals to authenticated;

alter table public.finds add column if not exists journal_id uuid references public.journals (id) on delete set null;
create index if not exists finds_journal_idx on public.finds (journal_id);
grant select (journal_id) on public.finds to anon, authenticated;

create table public.journal_members (
  journal_id uuid not null references public.journals (id) on delete cascade,
  viewer_id text not null,
  owner_id text not null,
  added_at timestamptz not null default now(),
  expires_at timestamptz,
  primary key (journal_id, viewer_id)
);
create index journal_members_viewer_idx on public.journal_members (viewer_id);
alter table public.journal_members enable row level security;
create policy journal_members_see_own on public.journal_members for select to authenticated
  using (viewer_id = (select auth.uid()) or owner_id = (select auth.uid()));
create policy journal_members_owner_removes on public.journal_members for delete to authenticated using (owner_id = (select auth.uid()));
create policy journal_members_not_expired on public.journal_members as restrictive for all to anon, authenticated
  using (expires_at is null or expires_at > now());
grant select, delete on public.journal_members to authenticated;

create table public.journal_invites (
  token uuid primary key default gen_random_uuid(),
  journal_id uuid not null references public.journals (id) on delete cascade,
  owner_id text not null default auth.uid(),
  label text not null default '' check (length(label) <= 120),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  uses_left integer not null default 1 check (uses_left between 0 and 20)
);
create index journal_invites_journal_idx on public.journal_invites (journal_id);
alter table public.journal_invites enable row level security;

-- the definer helpers: they read the rows a caller's own view may hide, and answer only about the caller
create function public.owns_journal(jid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.journals j where j.id = jid and j.owner_id = (select auth.uid()))
$$;
revoke execute on function public.owns_journal(uuid) from public, anon;
grant execute on function public.owns_journal(uuid) to authenticated;

create function public.journal_member_of_find(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.finds f
    join public.journal_members m on m.journal_id = f.journal_id
    join public.journals j on j.id = f.journal_id
    where f.id = fid and m.viewer_id = (select auth.uid())
      and (m.expires_at is null or m.expires_at > now()) and (j.expires_at is null or j.expires_at > now()))
$$;
revoke execute on function public.journal_member_of_find(uuid) from public, anon;
grant execute on function public.journal_member_of_find(uuid) to authenticated;

create policy journal_invites_owner_select on public.journal_invites for select to authenticated using (owner_id = (select auth.uid()));
create policy journal_invites_owner_insert on public.journal_invites for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.owns_journal(journal_id));
create policy journal_invites_owner_delete on public.journal_invites for delete to authenticated using (owner_id = (select auth.uid()));
create policy journal_invites_not_expired on public.journal_invites as restrictive for all to anon, authenticated
  using (expires_at > now());
grant select, delete on public.journal_invites to authenticated;
grant insert (token, journal_id, label, uses_left) on public.journal_invites to authenticated;

-- the new read paths for members
create policy secret_journal_member on public.find_secrets for select to authenticated using (public.journal_member_of_find(find_id));
create policy finds_read_journal_member on public.finds for select to authenticated using (public.journal_member_of_find(id));

-- an account's journal, made on first use; a sandbox account's journal lives as long as its newest find
create function public.ensure_journal(uid text, until timestamptz) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare jid uuid;
begin
  insert into public.journals (owner_id, expires_at)
    values (uid, case when public.is_sandbox_account(uid) then coalesce(until, now() + interval '24 hours') end)
    on conflict (owner_id) do nothing;
  update public.journals set expires_at = greatest(expires_at, until)
    where owner_id = uid and expires_at is not null and until is not null and until > expires_at;
  select id into jid from public.journals where owner_id = uid;
  return jid;
end $$;
revoke execute on function public.ensure_journal(text, timestamptz) from public, anon, authenticated;

create function public.find_into_journal() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.journal_id := public.ensure_journal(new.owner_id, new.expires_at);
  return new;
end $$;
-- named to run after finds_expiry and finds_limit (BEFORE triggers fire in name order)
create trigger finds_zz_journal before insert on public.finds for each row execute function public.find_into_journal();

-- existing finds go into their owners' journals (no sandbox find is older than a day; they get the same expiry)
do $$
declare r record;
begin
  for r in select owner_id, max(expires_at) as until from public.finds where journal_id is null group by owner_id loop
    update public.finds set journal_id = public.ensure_journal(r.owner_id, r.until) where owner_id = r.owner_id and journal_id is null;
  end loop;
end $$;

-- "your journal": the signed-in account's journal id, made if it has none. Shared demo accounts have none.
create function public.my_journal() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me text := (select auth.uid());
begin
  if me is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if public.is_demo_account(me) then raise exception 'a shared demo account has no journal' using errcode = '42501'; end if;
  return public.ensure_journal(me, null);
end $$;
revoke execute on function public.my_journal() from public, anon;
grant execute on function public.my_journal() to authenticated;

-- invites: never outlive a sandbox journal; demo accounts make none; caps as for find invites
create function public.journal_invite_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare jexp timestamptz;
begin
  if public.is_demo_account(new.owner_id) then
    raise exception 'demo_account_read_only' using errcode = 'P0001', hint = 'The shared demo accounts can read, not save.';
  end if;
  select j.expires_at into jexp from public.journals j where j.id = new.journal_id;
  if jexp is not null then new.expires_at := least(new.expires_at, jexp); end if;
  if public.is_sandbox_account(new.owner_id) and (select count(*) from public.journal_invites where owner_id = new.owner_id) >= 10 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  if (select count(*) from public.journal_invites where owner_id = new.owner_id and created_at > now() - interval '1 day') >= 100 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger journal_invites_guard before insert on public.journal_invites for each row execute function public.journal_invite_guard();

-- Accept a journal invite: the caller becomes a member of the whole journal. As accept_invite: the row lock makes two
-- accepts of one link queue, so exactly one gets in; demo accounts cannot accept; a sandbox account accepts only a
-- sandbox journal's invite.
create function public.accept_journal_invite(invite uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  me text := (select auth.uid());
  inv public.journal_invites%rowtype;
  jexp timestamptz;
begin
  if me is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if public.is_demo_account(me) then raise exception 'a shared demo account cannot accept invites' using errcode = '42501'; end if;
  select * into inv from public.journal_invites where token = invite for update;
  select j.expires_at into jexp from public.journals j where j.id = inv.journal_id;
  if inv.token is null or inv.expires_at < now() or inv.uses_left < 1 or (jexp is not null and jexp <= now()) then
    raise exception 'this invite has expired or was already used' using errcode = 'P0001';
  end if;
  if public.is_sandbox_account(me) and jexp is null then
    raise exception 'a demo guest can open only demo invites' using errcode = '42501';
  end if;
  if inv.owner_id = me then return inv.journal_id; end if;
  insert into public.journal_members (journal_id, viewer_id, owner_id, expires_at) values (inv.journal_id, me, inv.owner_id, jexp)
    on conflict do nothing;
  update public.journal_invites set uses_left = uses_left - 1 where token = invite;
  return inv.journal_id;
end $$;
revoke execute on function public.accept_journal_invite(uuid) from public, anon;
grant execute on function public.accept_journal_invite(uuid) to authenticated;

-- a used-up journal invite asked about by the account that used it: the journal id (as invite_opened_by_me)
create function public.journal_invite_opened_by_me(invite uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select i.journal_id from public.journal_invites i
  join public.journal_members m on m.journal_id = i.journal_id and m.viewer_id = (select auth.uid())
  join public.journals j on j.id = i.journal_id
  where i.token = invite and (m.expires_at is null or m.expires_at > now()) and (j.expires_at is null or j.expires_at > now())
  limit 1
$$;
revoke execute on function public.journal_invite_opened_by_me(uuid) from public, anon;
grant execute on function public.journal_invite_opened_by_me(uuid) to authenticated;

-- the heartbeat also deletes expired journals (their members and invites go with them)
create or replace function public.beat() returns timestamptz language plpgsql volatile security definer set search_path = '' as $$
declare b timestamptz;
begin
  update public.heartbeat set beat_at = now(), beats = beats + 1
    where id = 1 and beat_at < now() - interval '10 minutes' returning beat_at into b;
  if b is not null then
    delete from public.finds where expires_at is not null and expires_at <= now();
    delete from public.find_viewers where expires_at is not null and expires_at <= now();
    delete from public.find_secrets where expires_at is not null and expires_at <= now();
    delete from public.journals where expires_at is not null and expires_at <= now();
    delete from public.journal_members where expires_at is not null and expires_at <= now();
    delete from public.journal_invites where expires_at <= now() - interval '30 days';
    return b;
  end if;
  return (select beat_at from public.heartbeat where id = 1);
end $$;
