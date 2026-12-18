import { describe, expect, it } from 'vitest'
import { HANDLE, isUuid, journalName, journalPath, toHandle } from './journal'

describe('journal helpers', () => {
  it('makes handles the database accepts', () => {
    for (const s of ['Osprey nest Journal 2026!', 'Ängelholm ferns', '  a  ', 'x'.repeat(60), 'Lady’s slippers & bogs']) {
      const h = toHandle(s)
      if (h.length >= 3) expect(h).toMatch(HANDLE)
    }
    expect(toHandle('Osprey nest Journal 2026!')).toBe('osprey-nest-journal-2026')
    expect(toHandle('Ängelholm ferns')).toBe('angelholm-ferns')
  })
  it('names a journal without a title', () => {
    expect(journalName({ title: '', demo: true, expires_at: null })).toBe('Sample field journal')
    expect(journalName({ title: '', demo: false, expires_at: '2026-12-19T00:00:00Z' })).toBe('Demo field journal')
    expect(journalName({ title: '', demo: false, expires_at: null })).toBe('Field journal')
    expect(journalName({ title: ' Bog notes ', demo: false, expires_at: null })).toBe('Bog notes')
  })
  it('links by handle, else by id', () => {
    expect(journalPath({ id: '5a3f1d2e-7c4b-4e8a-9f61-2b0c8d4e6a17', handle: null })).toBe('/j/5a3f1d2e-7c4b-4e8a-9f61-2b0c8d4e6a17')
    expect(journalPath({ id: 'x', handle: 'sample' })).toBe('/j/sample')
    expect(isUuid('sample')).toBe(false)
  })
})
