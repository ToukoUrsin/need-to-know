// Grid and distance helpers. The public area is a 0.2 degree grid cell, the size iNaturalist uses to obscure sensitive species.
export const CELL_DEG = 0.2

export interface Cell { id: string; south: number; west: number; north: number; east: number; centerLat: number; centerLon: number }

export function cellOf(lat: number, lon: number, size = CELL_DEG): Cell {
  const i = Math.floor(lat / size), j = Math.floor(lon / size)
  const r = (x: number) => Math.round(x * 1e6) / 1e6
  return { id: `${i}:${j}`, south: r(i * size), west: r(j * size), north: r((i + 1) * size), east: r((j + 1) * size),
    centerLat: r((i + 0.5) * size), centerLon: r((j + 0.5) * size) }
}

export function km(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(a))
}

/** Cell size in km (north-south, east-west at the cell's middle latitude). */
export function cellSizeKm(c: Cell): { ns: number; ew: number } {
  return { ns: km(c.south, c.centerLon, c.north, c.centerLon), ew: km(c.centerLat, c.west, c.centerLat, c.east) }
}

/** Points to query a gazetteer with, so no outside service ever sees the exact point: the cell centre and its four quarter centres. */
export function samplePoints(c: Cell): Array<[number, number]> {
  const q = (c.north - c.south) / 4
  return [[c.centerLat, c.centerLon], [c.centerLat - q, c.centerLon - q], [c.centerLat - q, c.centerLon + q],
    [c.centerLat + q, c.centerLon - q], [c.centerLat + q, c.centerLon + q]]
}

/** Decimal places a published coordinate carries (a pin with 4+ decimals is precise to about 10 m). */
export function decimals(x: number | string): number {
  const s = String(x); const i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1
}
