# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
delegated: Vite + Preact + TypeScript static site on AWS Amplify Gen 3 hosting, with the Amplify Gen 3 backend (Postgres, Better Auth email sign-in, PostgREST Data API, row level security). Chosen because the entry must run on a public Amplify URL at $0 on the Basic plan.

## Users
- Nature photographers, botanists and plant hobbyists who post photos of rare plants on iNaturalist, Wikimedia Commons, Flickr, Instagram or forums, at the moment they are about to post.
- Their trusted circle: a field partner, a land manager, a researcher who needs the exact spot.
- Judges of the AWS "Amplify Your Ideas" competition, who will try it cold in a few minutes.

## Product Purpose
Post your find and choose who sees how much: a share card in three styles and a public field journal of every find, with the exact point for invited people only (one find, or a whole journal with one invite). What makes that safe is the check: check a rare-plant photo before it goes public. Need to Know strips the GPS from the file without re-encoding it, finds the words in the caption that point to the spot (a named bog, trail, creek or "near X"), offers a rewrite that keeps only the county and state, and keeps the exact point in a private record only invited people can open. Success: a photo can be shared with nothing in the file or the text that leads a poacher to the plant.

## Positioning
GPS stripping and obscured map pins exist (iNaturalist geoprivacy, EXIF removers). The caption is the leak nobody checks: in a test on 37 public photos of sensitive species, 25 leaked the place as published and 15 still leaked after removing the GPS, through words in the title or description. Need to Know checks the words against the real place names around the photo's grid cell.

## Operating Context
- One photo at a time, on a laptop after a field trip or on a phone in the field.
- Place names come from OpenStreetMap, Wikipedia and Nominatim; which species are sensitive comes from iNaturalist conservation statuses plus a short watchlist.
- Only a 0.2 degree grid cell (about 22 km) is ever sent to those services, never the exact point.

## Capabilities and Constraints
- No server functions, no file storage, no scheduled jobs on the free plan: images are downscaled in the browser and stored in Postgres; the share page is a client route reading the Data API.
- The public demo uses only synthetic or cultivated locations. Real sensitive locations are never shown.
- No re-leak audit of other people's posts (it would help poachers).

## Evidence on Hand
- Spike: 25 of 37 leak as published, 15 of 37 after GPS strip, 0 of 37 after Need to Know (in-sample, dev set).
- A held-out set of public Wikimedia Commons photos with blind labels is being built; numbers go in numbers.json. No testimonials, users or partners exist; none may be invented.

## Product Principles
1. Fail closed: if a lookup fails, say so and treat the plant as sensitive.
2. Show the reason for every flag (which place, how far, from which source).
3. Keep the photographer's credit; remove only what locates the plant.
4. Never move the exact point to anyone the owner did not invite.

## Accessibility & Inclusion
WCAG 2.2 AA. Works on a phone at 390 px. Flags are never shown by colour alone.
