-- Tighter checks on the public half.
-- 1. A public JPEG may keep only APP0 (JFIF), APP2 (ICC colour profile) and APP14 (Adobe colour transform).
--    Every other APPn block and every COM comment is refused, since any of them can carry text such as a position.
-- 2. The public caption and credit may not contain coordinates, in decimal or degrees-minutes form.

create or replace function public.image_has_metadata(b64 text) returns boolean
language plpgsql immutable strict set search_path = '' as $$
declare
  b bytea := decode(b64, 'base64');
  n integer := length(b);
  i integer := 2;
  m integer;
begin
  -- WebP: RIFF....WEBP, then VP8X carries the EXIF (0x08) and XMP (0x04) flags
  if n >= 21 and substring(b from 1 for 4) = '\x52494646'::bytea and substring(b from 9 for 4) = '\x57454250'::bytea then
    return substring(b from 13 for 4) = '\x56503858'::bytea and (get_byte(b, 20) & 12) <> 0;
  end if;
  -- anything that is not a JPEG is refused
  if n < 4 or get_byte(b, 0) <> 255 or get_byte(b, 1) <> 216 then return true; end if;
  while i + 4 <= n loop
    if get_byte(b, i) <> 255 then return true; end if;
    m := get_byte(b, i + 1);
    if m = 255 then i := i + 1; continue; end if;
    if m = 218 or m = 217 then return false; end if;           -- image data or end: no metadata blocks after this
    if m between 208 and 215 then i := i + 2; continue; end if;
    if m = 254 then return true; end if;                         -- COM comment
    if m between 224 and 239 and m not in (224, 226, 238) then return true; end if;  -- any APPn but JFIF, ICC, Adobe
    i := i + 2 + get_byte(b, i + 2) * 256 + get_byte(b, i + 3);
  end loop;
  return true;
end $$;

create or replace function public.has_coordinates(t text) returns boolean
language sql immutable strict set search_path = '' as $$
  select t ~ '-?[0-9]{1,3}[.][0-9]{3,}[[:space:]]*°?[[:space:]]*[NSns]?[[:space:]]*[,;/ ][[:space:]]*-?[0-9]{1,3}[.][0-9]{3,}'
      or t ~ '[0-9]{1,3}[[:space:]]*°[[:space:]]*[0-9]{1,2}[[:space:]]*[''′]'
$$;
grant execute on function public.has_coordinates(text) to anon, authenticated;

alter table public.finds add constraint text_has_no_coordinates check (not public.has_coordinates(coalesce(caption, '') || ' ' || coalesce(credit, '')));
