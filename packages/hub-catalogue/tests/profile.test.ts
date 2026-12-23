/**
 * The project profile: five questions about the project, the same for the
 * whole Hub (profile.ts), and one rule for each pack on their answers that
 * says whether the pack is on. ADR The Hub holds best practices, switched on
 * by a project profile.
 */
import { describe, expect, it } from 'vitest'
import { answerCombinations, buildConcernInsert, concernPacks, packIsOn } from '@radical/common/concerns'
import { readHubProposal } from '@radical/common/ai/forge'
import { PROFILE_GROUP, scopeAnswersFor, type ScopeAnswers } from '@radical/common/concernScope'
import { docToConcept } from '@radical/common/hubFormat'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { buildIndex, readCatalogue } from '../src/catalogue'
import type { PackSpec } from '../src/packSpec'
import { PROFILE } from '../profile'

const entries = readCatalogue()
const packs = concernPacks(buildIndex(entries))
const specs = Object.values(import.meta.glob<{ default: PackSpec }>('../packs/**/*.ts', { eager: true })).map((m) => m.default)
const on = (profile: ScopeAnswers): string[] => packs.filter((p) => packIsOn(p, profile)).map((p) => p.id.replace('concern-', '')).sort()

const PROTOTYPE = { SIZE: 'prototype', USERS: 'makers', DATA: 'none', API: 'no', DOWNTIME: 'day' }
const INTERNAL = { SIZE: 'team', USERS: 'staff', DATA: 'none', API: 'no', DOWNTIME: 'day' }
const SHOP = { SIZE: 'small', USERS: 'public', DATA: 'personal', API: 'no', DOWNTIME: 'hours' }
const PUBLIC_SITE = { SIZE: 'small', USERS: 'public', DATA: 'none', API: 'no', DOWNTIME: 'day' }
const LARGE = { SIZE: 'teams', USERS: 'public', DATA: 'sensitive', API: 'yes', DOWNTIME: 'hour' }

/** What data about people needs, however small the project is. */
const PROTECTION = ['authentication', 'authorization', 'backup-recovery', 'untrusted-input']

