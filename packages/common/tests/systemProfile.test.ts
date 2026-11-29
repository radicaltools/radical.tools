import { describe, expect, it } from 'vitest'
import { fullProfile, packFits, profileAnswersFor, profileLine, profileRuleProblems, SYSTEM_PROFILE_QUESTIONS } from '../src/systemProfile'
import type { TemplateParam } from '../src/hubFormat'
import type { ProfileAnswers } from '../src/systemProfile'

describe('the system profile', () => {
  it('takes the default of each question left unanswered', () => {
    expect(fullProfile({ SCALE: 'large' })).toEqual({ USERS: 'known', TENANTS: 'one', IMPACT: 'customers', SCALE: 'large', PERSONAL_DATA: 'contact', TEAM: 'few' })
    for (const q of SYSTEM_PROFILE_QUESTIONS) expect(q.options.some((o) => o.value === q.default), q.key).toBe(true)
    expect(profileLine({ TENANTS: 'several' })).toContain('How many customer organisations share it? several organisations')
  })

  it('a pack fits when it says nothing, or one of its conditions holds with every key it names; [] fits none', () => {
    expect(packFits(undefined, { TENANTS: 'several' })).toBe(true)
    expect(packFits([{}], undefined)).toBe(true)
    expect(packFits([], { TENANTS: 'several' })).toBe(false)
    const fits = [{ TEAM: ['teams'] }, { USERS: ['public'], TEAM: ['team', 'teams'] }]
    expect(packFits(fits, { TEAM: 'teams' })).toBe(true)
    expect(packFits(fits, { USERS: 'public', TEAM: 'team' })).toBe(true)
    // AND: public alone, with the default team of a few, is not enough.
    expect(packFits(fits, { USERS: 'public' })).toBe(false)
    expect(packFits([{ TENANTS: ['several'] }], undefined)).toBe(false)
  })

  it('proposes a pack\'s answers from the first rule that holds for each question', () => {
    const rules: ProfileAnswers[] = [
      { when: { IMPACT: ['critical'] }, answers: { TIER: '99.95', DRILL: 'auto' } },
      { when: { TEAM: ['few'] }, answers: { DRILL: 'manual' } },
      { when: {}, answers: { TIER: '99.9' } },
    ]
    expect(profileAnswersFor(rules, { IMPACT: 'critical', TEAM: 'few' })).toEqual({ TIER: '99.95', DRILL: 'auto' })
    expect(profileAnswersFor(rules, { IMPACT: 'workaround' })).toEqual({ DRILL: 'manual', TIER: '99.9' })
    expect(profileAnswersFor(undefined, {})).toEqual({})
  })

  it('names a key that is no question, an answer none of its options, and an answer to a question the pack does not ask', () => {
    const params: TemplateParam[] = [{ key: 'TIER', label: 'Target?', options: [{ value: '99.9', label: '99.9' }] }] as TemplateParam[]
    expect(profileRuleProblems([{ TENANTS: ['several'] }], [{ when: { IMPACT: ['critical'] }, answers: { TIER: '99.9' } }], params)).toEqual([])
    const problems = profileRuleProblems(
      [{ SIZE: ['big'] } as never, { TEAM: ['huge'] }],
      [{ when: { USERS: ['robots'] }, answers: { TIER: '42', NOPE: 'x' } }],
      params,
    )
    expect(problems).toEqual([
      'hub.concern.fits[0]: SIZE is no question of the system profile',
      'hub.concern.fits[1]: TEAM = "huge" is none of its answers',
      'hub.concern.profileAnswers[0].when: USERS = "robots" is none of its answers',
      'hub.concern.profileAnswers[0]: TIER = "42" is none of its options',
      'hub.concern.profileAnswers[0]: the pack asks no question NOPE',
    ])
  })
})
