import { describe, expect, it } from 'vitest'
import { buildOneFixPrompt, distinctItems, oneCounts, oneOutcome, readOneAnswer } from '../src/ai/forge'

const gap = { rule: 'requirement-without-scenario', message: 'Requirement "Cancel uncollected" has no scenario.', nodeId: 'r1' }

describe('the review one item at a time', () => {
  it('asks about one item, and reads its outcome from the model checked again, not from the AI\'s word (Review goes one by one)', () => {
    const prompt = buildOneFixPrompt('gap', gap, 3, 12, 'Readers reserve a book online.')
    expect(prompt).toContain('This is 3 of 12:')
    expect(prompt).toContain('- Requirement "Cancel uncollected" has no scenario. (rule requirement-without-scenario, element r1)')
    expect(prompt).toContain('"FIXED: <what you changed>" or "NOT APPLICABLE: <why it does not apply to this system>"')

    expect(readOneAnswer('Done.\nFIXED: added the scenario "Uncollected reservation cancelled".')).toEqual({ claim: 'fixed', reason: 'added the scenario "Uncollected reservation cancelled".' })
    expect(readOneAnswer('not applicable: the description has no cancellation')).toEqual({ claim: 'not-applicable', reason: 'the description has no cancellation' })

    // Gone from the model: fixed, whatever the AI said.
    expect(oneOutcome(gap, false, 'I looked at it.').status).toBe('fixed')
    // Still there: not applicable with its reason, or left.
    expect(oneOutcome(gap, true, 'NOT APPLICABLE: nothing to cancel')).toMatchObject({ status: 'not-applicable', reason: 'nothing to cancel' })
    expect(oneOutcome(gap, true, 'FIXED: added it')).toMatchObject({ status: 'left' })

    // One rule finding one element twice is one item.
    expect(distinctItems([gap, { ...gap, message: 'again' }, { ...gap, nodeId: 'r2' }])).toHaveLength(2)
    expect(oneCounts([oneOutcome(gap, false, ''), oneOutcome(gap, true, 'NOT APPLICABLE: x'), oneOutcome(gap, true, '')])).toEqual({ fixed: 1, notApplicable: 1, left: 1 })
  })
})
