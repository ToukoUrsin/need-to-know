// A field journal: one public page per account listing its finds. Its members (one journal invite each) read the exact
// point of every find in it (migrations/20261218220000_journals.sql).
import { SAMPLE_JOURNAL_TITLE } from './demo'

export interface Journal { id: string; handle: string | null; title: string; created_at: string; expires_at: string | null; demo: boolean }
export const JOURNAL_COLS = 'id, handle, title, created_at, expires_at, demo'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (s: string) => UUID.test(s)
/** a handle as the database accepts it: 3 to 30 of a-z, 0-9 and inner hyphens */
export const HANDLE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/
export const journalName = (j: Pick<Journal, 'title' | 'demo' | 'expires_at'>) =>
  j.title.trim() || (j.demo ? SAMPLE_JOURNAL_TITLE : j.expires_at ? 'Demo field journal' : 'Field journal')
export const journalPath = (j: Pick<Journal, 'id' | 'handle'>) => '/j/' + (j.handle ?? j.id)
/** "osprey-nest Journal 2026!" -> "osprey-nest-journal-2026" */
export function toHandle(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '')
}
