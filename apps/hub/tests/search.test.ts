/** What the Hub's search finds in the real catalogue. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { conceptMatches } from '@radical/common/hubFormat'
import { buildIndex, readCatalogue } from '@radical/hub-catalogue'

const index = buildIndex(readCatalogue(join(process.cwd(), '../../packages/hub-catalogue/catalogue')))
const found = (query: string): string[] => index.filter((c) => conceptMatches(c, query)).map((c) => c.id.replace('concern-', ''))

describe('the search', () => {
  it('finds a pack by the words people use for it, those the landing page suggests among them (Browse category and search)', () => {
    const landing = readFileSync(join(process.cwd(), 'src/HubLanding.tsx'), 'utf8')
    const suggested = landing.match(/placeholder="Search — ([^"…]+)…"/)![1].split(', ')
    expect(suggested.length).toBeGreaterThan(2)
    for (const word of suggested) expect(found(word), word).not.toEqual([])
    for (const [word, id] of [
      ['sign-in', 'authentication'], ['login', 'authentication'], ['GDPR', 'personal-data'], ['backups', 'backup-recovery'], ['rollback', 'safe-releases'],
      ['TLS', 'encryption'], ['rate limit', 'untrusted-input'], ['logging', 'observability'], ['OWASP', 'authorization'], ['tenant', 'authorization'],
    ]) expect(found(word), word).toContain(id)
    expect(found('no such word')).toEqual([])
  })
})
