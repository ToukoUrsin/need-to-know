-- Checks of already-posted iNaturalist observations, kept for the Need to Know account that ran them.
-- Which posts of an account name the spot is exactly what a digger wants, so the row is readable by its owner only, and only once
-- the account holder proved the iNaturalist account is theirs (a one-time code in the profile). Nobody else, signed in or not, reads it.
create table public.inat_checks (
  owner_id text not null default auth.uid(),
  inat_login text not null check (inat_login ~ '^[A-Za-z0-9_-]{1,40}$'),
  verified_at timestamptz not null default now(),
  checked_at timestamptz not null default now(),
  notes_checked integer not null default 0 check (notes_checked between 0 and 1000),
  notes_leaking integer not null default 0 check (notes_leaking between 0 and 1000),
  leaking_ids bigint[] not null default '{}' check (cardinality(leaking_ids) <= 1000),
  primary key (owner_id, inat_login)
);
alter table public.inat_checks enable row level security;
create policy "inat_checks_owner_all" on public.inat_checks for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant select, insert, update, delete on public.inat_checks to authenticated;

-- One account cannot fill the database: at most 20 linked iNaturalist accounts, and at most 30 saved finds a day.
create or replace function public.limit_rows() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'inat_checks' and (select count(*) from public.inat_checks where owner_id = new.owner_id) >= 20 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  if tg_table_name = 'finds' and (select count(*) from public.finds where owner_id = new.owner_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger inat_checks_limit before insert on public.inat_checks for each row execute function public.limit_rows();
create trigger finds_limit before insert on public.finds for each row execute function public.limit_rows();
