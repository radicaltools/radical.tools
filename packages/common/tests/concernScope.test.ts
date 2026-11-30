import { describe, expect, it } from 'vitest'
import { fullScopeAnswers, inScope, scopeAnswersFor, scopeProblems, type ConcernScope, type ScopeAnswerRule, type ScopeQuestion } from '../src/concernScope'
import type { TemplateParam } from '../src/hubFormat'

const QUESTIONS: ScopeQuestion[] = [
  { key: 'USE', label: 'What is it for?', default: 'business', options: [
    { value: 'personal', label: 'own use', description: 'A hobby project.' },
    { value: 'business', label: 'an organisation runs it', description: 'A company runs it.' },
    { value: 'product', label: 'a product', description: 'Shipped to others.' },
  ] },
  { key: 'TEAM', label: 'Who builds it?', default: 'small', options: [
    { value: 'small', label: 'one or two', description: 'One or two developers.' },
    { value: 'team', label: 'a team', description: 'A team.' },
  ] },
]
const scope = (when?: ConcernScope['when']): ConcernScope => ({ group: 'sdlc', questions: QUESTIONS, ...(when ? { when } : {}) })

describe('the scope of a concern group', () => {
  it('a pack is in scope when it has no rule, when any condition holds with all its keys, and never with []', () => {
    expect(inScope(undefined, {})).toBe(true)
    expect(inScope(scope(), { USE: 'personal' })).toBe(true)
    expect(inScope(scope([]), { USE: 'product', TEAM: 'team' })).toBe(false)
    const rule = scope([{ USE: ['product'] }, { USE: ['business'], TEAM: ['team'] }])
    expect(inScope(rule, { USE: 'product' })).toBe(true)
    expect(inScope(rule, { USE: 'business', TEAM: 'team' })).toBe(true)
    expect(inScope(rule, { USE: 'business', TEAM: 'small' })).toBe(false)
    // Unanswered questions take their defaults: business, small.
    expect(inScope(rule, undefined)).toBe(false)
    expect(inScope(scope([{ USE: ['business'] }]), undefined)).toBe(true)
    expect(fullScopeAnswers(QUESTIONS, { TEAM: 'team' })).toEqual({ USE: 'business', TEAM: 'team' })
  })

  it('proposes a pack\'s answers from the first rule that holds for each of its questions', () => {
    const rules: ScopeAnswerRule[] = [
      { when: { USE: ['product'] }, answers: { GATE: 'strict', DRILL: 'auto' } },
      { when: { TEAM: ['small'] }, answers: { DRILL: 'manual' } },
      { when: {}, answers: { GATE: 'basic' } },
    ]
    expect(scopeAnswersFor(rules, QUESTIONS, { USE: 'product', TEAM: 'small' })).toEqual({ GATE: 'strict', DRILL: 'auto' })
    expect(scopeAnswersFor(rules, QUESTIONS, { USE: 'business' })).toEqual({ DRILL: 'manual', GATE: 'basic' })
    expect(scopeAnswersFor(undefined, QUESTIONS, {})).toEqual({})
    expect(scopeAnswersFor(rules, undefined, {})).toEqual({})
  })

  it('names what is wrong with a pack\'s scope', () => {
    const params: TemplateParam[] = [{ key: 'GATE', label: 'Gate?', options: [{ value: 'strict', label: 'strict' }, { value: 'basic', label: 'basic' }] } as TemplateParam]
    expect(scopeProblems(undefined, undefined, params)[0]).toContain('hub.concern.scope is missing')
    expect(scopeProblems(scope([{ USE: ['business'] }]), [{ when: { TEAM: ['team'] }, answers: { GATE: 'basic' } }], params)).toEqual([])
    expect(scopeProblems(scope([{ SIZE: ['big'] }]), undefined, params)).toContain('hub.concern.scope.when[0]: SIZE is no scope question of the group')
    expect(scopeProblems(scope([{ USE: ['shop'] }]), undefined, params)).toContain('hub.concern.scope.when[0]: USE = "shop" is none of its answers')
    expect(scopeProblems({ group: 'sdlc', questions: [{ ...QUESTIONS[0], default: 'huge' }] }, undefined, params)).toContain('scope question USE: its default "huge" is none of its answers')
    expect(scopeProblems(scope(), [{ when: { USE: ['product'] }, answers: { NOPE: 'x' } }], params)).toContain('hub.concern.scopeAnswers[0]: the pack asks no question NOPE')
    expect(scopeProblems(scope(), [{ when: { USE: ['product'] }, answers: { GATE: 'loose' } }], params)).toContain('hub.concern.scopeAnswers[0]: GATE = "loose" is none of its options')
    expect(scopeProblems({ group: 'sdlc', questions: [] }, undefined, params)).toContain('hub.concern.scope asks no question')
  })
})
