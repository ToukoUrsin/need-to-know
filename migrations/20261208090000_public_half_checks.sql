-- Two more checks on the public half, so a modified client cannot put a location there.
-- 1. The cell box must sit on the 0.2 degree grid and match its id (the size check alone would accept a box
--    shifted to centre on the point).
-- 2. The public photo must carry no metadata block that can hold a position: no APP1 (EXIF, XMP) or APP13 (IPTC)
--    in a JPEG, no EXIF or XMP chunk in a WebP. The app sends a canvas re-draw, which never has them.

alter table public.finds add constraint cell_on_grid check (
  abs(cell_south - split_part(cell_id, ':', 1)::integer * 0.2) < 1e-6
  and abs(cell_west - split_part(cell_id, ':', 2)::integer * 0.2) < 1e-6
);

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
    if m = 225 or m = 237 then return true; end if;              -- APP1 (EXIF, XMP) or APP13 (IPTC)
    i := i + 2 + get_byte(b, i + 2) * 256 + get_byte(b, i + 3);
  end loop;
  return true;
end $$;

alter table public.finds add constraint image_has_no_metadata check (image_b64 is null or not public.image_has_metadata(image_b64));
