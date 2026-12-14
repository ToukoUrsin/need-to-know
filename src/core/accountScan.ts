// The account check's schedule: squares are looked up a few at a time until a hard deadline. A square is started only while there is
// time left for it, and its lookups get no more than the time left; notes in squares not started by then are counted as not read.
import type { Cell } from './geo'

export interface ScanItem { cell: Cell }

/** Runs look() for each square's group of items, `width` squares at a time, first come first served in the given order.
 *  Returns the number of items left unread when the deadline came. */
export async function scanByCell<T extends ScanItem, G>(groups: T[][], look: (c: Cell, ms: number) => Promise<G>, onGroup: (items: T[], g: G) => boolean | void,
    deadline = Infinity, opts: { width?: number; perSquareMs?: number; minMs?: number; now?: () => number } = {}): Promise<number> {
  const width = opts.width ?? 6, per = opts.perSquareMs ?? 10000, min = opts.minMs ?? 1500, now = opts.now ?? Date.now
  const queue = groups.slice()
  let left = 0, stop = false
  await Promise.all(Array.from({ length: Math.min(width, queue.length) }, async () => {
    for (let list = queue.shift(); list && !stop; list = queue.shift()) {
      const ms = Math.min(per, deadline - now())
      if (ms < min) { left += list.length; continue }
      const g = await look(list[0].cell, ms)
      if (onGroup(list, g) === false) stop = true
    }
  }))
  return left
}
