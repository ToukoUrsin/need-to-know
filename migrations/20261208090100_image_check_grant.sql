-- The check constraint runs as the inserting user, so they must be able to call the check function.
grant execute on function public.image_has_metadata(text) to anon, authenticated;
