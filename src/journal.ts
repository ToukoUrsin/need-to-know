// A field journal: one page per account listing its finds, private until its keeper makes it unlisted or public
// (migrations/20261219100000_journal_visibility.sql). Its members (one journal invite each) read the exact
// point of every find in it (migrations/20261218220000_journals.sql).
import { SAMPLE_JOURNAL_TITLE } from './demo'

export type Visibility = 'private' | 'unlisted' | 'public'
export interface Journal { id: string; handle: string | null; title: string; created_at: string; expires_at: string | null; demo: boolean; visibility: Visibility }
export const JOURNAL_COLS = 'id, handle, title, created_at, expires_at, demo, visibility'
/** Why a journal is private unless its keeper says otherwise, in the keeper's panel and the share step. */
export const PRIVATE_WHY = 'A journal lists every find you share: their dates and squares together are a list of places to search, even though each find alone hides its point. So a journal starts private.'
export const VISIBILITY: Record<Visibility, { label: string; says: string }> = {
  private: { label: 'Private', says: 'Only you and the members you invite can open this page.' },
  unlisted: { label: 'Unlisted', says: 'Anyone with the link to its id can open it. It is listed nowhere, its address does not open it, and search engines are asked not to index it.' },
  public: { label: 'Public', says: 'Anyone can open it, by its id or its address.' },
}
/** One sentence for who can open a journal. */
export const visibilityLine = (v: Visibility | undefined) => v === 'public' ? 'Anyone can open the journal.' : v === 'unlisted' ? 'Anyone with its link can open the journal.' : 'Only you and its members can open the journal.'
/** The address to share: an unlisted journal opens only by its id, a public one also by its address. */
export const shareablePath = (j: Pick<Journal, 'id' | 'handle' | 'visibility'>) => '/j/' + (j.visibility === 'public' && j.handle ? j.handle : j.id)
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
