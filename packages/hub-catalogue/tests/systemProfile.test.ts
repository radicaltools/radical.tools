/**
 * The system profile and the packs: each pack says which systems it fits
 * (hub.concern.fits), so the six plain questions of the profile decide by
 * rule which packs Radical Forge proposes. ADR The system profile decides
 * the concern packs.
 */
import { describe, it, expect } from 'vitest'
import { readCatalogue } from '../src/catalogue'
import { packFits, profileAnswersFor, type SystemProfile } from '@radical/common/systemProfile'
import type { PackSpec } from '../src/packSpec'

const packs = readCatalogue().filter(({ doc }) => doc.hub.category === 'concern').map(({ doc }) => doc.hub)
const specs = Object.values(import.meta.glob<{ default: PackSpec }>('../packs/**/*.ts', { eager: true })).map((m) => m.default)

/** A bookshop with one shop: readers it knows by their e-mail, two or three staff. */
const BOOKSHOP: SystemProfile = { USERS: 'known', TENANTS: 'one', IMPACT: 'customers', SCALE: 'small', PERSONAL_DATA: 'contact', TEAM: 'few' }
/** A multi-tenant SaaS product run by several teams. */
const SAAS: SystemProfile = { USERS: 'public', TENANTS: 'several', IMPACT: 'critical', SCALE: 'large', PERSONAL_DATA: 'sensitive', TEAM: 'teams' }

const fitting = (profile: SystemProfile, groups: string[]): string[] =>
  packs.filter((p) => groups.includes(p.concern!.group) && packFits(p.concern!.fits, profile)).map((p) => p.id).sort()

describe('the system profile decides the concern packs', () => {
  it('every pack says which systems it fits, so a new pack must decide', () => {
    expect(specs.length).toBe(packs.length)
    for (const spec of specs) expect(spec.fits, spec.id).toBeDefined()
    for (const p of packs) expect(p.concern!.fits, p.id).toBeDefined()
  })

  it('a bookshop with one shop gets the security and operability packs such a system plainly needs, and no more', () => {
    expect(fitting(BOOKSHOP, ['security', 'operability'])).toEqual([
      'concern-authentication', 'concern-authorization', 'concern-availability', 'concern-backup-recovery',
      'concern-encryption', 'concern-observability', 'concern-secrets',
    ])
  })

  it('a multi-tenant SaaS product run by several teams gets every security and operability pack', () => {
    const all = packs.filter((p) => ['security', 'operability'].includes(p.concern!.group)).map((p) => p.id).sort()
    expect(fitting(SAAS, ['security', 'operability'])).toEqual(all)
  })

  it('EU DORA fits no profile: only a description that names it brings it in', () => {
    const dora = packs.find((p) => p.id === 'concern-eu-dora')!
    expect(dora.concern!.fits).toEqual([])
    expect(packFits(dora.concern!.fits, SAAS)).toBe(false)
  })

  it('the profile proposes a lower availability target for a system people work around than for a critical one', () => {
    const availability = packs.find((p) => p.id === 'concern-availability')!
    const low = Number(profileAnswersFor(availability.concern!.profileAnswers, { IMPACT: 'workaround' }).TIER)
    const high = Number(profileAnswersFor(availability.concern!.profileAnswers, { IMPACT: 'critical' }).TIER)
    expect(low).toBeLessThan(high)
    // The bookshop's answers: the default target, and the backup drill a small team does by hand.
    const backup = packs.find((p) => p.id === 'concern-backup-recovery')!
    expect(profileAnswersFor(availability.concern!.profileAnswers, BOOKSHOP)).toMatchObject({ TIER: '99.9' })
    expect(profileAnswersFor(backup.concern!.profileAnswers, BOOKSHOP)).toEqual({ METHOD: 'pitr', DR: 'restore', DRILL: 'manual' })
  })
})
