-- Names learned live are the only rows with added_by; a partial index keeps a filter on it cheap for anyone who asks.
create index if not exists cell_places_added_by on public.cell_places (added_by) where added_by is not null;
