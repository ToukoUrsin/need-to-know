-- owner_id is no longer readable through the API, so the policies on the private tables ask owns_find()
-- instead of reading finds.owner_id in a subquery (which runs with the caller's column grants).
drop policy "secret_owner_insert" on public.find_secrets;
create policy "secret_owner_insert" on public.find_secrets for insert to authenticated
  with check ((select auth.uid()) = owner_id and public.owns_find(find_id));
drop policy "invites_owner_insert" on public.find_invites;
create policy "invites_owner_insert" on public.find_invites for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.owns_find(find_id));
