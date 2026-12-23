import { describe, expect, it } from 'vitest'
import { fullScopeAnswers, inScope, profileProblem, scopeAnswersFor, scopeProblems, whyOff, whyOn, type ConcernScope, type ScopeAnswerRule, type ScopeQuestion } from '../src/concernScope'
import type { TemplateParam } from '../src/hubFormat'

const QUESTIONS: ScopeQuestion[] = [
  { key: 'USE', label: 'What is it for?', default: 'business', options: [
    { value: 'personal', label: 'own use', description: 'A hobby project.' },
    { value: 'business', label: 'an organisation runs it', description: 'A company runs it.', says: 'an organisation runs it', orMore: 'it is more than a hobby' },
    { value: 'product', label: 'a product', description: 'Shipped to others.', says: 'it is sold' },
  ] },
  { key: 'TEAM', title: 'Team', label: 'Who builds it?', default: 'small', options: [
    { value: 'small', label: 'one or two', description: 'One or two developers.' },
    { value: 'team', label: 'a team', description: 'A team.' },
  ] },
]
const scope = (when?: ConcernScope['when']): ConcernScope => ({ group: 'project', questions: QUESTIONS, ...(when ? { when } : {}) })

describe('the project profile', () => {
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

  it('says in words what switches a pack on, and which answers are none of the profile\'s (Answer switches a pack on)', () => {
    const rule = scope([{ USE: ['product'] }, { USE: ['business'], TEAM: ['team'] }])
    expect(whyOff(rule, {})).toBe('it is sold; or an organisation runs it and Team: a team')
    expect(whyOff(rule, { TEAM: 'team' })).toBe('')
    expect(whyOn(rule, { TEAM: 'team' })).toBe('an organisation runs it and Team: a team')
    expect(whyOn(rule, {})).toBe('')
    // Every answer but one is said as one thing, where the question says how.
    expect(whyOff(scope([{ USE: ['business', 'product'] }]), { USE: 'personal' })).toBe('it is more than a hobby')
    // The condition met, not the answer given: that is the reason.
    expect(whyOn(scope([{ USE: ['business', 'product'] }]), { USE: 'product' })).toBe('it is more than a hobby')
    expect(whyOn(scope(), {})).toBe('every project')
    expect(profileProblem(QUESTIONS, { USE: 'product' })).toBeNull()
    expect(profileProblem(QUESTIONS, { SIZE: 'big' })).toBe('the project profile has no question SIZE; it asks USE, TEAM')
    expect(profileProblem(QUESTIONS, { TEAM: 'crowd' })).toBe('"crowd" is not an answer to TEAM; it is one of small, team')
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
    expect(scopeProblems({ group: 'project', questions: [{ ...QUESTIONS[0], default: 'huge' }] }, undefined, params)).toContain('scope question USE: its default "huge" is none of its answers')
    expect(scopeProblems(scope(), [{ when: { USE: ['product'] }, answers: { NOPE: 'x' } }], params)).toContain('hub.concern.scopeAnswers[0]: the pack asks no question NOPE')
    expect(scopeProblems(scope(), [{ when: { USE: ['product'] }, answers: { GATE: 'loose' } }], params)).toContain('hub.concern.scopeAnswers[0]: GATE = "loose" is none of its options')
    expect(scopeProblems({ group: 'project', questions: [] }, undefined, params)).toContain('hub.concern.scope asks no question')
  })
})
