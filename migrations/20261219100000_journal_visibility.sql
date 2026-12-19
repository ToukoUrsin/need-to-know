-- Journal visibility (2026-12-19). A journal page lists every find of one account: their dates and squares together are a list of
-- places to search, even when each find alone hides its point. So a journal is private unless its keeper says otherwise:
--   private  (the default): only the keeper and the journal's members read the page or learn which finds are in it;
--   unlisted: anyone with the link to its id reads it; it is listed nowhere, its address (handle) does not open it, and the page
--             tells search engines not to index it;
--   public:   anyone reads it, by its id or its address.
-- Row level security and the definer functions decide it, not the page:
-- 1. journals: a row is readable when the journal is public, or the caller keeps it or is a member. Unlisted journals cannot be
--    listed or looked up by address through the table; open_journal() opens one by its id.
-- 2. finds.journal_id is no longer readable: it tied every public find of an account together, whatever the journal's setting.
--    journal_find_ids() gives a journal's finds to those who may open the journal; find_journal() gives a find's journal to
--    those who may see it from the find's page (public, or kept, or a member; an unlisted journal's link is not handed out by
--    its finds).
-- 3. The sample journal stays public (labelled sample; its finds are in public gardens). Every other journal so far becomes private.

alter table public.journals add column if not exists visibility text not null default 'private'
  check (visibility in ('private', 'unlisted', 'public'));
update public.journals set visibility = 'public' where demo;
grant select (visibility) on public.journals to anon, authenticated;
grant update (visibility) on public.journals to authenticated;

-- the caller is a member of the journal (and the membership has not expired); false when signed out
create function public.journal_member(jid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.journal_members m
    where m.journal_id = jid and m.viewer_id = (select auth.uid()) and (m.expires_at is null or m.expires_at > now()))
$$;
revoke execute on function public.journal_member(uuid) from public;
grant execute on function public.journal_member(uuid) to anon, authenticated;

drop policy if exists journals_read on public.journals;
create policy journals_read on public.journals for select to anon, authenticated
  using (visibility = 'public' or owner_id = (select auth.uid()) or public.journal_member(id));

revoke select (journal_id) on public.finds from anon, authenticated;

-- The journal a link opens: by its id, any journal the caller may read plus an unlisted one (its id is its link); by its address
-- only a public one, or the caller's own, or one it is a member of. A private journal of someone else gives no row, so the page
-- cannot tell it from a wrong address.
create function public.open_journal(key text)
returns table (id uuid, handle text, title text, created_at timestamptz, expires_at timestamptz, demo boolean, visibility text, mine boolean, member boolean)
language sql stable security definer set search_path = '' as $$
  select j.id, j.handle, j.title, j.created_at, j.expires_at, j.demo, j.visibility,
    coalesce(j.owner_id = (select auth.uid()), false), public.journal_member(j.id)
  from public.journals j
  where (j.id::text = lower(key) or j.handle = lower(key))
    and (j.expires_at is null or j.expires_at > now())
    and (j.visibility = 'public' or j.owner_id = (select auth.uid()) or public.journal_member(j.id)
         or (j.visibility = 'unlisted' and j.id::text = lower(key)))
$$;
revoke execute on function public.open_journal(text) from public;
grant execute on function public.open_journal(text) to anon, authenticated;

-- The finds of a journal the caller may open, oldest first: ids only. The public half is then read from finds, where the finds'
-- own policies still apply; a find its owner made private is left out unless the caller keeps the journal or is a member.
create function public.journal_find_ids(jid uuid)
returns table (find_id uuid)
language sql stable security definer set search_path = '' as $$
  select f.id from public.finds f join public.journals j on j.id = f.journal_id
  where j.id = jid
    and (j.expires_at is null or j.expires_at > now()) and (f.expires_at is null or f.expires_at > now())
    and (j.visibility in ('public', 'unlisted') or j.owner_id = (select auth.uid()) or public.journal_member(j.id))
    and (f.is_public or j.owner_id = (select auth.uid()) or public.journal_member(j.id))
  order by f.created_at, f.id
$$;
revoke execute on function public.journal_find_ids(uuid) from public;
grant execute on function public.journal_find_ids(uuid) to anon, authenticated;

-- A find's journal, for the line above the find's title ("Bog notes No. 03") and the share step: only when the caller may see the
-- find and may open the journal from it (public, or the caller keeps it or is a member). no: the find's place in the journal.
create function public.find_journal(fid uuid)
returns table (id uuid, handle text, title text, created_at timestamptz, expires_at timestamptz, demo boolean, visibility text, no integer, finds integer, mine boolean)
language sql stable security definer set search_path = '' as $$
  select j.id, j.handle, j.title, j.created_at, j.expires_at, j.demo, j.visibility,
    (select count(*)::int from public.finds g where g.journal_id = j.id and (g.expires_at is null or g.expires_at > now())
       and (g.created_at < f.created_at or (g.created_at = f.created_at and g.id <= f.id))),
    (select count(*)::int from public.finds g where g.journal_id = j.id and (g.expires_at is null or g.expires_at > now())),
    coalesce(j.owner_id = (select auth.uid()), false)
  from public.finds f join public.journals j on j.id = f.journal_id
  where f.id = fid
    and (f.expires_at is null or f.expires_at > now()) and (j.expires_at is null or j.expires_at > now())
    and (j.visibility = 'public' or j.owner_id = (select auth.uid()) or public.journal_member(j.id))
    and (f.is_public or f.owner_id = (select auth.uid()) or public.journal_member(j.id)
         or exists (select 1 from public.find_viewers v where v.find_id = f.id and v.viewer_id = (select auth.uid())
                    and (v.expires_at is null or v.expires_at > now())))
$$;
revoke execute on function public.find_journal(uuid) from public;
grant execute on function public.find_journal(uuid) to anon, authenticated;
