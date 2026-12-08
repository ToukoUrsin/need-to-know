-- The app now makes the find id itself, so the insert needs no read-back of the row.
grant insert (id) on public.finds to authenticated;
