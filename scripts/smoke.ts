import { cellOf } from '../src/core/geo'
import { gazetteerFor } from '../src/core/gazetteer'
import { scanCaption, rewrite } from '../src/core/caption'
const UA = { 'User-Agent': 'need-to-know-dev/0.1 (open source research tool)' }
const f = (u: string, i: any = {}) => fetch(u, { ...i, headers: { ...(i.headers ?? {}), ...UA } }) as any
const lat = 41.0436, lon = -75.3283
const text = 'Pitcher Plant within Tannersville Cranberry Bog in Pocono Township, Monroe County, Pennsylvania'
const g = await gazetteerFor(cellOf(lat, lon), f)
console.log('places', g.places.length, 'admin', g.admin.names, 'errors', g.errors)
const flags = scanCaption({ text, lat, lon, places: g.places, admin: g.admin, species: ['Sarracenia purpurea', 'pitcher plant'] })
console.log(flags)
console.log(rewrite(text, flags, g.admin))
