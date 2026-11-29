/**
 * Each concern group scopes its packs: a group asks a few plain questions of
 * its own (scopes/<group>.ts) and says for each of its packs whether a
 * system needs to consider it at all; the build copies both into every pack
 * (hub.concern.scope). ADR Each concern group scopes its packs.
 */
import { describe, it, expect } from 'vitest'
import { readCatalogue } from '../src/catalogue'
import { inScope, scopeAnswersFor, type ScopeAnswers } from '@radical/common/concernScope'
import { buildConcernInsert } from '@radical/common/concerns'
import { docToConcept } from '@radical/common/hubFormat'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import type { PackSpec } from '../src/packSpec'
import { GROUP_SCOPES } from '../scopes'

const docs = readCatalogue().filter(({ doc }) => doc.hub.category === 'concern').map(({ doc }) => doc)
const packs = docs.map((doc) => doc.hub)
const specs = Object.values(import.meta.glob<{ default: PackSpec }>('../packs/**/*.ts', { eager: true })).map((m) => m.default)
const GROUPS = ['security', 'operability', 'compliance', 'api', 'architecture', 'coding', 'sdlc', 'technology', 'ux']

type Answers = Record<string, ScopeAnswers>

/** "Readers reserve a book online and pick it up in the shop within three
 *  days … About 200 reservations a day, one shop.", answered per group. */
const BOOKSHOP: Answers = {
  security: { EXPOSURE: 'customers', DATA: 'ordinary', TENANCY: 'one', CAPACITY: 'ig1' },
  operability: { DOWNTIME: 'hours', LOAD: 'light', ONCALL: 'builders' },
  compliance: { PERSONAL: 'ordinary', REGULATION: 'none' },
  api: { CALLERS: 'own', LIFETIME: 'together', TEAMS: 'one' },
  architecture: { TEAMS: 'one', SCALE: 'small', INTEGRATIONS: 'few' },
  coding: { TEAM: 'small', LIFETIME: 'years' },
  sdlc: { USE: 'business', TEAM: 'small' },
  technology: { STANDARDS: 'no', TEAMS: 'one' },
  ux: { USERS: 'consumers', ACCESSIBILITY_LAW: 'no', MOBILE: 'phones' },
}

/** A large regulated SaaS product: a payment firm's platform, several teams. */
const SAAS: Answers = {
  security: { EXPOSURE: 'public', DATA: 'special', TENANCY: 'shared', CAPACITY: 'ig3' },
  operability: { DOWNTIME: 'critical', LOAD: 'large', ONCALL: 'rota' },
  compliance: { PERSONAL: 'special', REGULATION: 'finance' },
}

const picked = (answers: Answers, group: string): string[] =>
  packs.filter((p) => p.concern!.group === group && inScope(p.concern!.scope, answers[group])).map((p) => p.id).sort()

describe('each concern group scopes its packs', () => {
  it('every group has a scope with a rule for each of its packs, and no rule names a pack it does not have', () => {
    for (const group of GROUPS) {
      const scope = GROUP_SCOPES[group]
      expect(scope, group).toBeDefined()
      expect(scope!.questions.length, group).toBeGreaterThanOrEqual(2)
      const ids = specs.filter((s) => s.group === group).map((s) => s.id).sort()
      expect(Object.keys(scope!.packs).sort(), group).toEqual(ids)
    }
    expect(specs.length).toBe(packs.length)
  })

  it('every pack in the catalogue carries its group\'s questions and its rule', () => {
    for (const p of packs) {
      const scope = p.concern!.scope
      expect(scope, p.id).toBeDefined()
      expect(scope!.group).toBe(p.concern!.group)
      expect(scope!.questions).toEqual(GROUP_SCOPES[p.concern!.group]!.questions)
      const rule = GROUP_SCOPES[p.concern!.group]!.packs[p.id]
      expect(scope!.when, p.id).toEqual(rule === 'always' ? undefined : rule)
    }
  })

  it('a bookshop with one shop gets what such a system plainly needs, group by group', () => {
    expect(picked(BOOKSHOP, 'security')).toEqual(['concern-authentication', 'concern-authorization', 'concern-encryption', 'concern-secrets'])
    expect(picked(BOOKSHOP, 'operability')).toEqual(['concern-availability', 'concern-backup-recovery', 'concern-observability'])
    expect(picked(BOOKSHOP, 'compliance')).toEqual(['concern-personal-data', 'concern-retention'])
    expect(picked(BOOKSHOP, 'api')).toEqual(['concern-api-idempotency'])
    expect(picked(BOOKSHOP, 'architecture')).toEqual(['concern-architecture-style'])
    expect(picked(BOOKSHOP, 'coding')).toEqual(['concern-error-handling-logging'])
    expect(picked(BOOKSHOP, 'sdlc')).toEqual(['concern-ci-cd-pipeline', 'concern-test-strategy'])
    expect(picked(BOOKSHOP, 'technology')).toEqual([])
    expect(picked(BOOKSHOP, 'ux')).toEqual(['concern-accessibility', 'concern-mobile-performance', 'concern-usability'])
  })

  it('a large regulated SaaS product gets every pack of security, operability and compliance, EU DORA included', () => {
    for (const group of ['security', 'operability', 'compliance']) {
      expect(picked(SAAS, group), group).toEqual(packs.filter((p) => p.concern!.group === group).map((p) => p.id).sort())
    }
    expect(picked(SAAS, 'compliance')).toContain('concern-eu-dora')
    expect(picked(BOOKSHOP, 'compliance')).not.toContain('concern-eu-dora')
  })

  it('the scope proposes a lower availability target for a system people work around than for a critical one', () => {
    const availability = packs.find((p) => p.id === 'concern-availability')!
    const tier = (downtime: string): number => Number(scopeAnswersFor(availability.concern!.scopeAnswers, availability.concern!.scope!.questions, { DOWNTIME: downtime }).TIER)
    expect(tier('workaround')).toBeLessThan(tier('critical'))
    const backup = packs.find((p) => p.id === 'concern-backup-recovery')!
    expect(scopeAnswersFor(backup.concern!.scopeAnswers, backup.concern!.scope!.questions, BOOKSHOP.operability)).toEqual({ METHOD: 'pitr', DR: 'restore', DRILL: 'manual' })
  })

  it('the bookshop\'s answers bring in no more than they do now: 17 packs, 192 elements, 53 requirements (Hub weight for a small system)', () => {
    // What the Hub adds to a system whose description yields 7 to 9
    // requirements of its own (live runs, 2026-11-29). A ceiling, lowered
    // as packs bring less to a small system; never raised to let one grow.
    const types: Record<string, number> = {}
    let n = 0
    const brought = docs.filter((doc) => inScope(doc.hub.concern!.scope, BOOKSHOP[doc.hub.concern!.group]))
    for (const doc of brought) {
      const c = doc.hub.concern!
      const insert = buildConcernInsert(docToConcept(doc), {
        answers: scopeAnswersFor(c.scopeAnswers, c.scope!.questions, BOOKSHOP[c.group]), scope: BOOKSHOP[c.group],
        elements: [], metamodel: builtInGovernanceMetamodel(), today: '2026-11-29', newId: () => `id-${++n}`, place: () => ({ x: 0, y: 0 }),
      })
      for (const node of Object.values(insert.nodes)) types[node.type] = (types[node.type] ?? 0) + 1
    }
    const total = Object.values(types).reduce((a, b) => a + b, 0)
    expect(brought.length).toBeLessThanOrEqual(17)
    expect(total).toBeLessThanOrEqual(192)
    expect(types.requirement ?? 0).toBeLessThanOrEqual(53)
  })
})
