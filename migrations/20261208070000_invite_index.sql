-- db lint: cover the foreign key used when an owner lists or deletes a find's invites
create index if not exists find_invites_find_id_idx on public.find_invites (find_id);
