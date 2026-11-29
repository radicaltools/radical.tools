import { describe, expect, it } from 'vitest'
import { buildClarifyPrompt, parseClarifyReply, PROFILE_QUESTION_PREFIX, profileArg, profileOfClarify, withProfileQuestions } from '../src/ai/forge'

const DESCRIPTION = 'Readers reserve a book online and pick it up in the shop within three days. About 200 reservations a day, one shop.'

describe('the system profile in a Forge run', () => {
  it('the Requirements stage asks the six questions, the model proposing what the description settles with its words, the defaults the rest (System profile asked in Requirements)', () => {
    const json = buildClarifyPrompt('Requirements', DESCRIPTION, undefined, undefined, 'json', { stage: 'requirements' })
    expect(json).toContain('The system profile: six plain questions')
    expect(json).toContain('- TENANTS: How many customer organisations share it? [one = one organisation:')
    expect(json).toContain('{"id": "profile", "question": "System profile", "kind": "text", "answers": [...]}')
    // Only the Requirements stage asks it.
    expect(buildClarifyPrompt('C4 model', DESCRIPTION, undefined, undefined, 'json')).not.toContain('system profile')
    const ask = buildClarifyPrompt('Requirements', DESCRIPTION, undefined, undefined, 'ask', { stage: 'requirements' })
    expect(ask).toContain('Pass the answers to forge_generate as profile: { KEY: value }.')

    const reply = parseClarifyReply(JSON.stringify([
      { id: 'q1', question: 'Do readers need an account?', kind: 'text' },
      { id: 'profile', question: 'System profile', kind: 'text', answers: [
        { pack: 'profile', key: 'TENANTS', answer: 'one', because: 'one shop' },
        { pack: 'profile', key: 'SCALE', answer: 'small', because: 'About 200 reservations a day' },
        { pack: 'profile', key: 'NOPE', answer: 'x' },
        { pack: 'profile', key: 'TEAM', answer: 'a dozen' },
      ] },
    ]))!
    const questions = withProfileQuestions(reply)
    expect(questions.map((q) => q.id)).toEqual(['q1', 'profile:USERS', 'profile:TENANTS', 'profile:IMPACT', 'profile:SCALE', 'profile:PERSONAL_DATA', 'profile:TEAM'])
    const tenants = questions.find((q) => q.id === `${PROFILE_QUESTION_PREFIX}TENANTS`)!
    expect(tenants).toMatchObject({ kind: 'select', defaultOption: 'one organisation', fromDescription: 'one shop' })
    expect(tenants.options).toEqual(['one organisation', 'several organisations'])
    // An answer that is none of the options: the default, unmarked.
    expect(questions.find((q) => q.id === 'profile:TEAM')).toMatchObject({ defaultOption: 'one or a few people' })
    expect(questions.find((q) => q.id === 'profile:TEAM')!.fromDescription).toBeUndefined()

    // Skipped: what each starts at; answered: the user's choice.
    expect(profileOfClarify(questions, undefined)).toEqual({ USERS: 'known', TENANTS: 'one', IMPACT: 'customers', SCALE: 'small', PERSONAL_DATA: 'contact', TEAM: 'few' })
    expect(profileOfClarify(questions, { 'profile:TENANTS': 'several organisations' })!.TENANTS).toBe('several')
    expect(profileOfClarify([{ id: 'q1', question: 'x', kind: 'text' }], undefined)).toBeNull()
  })

  it('an agent passes the profile as answers by key, values or labels, and a wrong one is refused', () => {
    expect(profileArg({ TENANTS: 'several', SCALE: 'large' })).toEqual({ TENANTS: 'several', SCALE: 'large' })
    expect(profileArg({ USERS: 'anyone on the internet' })).toEqual({ USERS: 'public' })
    expect(profileArg(undefined)).toEqual({})
    expect(profileArg({ SIZE: 'big' })).toContain('SIZE is none of USERS, TENANTS')
    expect(profileArg({ TENANTS: 'many' })).toBe('profile: TENANTS must be one of one, several')
    expect(profileArg(['one'])).toContain('must be an object')
  })
})
