-- The heartbeat writes at most once every 10 minutes, however many page views call it.
create or replace function public.beat() returns timestamptz language sql volatile security definer set search_path = '' as $$
  with u as (update public.heartbeat set beat_at = now(), beats = beats + 1
             where id = 1 and beat_at < now() - interval '10 minutes' returning beat_at)
  select coalesce((select beat_at from u), (select beat_at from public.heartbeat where id = 1))
$$;

-- An invited viewer also reads the public half of a find its owner later made private.
create policy "finds_read_invited" on public.finds for select to authenticated
  using (exists (select 1 from public.find_viewers v where v.find_id = finds.id and v.viewer_id = (select auth.uid())));
