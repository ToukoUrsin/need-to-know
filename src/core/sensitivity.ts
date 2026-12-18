// Is this species treated as sensitive where the photo was taken?
// Source 1: iNaturalist conservation statuses with a geoprivacy setting, for the taxon and its ancestors, in any place that overlaps the cell.
// Source 2: a short watchlist of species poached where iNaturalist leaves them open (see WATCHLIST).
// Fails closed: if a lookup fails, the answer is "treat as sensitive", never "safe".
import type { Cell } from './geo'
import type { Fetch } from './gazetteer'

const INAT = 'https://api.inaturalist.org/v1'

export interface Taxon { id: number; name: string; commonName?: string; rank?: string; ancestorIds?: number[] }

export interface WatchEntry { taxon: string; where: { s: number; w: number; n: number; e: number } | 'anywhere'; why: string; source: string }

/** Species with documented poaching where iNaturalist's own setting is open. Each entry names its source. */
export const WATCHLIST: WatchEntry[] = [
  { taxon: 'Dudleya', where: { s: 32.5, w: -124.5, n: 42.0, e: -114.1 }, why: 'Dudleya succulents are dug up on the California coast for export',
    source: 'California Department of Fish and Wildlife, "Dudleya poaching" (2018-2021 cases)' },
  { taxon: 'Dionaea muscipula', where: 'anywhere', why: 'Venus flytrap poaching is a felony in North Carolina', source: 'N.C. General Statute 14-129.3 (2014)' },
  { taxon: 'Panax quinquefolius', where: 'anywhere', why: 'wild American ginseng is dug illegally across its range', source: 'US Fish and Wildlife Service CITES Appendix II listing' },
  { taxon: 'Cypripedium', where: 'anywhere', why: "lady's-slipper orchids are dug up and sold; most never survive the move", source: 'CITES Appendix II (all Orchidaceae)' },
  { taxon: 'Ariocarpus', where: 'anywhere', why: 'living-rock cacti are collected from the wild for the plant trade', source: 'CITES Appendix I' },
  { taxon: 'Pediocactus', where: 'anywhere', why: 'small cacti dug for collectors', source: 'US Endangered Species Act listings' },
  { taxon: 'Sclerocactus', where: 'anywhere', why: 'small cacti dug for collectors', source: 'US Endangered Species Act listings' },
]

export interface Verdict {
  sensitive: boolean
  /** not-identified: the owner named the find in their own words, so there was no taxon to look up (treated as sensitive) */
  basis: 'inaturalist' | 'watchlist' | 'lookup-failed' | 'not-listed' | 'not-identified'
  reasons: string[]
  checkedPlaces: string[]
}

function inCell(c: Cell, w: WatchEntry['where']): boolean {
  if (w === 'anywhere') return true
  return !(c.north < w.s || c.south > w.n || c.east < w.w || c.west > w.e)
}

export function watchlistHit(t: Taxon, ancestorNames: string[], c: Cell): WatchEntry | undefined {
  const names = [t.name, ...ancestorNames]
  return WATCHLIST.find(e => names.some(n => n === e.taxon || n.startsWith(e.taxon + ' ')) && inCell(c, e.where))
}

export async function checkSensitivity(t: Taxon, c: Cell, f: Fetch): Promise<Verdict> {
  const reasons: string[] = []
  try {
    const pr = await f(`${INAT}/places/nearby?nelat=${c.north}&nelng=${c.east}&swlat=${c.south}&swlng=${c.west}&per_page=100`)
    if (!pr.ok) throw new Error('places HTTP ' + pr.status)
    const places = (await pr.json())?.results?.standard ?? []
    const placeIds = new Set<number>(places.map((p: any) => p.id))
    const placeNames = places.map((p: any) => p.display_name ?? p.name)
    const ids = [t.id, ...(t.ancestorIds ?? [])].filter(x => x !== t.id || true)
    const tr = await f(`${INAT}/taxa/${ids.slice(-30).join(',')}`)
    if (!tr.ok) throw new Error('taxa HTTP ' + tr.status)
    const taxa = (await tr.json())?.results ?? []
    const ancestorNames = taxa.filter((x: any) => x.id !== t.id).map((x: any) => x.name)
    let hidden = false
    for (const tx of taxa) for (const cs of tx.conservation_statuses ?? []) {
      const pid = cs.place?.id ?? cs.place_id ?? null
      if (!(cs.geoprivacy === 'obscured' || cs.geoprivacy === 'private')) continue
      if (pid === null || placeIds.has(pid)) {
        hidden = true
        reasons.push(`iNaturalist hides ${tx.name} ${cs.place?.name ? 'in ' + cs.place.name : 'everywhere'} (${cs.authority ?? 'status'} ${cs.status ?? ''})`.trim())
      }
    }
    const w = watchlistHit(t, ancestorNames, c)
    if (w) reasons.push(`${w.why} (${w.source})`)
    if (hidden) return { sensitive: true, basis: 'inaturalist', reasons, checkedPlaces: placeNames }
    if (w) return { sensitive: true, basis: 'watchlist', reasons, checkedPlaces: placeNames }
    return { sensitive: false, basis: 'not-listed', reasons: ['no rule hides this species here'], checkedPlaces: placeNames }
  } catch (e) {
    return { sensitive: true, basis: 'lookup-failed', reasons: ['could not reach iNaturalist (' + (e as Error).message + '), so this photo is treated as sensitive'], checkedPlaces: [] }
  }
}

export async function searchTaxa(q: string, f: Fetch): Promise<Taxon[]> {
  const r = await f(`${INAT}/taxa/autocomplete?q=${encodeURIComponent(q)}&per_page=8`)
  if (!r.ok) return []
  return ((await r.json())?.results ?? []).map((x: any) => ({ id: x.id, name: x.name, commonName: x.preferred_common_name, rank: x.rank, ancestorIds: x.ancestor_ids }))
}
