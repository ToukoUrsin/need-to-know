-- Fourth pass, after another hostile review.
-- 1. APP2 is allowed only when it is a colour profile (MPF blocks point at extra images with their own EXIF).
-- 2. A WebP is parsed chunk by chunk; only image, alpha, animation and colour-profile chunks are allowed.
-- 3. More ways of writing a position: "lat 42.3376 lon -71.4243", "N42.3376 W71.4243" and "42 20.25N 71 25.46W".

create or replace function public.image_has_metadata(b64 text) returns boolean
language plpgsql immutable strict set search_path = '' as $$
declare
  b bytea := decode(b64, 'base64');
  n integer := length(b);
  i integer := 2;
  m integer;
  len integer;
  tag text;
  rest bytea;
  bad integer;
begin
  -- WebP: RIFF <size> WEBP, then chunks of <fourcc><le32 size><data, padded to even>
  if n >= 12 and substring(b from 1 for 4) = '\x52494646'::bytea and substring(b from 9 for 4) = '\x57454250'::bytea then
    i := 12;
    while i + 8 <= n loop
      tag := encode(substring(b from i + 1 for 4), 'escape');
      len := get_byte(b, i + 4) + get_byte(b, i + 5) * 256 + get_byte(b, i + 6) * 65536 + get_byte(b, i + 7) * 16777216;
      if tag not in ('VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP') then return true; end if;
      if tag = 'VP8X' and (get_byte(b, i + 8) & 12) <> 0 then return true; end if;   -- EXIF or XMP flag set
      i := i + 8 + len + (len % 2);
    end loop;
    return i <> n;                                                                       -- trailing bytes or a cut chunk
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
      rest := substring(b from i + 1);
      foreach bad in array array[225,226,227,228,229,230,231,232,233,234,235,236,237,239,254] loop
        if position(('\xff'::bytea || set_byte('\x00'::bytea, 0, bad)) in rest) > 0 then return true; end if;
      end loop;
      return false;
    end if;
    if m between 208 and 215 then i := i + 2; continue; end if;
    if m = 254 then return true; end if;                                            -- COM comment
    if m between 224 and 239 and m not in (224, 226, 238) then return true; end if;  -- any APPn but JFIF, ICC, Adobe
    if m = 226 and (i + 16 > n or substring(b from i + 5 for 12) <> '\x4943435f50524f46494c4500'::bytea) then return true; end if;
    i := i + 2 + get_byte(b, i + 2) * 256 + get_byte(b, i + 3);
  end loop;
  return true;
end $$;

create or replace function public.has_coordinates(t text) returns boolean
language sql immutable strict set search_path = '' as $$
  select t ~ '-?[0-9]{1,3}[.][0-9]{2,}[[:space:]]*°?[[:space:]]*[NSns]?[[:space:]]*[,;/ ][[:space:]]*-?[0-9]{1,3}[.][0-9]{2,}'
      or t ~ '[0-9]{1,3}[[:space:]]*°[[:space:]]*[0-9]{1,2}[[:space:]]*[''′]'
      or t ~* '\m(lat|latitude|lon|long|longitude)[.]?[[:space:]]*[:=]?[[:space:]]*-?[0-9]{1,3}[.][0-9]{2,}'
      or t ~ '\m[NS][[:space:]]*[0-9]{1,2}[.][0-9]{2,}[[:space:]]*°?[[:space:],;/]*[EW][[:space:]]*[0-9]{1,3}[.][0-9]{2,}'
      or t ~ '[0-9]{1,3}[[:space:]]*°?[[:space:]]+[0-9]{1,2}[.][0-9]+[[:space:]]*[''′]?[[:space:]]*[NS]\M[[:space:],;/]*[0-9]{1,3}[[:space:]]*°?[[:space:]]+[0-9]{1,2}[.][0-9]+[[:space:]]*[''′]?[[:space:]]*[EW]\M'
$$;
