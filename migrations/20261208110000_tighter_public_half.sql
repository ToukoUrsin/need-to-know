-- Third pass on the public half, after a hostile review.
-- 1. Nobody reads owner_id through the Data API: the public columns are granted one by one, and a page asks
--    owns_find() whether the signed-in user owns a find.
-- 2. A public JPEG is also refused when a metadata marker appears after the first scan (progressive files have
--    several scans) or when bytes trail the end-of-image marker.
-- 3. The coordinate check also catches two-decimal pairs (about 1 km) and covers every free-text column.

revoke select on public.finds from anon, authenticated;
grant select (id, created_at, taxon_id, species, common_name, cell_id, cell_south, cell_west, cell_north, cell_east,
  caption, credit, license, image_mime, image_b64, is_public, sensitive, sensitivity_basis) on public.finds to anon, authenticated;

create or replace function public.owns_find(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.finds f where f.id = fid and f.owner_id = (select auth.uid()))
$$;
revoke execute on function public.owns_find(uuid) from public, anon;
grant execute on function public.owns_find(uuid) to authenticated;

create or replace function public.image_has_metadata(b64 text) returns boolean
language plpgsql immutable strict set search_path = '' as $$
declare
  b bytea := decode(b64, 'base64');
  n integer := length(b);
  i integer := 2;
  m integer;
  rest bytea;
  bad integer;
begin
  -- WebP: RIFF....WEBP, then VP8X carries the EXIF (0x08) and XMP (0x04) flags
  if n >= 21 and substring(b from 1 for 4) = '\x52494646'::bytea and substring(b from 9 for 4) = '\x57454250'::bytea then
    return substring(b from 13 for 4) = '\x56503858'::bytea and (get_byte(b, 20) & 12) <> 0;
  end if;
  -- anything that is not a JPEG ending in EOI is refused (nothing may trail the image)
  if n < 4 or get_byte(b, 0) <> 255 or get_byte(b, 1) <> 216 then return true; end if;
  if get_byte(b, n - 2) <> 255 or get_byte(b, n - 1) <> 217 then return true; end if;
  while i + 4 <= n loop
    if get_byte(b, i) <> 255 then return true; end if;
    m := get_byte(b, i + 1);
    if m = 255 then i := i + 1; continue; end if;
    if m = 217 then return false; end if;
    if m = 218 then
      -- inside and between scans a 0xFF byte is followed by 00, a restart marker or a real marker;
      -- refuse every metadata marker anywhere after the first scan starts
      rest := substring(b from i + 1);
      foreach bad in array array[225,227,228,229,230,231,232,233,234,235,236,237,239,254] loop
        if position(('\xff'::bytea || set_byte('\x00'::bytea, 0, bad)) in rest) > 0 then return true; end if;
      end loop;
      return false;
    end if;
    if m between 208 and 215 then i := i + 2; continue; end if;
    if m = 254 then return true; end if;                                            -- COM comment
    if m between 224 and 239 and m not in (224, 226, 238) then return true; end if;  -- any APPn but JFIF, ICC, Adobe
    i := i + 2 + get_byte(b, i + 2) * 256 + get_byte(b, i + 3);
  end loop;
  return true;
end $$;

create or replace function public.has_coordinates(t text) returns boolean
language sql immutable strict set search_path = '' as $$
  select t ~ '-?[0-9]{1,3}[.][0-9]{2,}[[:space:]]*°?[[:space:]]*[NSns]?[[:space:]]*[,;/ ][[:space:]]*-?[0-9]{1,3}[.][0-9]{2,}'
      or t ~ '[0-9]{1,3}[[:space:]]*°[[:space:]]*[0-9]{1,2}[[:space:]]*[''′]'
$$;

alter table public.finds drop constraint text_has_no_coordinates;
alter table public.finds add constraint text_has_no_coordinates check (not public.has_coordinates(
  coalesce(caption, '') || ' | ' || coalesce(credit, '') || ' | ' || coalesce(species, '') || ' | ' || coalesce(common_name, '') || ' | ' || coalesce(license, '')));
