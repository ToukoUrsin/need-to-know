-- Need to Know: a find has a public half (finds) and a secret half (find_secrets).
-- The public half holds the 0.2 degree grid cell, never a point. The secret half holds the exact point and the original caption,
-- and row level security gives it only to the owner and to the people the owner invited.

create table public.finds (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid(),
  created_at timestamptz not null default now(),
  taxon_id integer,
  species text not null check (length(species) between 1 and 200),
  common_name text check (length(common_name) <= 200),
  cell_id text not null check (cell_id ~ '^-?[0-9]+:-?[0-9]+$'),
  cell_south double precision not null,
  cell_west double precision not null,
  cell_north double precision not null,
  cell_east double precision not null,
  caption text not null default '' check (length(caption) <= 2000),
  credit text not null default '' check (length(credit) <= 300),
  license text not null default '' check (length(license) <= 100),
  image_mime text check (image_mime in ('image/jpeg', 'image/webp')),
  image_b64 text check (length(image_b64) <= 700000),
  is_public boolean not null default true,
  sensitive boolean not null default true,
  sensitivity_basis text check (length(sensitivity_basis) <= 40),
  -- a public cell box must be exactly one 0.2 degree cell: no point can be smuggled into the public half
  constraint cell_is_a_cell check (abs((cell_north - cell_south) - 0.2) < 1e-6 and abs((cell_east - cell_west) - 0.2) < 1e-6)
);
create index finds_owner_idx on public.finds (owner_id);
create index finds_created_idx on public.finds (created_at desc);
alter table public.finds enable row level security;
create policy "finds_read_public_or_own" on public.finds for select to anon, authenticated
  using (is_public or owner_id = (select auth.uid()));
create policy "finds_owner_insert" on public.finds for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "finds_owner_update" on public.finds for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "finds_owner_delete" on public.finds for delete to authenticated using ((select auth.uid()) = owner_id);
grant select on public.finds to anon, authenticated;
grant insert (taxon_id, species, common_name, cell_id, cell_south, cell_west, cell_north, cell_east, caption, credit, license, image_mime, image_b64, is_public, sensitive, sensitivity_basis)
  on public.finds to authenticated;
grant update (caption, credit, license, is_public) on public.finds to authenticated;
grant delete on public.finds to authenticated;

-- People the owner invited to see the exact spot of one find.
create table public.find_viewers (
  find_id uuid not null references public.finds (id) on delete cascade,
  viewer_id text not null,
  owner_id text not null,
  added_at timestamptz not null default now(),
  primary key (find_id, viewer_id)
);
create index find_viewers_viewer_idx on public.find_viewers (viewer_id);
alter table public.find_viewers enable row level security;
create policy "viewers_see_own_rows" on public.find_viewers for select to authenticated
  using (viewer_id = (select auth.uid()) or owner_id = (select auth.uid()));
create policy "owner_removes_viewer" on public.find_viewers for delete to authenticated using (owner_id = (select auth.uid()));
grant select, delete on public.find_viewers to authenticated;

-- The secret half. No grant to anon at all: a signed-out request gets "permission denied", not an empty list.
create table public.find_secrets (
  find_id uuid primary key references public.finds (id) on delete cascade,
  owner_id text not null default auth.uid(),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  accuracy_m real,
  original_caption text not null default '' check (length(original_caption) <= 2000),
  taken_at timestamptz,
  created_at timestamptz not null default now()
);
create index find_secrets_owner_idx on public.find_secrets (owner_id);
alter table public.find_secrets enable row level security;
create policy "secret_owner_or_invited" on public.find_secrets for select to authenticated
  using (owner_id = (select auth.uid())
         or exists (select 1 from public.find_viewers v where v.find_id = find_secrets.find_id and v.viewer_id = (select auth.uid())));
create policy "secret_owner_insert" on public.find_secrets for insert to authenticated
  with check ((select auth.uid()) = owner_id
              and exists (select 1 from public.finds f where f.id = find_id and f.owner_id = (select auth.uid())));
create policy "secret_owner_delete" on public.find_secrets for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, delete on public.find_secrets to authenticated;
grant insert (find_id, lat, lon, accuracy_m, original_caption, taken_at) on public.find_secrets to authenticated;

-- Invite links: the owner makes one per find; whoever opens it while signed in becomes a viewer of that find.
create table public.find_invites (
  token uuid primary key default gen_random_uuid(),
  find_id uuid not null references public.finds (id) on delete cascade,
  owner_id text not null default auth.uid(),
  label text not null default '' check (length(label) <= 120),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  uses_left integer not null default 1 check (uses_left between 0 and 20)
);
alter table public.find_invites enable row level security;
create policy "invites_owner_select" on public.find_invites for select to authenticated using (owner_id = (select auth.uid()));
create policy "invites_owner_insert" on public.find_invites for insert to authenticated
  with check (owner_id = (select auth.uid())
              and exists (select 1 from public.finds f where f.id = find_id and f.owner_id = (select auth.uid())));
create policy "invites_owner_delete" on public.find_invites for delete to authenticated using (owner_id = (select auth.uid()));
grant select, delete on public.find_invites to authenticated;
grant insert (find_id, label, uses_left) on public.find_invites to authenticated;

-- Accept an invite. Runs as definer only to read the invite the caller cannot list; it checks the caller and returns only the find id.
create function public.accept_invite(invite uuid) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me text := (select auth.uid());
  inv public.find_invites%rowtype;
begin
  if me is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select * into inv from public.find_invites where token = invite for update;
  if not found or inv.expires_at < now() or inv.uses_left < 1 then raise exception 'this invite has expired or was already used' using errcode = 'P0002'; end if;
  if inv.owner_id = me then return inv.find_id; end if;
  insert into public.find_viewers (find_id, viewer_id, owner_id) values (inv.find_id, me, inv.owner_id) on conflict do nothing;
  update public.find_invites set uses_left = uses_left - 1 where token = invite;
  return inv.find_id;
end $$;
revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated;