describe('the project profile', () => {
  it('every pack carries the five questions and its own rule on their answers (Every pack has its profile rule)', () => {
    expect(PROFILE.map((q) => q.key)).toEqual(['SIZE', 'USERS', 'DATA', 'API', 'DOWNTIME'])
    expect(specs.map((s) => s.id).sort()).toEqual(packs.map((p) => p.id).sort())
    for (const p of packs) {
      expect(p.concern.scope, p.id).toMatchObject({ group: PROFILE_GROUP, questions: PROFILE })
      const rule = specs.find((s) => s.id === p.id)!.on
      expect(p.concern.scope!.when, p.id).toEqual(rule === 'always' ? undefined : rule)
    }
  })

  it('gives a prototype, an internal tool, a small shop and a large system the packs each needs (Packs fitted to four projects)', () => {
    expect(on(PROTOTYPE)).toEqual(['dependencies', 'secrets'])
    expect(on({ ...PROTOTYPE, DATA: 'personal' })).toEqual(expect.arrayContaining(PROTECTION))
    // A trial that may be thrown away needs no speed limit and no sessions with people; those who use it need to be able to.
    const trial = { ...PROTOTYPE, USERS: 'public', API: 'yes' }
    expect(on(trial)).toContain('accessibility')
    expect(on(trial).filter((id) => id === 'performance' || id === 'usability')).toEqual([])
    expect(on({ ...trial, SIZE: 'small' })).toEqual(expect.arrayContaining(['performance', 'usability']))
    expect(on(INTERNAL)).toEqual(['authentication', 'authorization', 'backup-recovery', 'ci-cd', 'code-quality', 'dependencies', 'encryption', 'integrations', 'module-boundaries', 'observability', 'secrets', 'technology-stack', 'tests', 'untrusted-input'])
    expect(on(SHOP)).toEqual([
      'accessibility', 'authentication', 'authorization', 'backup-recovery', 'ci-cd', 'code-quality', 'dependencies', 'encryption',
      'integrations', 'observability', 'performance', 'personal-data', 'safe-releases', 'secrets', 'technology-stack', 'tests', 'untrusted-input', 'usability',
    ])
    expect(on(LARGE)).toHaveLength(packs.length)
    // Nobody signs in to a public site that keeps nothing about people.
    expect(on(PUBLIC_SITE)).toEqual(expect.arrayContaining(['accessibility', 'encryption']))
    expect(on(PUBLIC_SITE).filter((id) => id === 'authentication' || id === 'authorization')).toEqual([])
  })

  it('data about people switches on what protects it, whatever else the profile says (Personal data in every profile)', () => {
    const unprotected = answerCombinations(PROFILE).filter((p) => p.DATA !== 'none')
      .flatMap((p) => PROTECTION.filter((id) => !on(p).includes(id)).map((id) => `${id}: ${JSON.stringify(p)}`))
    expect(unprotected).toEqual([])
    // Nor is a system that must be back in hours left without a backup.
    expect(answerCombinations(PROFILE).filter((p) => p.DOWNTIME !== 'day' && !on(p).includes('backup-recovery'))).toEqual([])
  })

  it('a guess that would switch off a pack on without it is dropped, unless another guess keeps the pack on (A guess never switches a pack off)', () => {
    const guesses = (scope: Array<[string, string]>) => readHubProposal(JSON.stringify({ scope: scope.map(([key, answer]) => ({ group: 'project', key, answer, because: 'it seems so to me' })) }), packs, 'A list of recipes on a page.').scope.map((a) => `${a.key} ${a.answer}`)
    // Nobody signs in to a public site that keeps nothing about people.
    expect(guesses([['USERS', 'public']])).toEqual([])
    expect(guesses([['DATA', 'personal']])).toEqual(['DATA personal'])
    expect(guesses([['USERS', 'public'], ['DATA', 'personal']])).toEqual(['USERS public', 'DATA personal'])
  })

  // The exception is the ADR's: staff always sign in, the public only where
  // the system keeps something about them or outsiders call its API.
  it('a larger answer never switches a pack off, but for sign-in and access on a public site that keeps nothing about people', () => {
    for (const profile of answerCombinations(PROFILE)) {
      for (const q of PROFILE) {
        const next = q.options[q.options.findIndex((o) => o.value === profile[q.key]) + 1]
        if (!next) continue
        const more = new Set(on({ ...profile, [q.key]: next.value }))
        const noAccounts = q.key === 'USERS' && next.value === 'public' && profile.DATA === 'none' && profile.API === 'no'
        expect(on(profile).filter((id) => !more.has(id)), `${JSON.stringify(profile)} ${q.key} → ${next.value}`).toEqual(noAccounts && profile.USERS === 'staff' ? ['authentication', 'authorization'] : [])
      }
    }
  })

  // A ceiling, lowered as packs bring less and raised only with a
  // practice added to the Hub, never to let a pack grow.
  it('a small shop gets at most 18 packs, 65 elements and no requirement (Hub weight of a small system held)', () => {
    let id = 0
    const nodes = packs.filter((p) => packIsOn(p, SHOP)).flatMap((p) => {
      const insert = buildConcernInsert(docToConcept(entries.find(({ doc }) => doc.hub.id === p.id)!.doc), {
        answers: scopeAnswersFor(p.concern.scopeAnswers, PROFILE, SHOP), elements: [], metamodel: builtInGovernanceMetamodel(),
        today: '2026-12-22', newId: () => `n${++id}`, place: () => ({ x: 0, y: 0 }),
      })
      return Object.values(insert.nodes)
    })
    expect(on(SHOP).length).toBeLessThanOrEqual(18)
    expect(nodes.length).toBeLessThanOrEqual(65)
    expect(nodes.filter((n) => n.type !== 'adr' && n.type !== 'fitness-fn')).toEqual([])
  })
})
