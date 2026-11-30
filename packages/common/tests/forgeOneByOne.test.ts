import { describe, expect, it } from 'vitest'
import { buildOneFixPrompt, distinctItems, goOneByOne, oneCounts, oneOutcome, readOneAnswer, type OneItem } from '../src/ai/forge'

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
    expect(oneCounts([oneOutcome(gap, false, ''), oneOutcome(gap, true, 'NOT APPLICABLE: x'), oneOutcome(gap, true, '')])).toEqual({ fixed: 1, notApplicable: 1, left: 1, broughtIn: 0 })
  })

  it('says how a finding that points outside the model is fixed in it', () => {
    const measure = { rule: 'measure-with-arguments', message: 'Fitness function "Fast search": measure "playwright tests/search.spec.ts" has the repository\'s arguments.', nodeId: 'ff1' }
    expect(buildOneFixPrompt('finding', measure, 1, 1, 'x')).toContain('the sensor\'s name alone on the measure line')
    expect(buildOneFixPrompt('finding', gap, 1, 1, 'x')).not.toContain('sensor')
  })
})

/** A model as a set of findings the fake AI's prompts change. */
function fakeModel(start: OneItem[]) {
  let items = [...start]
  const prompts: string[] = []
  return {
    prompts,
    itemsNow: () => items,
    set: (next: OneItem[]) => { items = next },
    get: () => items,
  }
}

const a = { rule: 'r', message: 'A has no scenario.', nodeId: 'a' }
const b = { rule: 'r', message: 'B has no scenario.', nodeId: 'b' }
const brought = { rule: 'quote-value-missing', message: 'The scenario of A drops the value.', nodeId: 'sa' }

describe('the AI hears what came of its change (the count goes down, not up)', () => {
  it('tells the AI an item is still there and lets it try again in the same conversation', async () => {
    const m = fakeModel([a])
    let calls = 0
    const outcomes = await goOneByOne<string>({
      kind: 'gap', description: 'd', itemsNow: m.itemsNow,
      ask: async (prompt, history) => {
        m.prompts.push(prompt)
        calls++
        if (calls === 2) {
          // The second try sees the first in its history, and the check's word.
          expect(history).toEqual(['turn 1'])
          expect(prompt).toContain('It is still there, so your change did not fix it: A has no scenario.')
          m.set([])
        }
        return { summary: 'FIXED: added a scenario', history: [`turn ${calls}`] }
      },
    })
    expect(calls).toBe(2)
    expect(outcomes).toEqual([expect.objectContaining({ ...a, status: 'fixed' })])
  })

  it('tells the AI what its change brought in, and goes through what it left as items of their own', async () => {
    const m = fakeModel([a, b])
    const outcomes = await goOneByOne<string>({
      kind: 'finding', description: 'd', itemsNow: m.itemsNow, retries: 1,
      ask: async (prompt) => {
        m.prompts.push(prompt)
        // Fixing A brings in a finding the AI does not manage to fix.
        if (prompt.includes('This is 1 of 2')) m.set([b, brought])
        if (prompt.includes('This is 2 of 3')) m.set([brought])
        if (prompt.includes('This is 3 of 3')) m.set([])
        return { summary: 'FIXED: done', history: [] }
      },
    })
    expect(m.prompts[1]).toContain('- It is gone.')
    expect(m.prompts[1]).toContain('Your change brought in 1 new finding:\n  - The scenario of A drops the value. (rule quote-value-missing, element sa)')
    expect(outcomes.map((o) => [o.nodeId, o.status, o.broughtIn])).toEqual([
      ['a', 'fixed', 1],
      ['b', 'fixed', undefined],
      ['sa', 'fixed', undefined],
    ])
    expect(m.get()).toEqual([])
  })

  it('goes through errors only, and does not tell warnings a goal turned into errors as brought in', async () => {
    // B is a warning until A's fix puts the rule's coverage below its goal.
    const m = fakeModel([a, { ...b, severity: 'warning' }])
    const outcomes = await goOneByOne<string>({
      kind: 'finding', description: 'd', itemsNow: m.itemsNow,
      ask: async (prompt) => {
        m.prompts.push(prompt)
        m.set([{ ...b, severity: 'error' }])
        return { summary: 'FIXED: done', history: [] }
      },
    })
    expect(m.prompts).toHaveLength(1)
    expect(m.prompts[0]).toContain('This is 1 of 1')
    expect(outcomes.map((o) => [o.nodeId, o.status, o.broughtIn])).toEqual([['a', 'fixed', undefined]])
  })

  it('takes the AI\'s word that an item does not apply, without asking again', async () => {
    const m = fakeModel([a])
    let calls = 0
    const outcomes = await goOneByOne<string>({
      kind: 'gap', description: 'd', itemsNow: m.itemsNow,
      ask: async () => { calls++; return { summary: 'NOT APPLICABLE: no such thing here', history: [] } },
    })
    expect(calls).toBe(1)
    expect(outcomes[0]).toMatchObject({ status: 'not-applicable', reason: 'no such thing here' })
  })

  it('goes through each item once and stops at its limit, however much the changes bring in', async () => {
    const m = fakeModel([a])
    let n = 0
    const outcomes = await goOneByOne<string>({
      kind: 'finding', description: 'd', itemsNow: m.itemsNow, retries: 0, limit: 5,
      // Every change brings in a new finding and fixes nothing.
      ask: async () => { n++; m.set([...m.get(), { rule: 'r', message: `new ${n}`, nodeId: `n${n}` }]); return { summary: 'FIXED: tried', history: [] } },
    })
    expect(outcomes).toHaveLength(5)
    expect(new Set(outcomes.map((o) => o.nodeId)).size).toBe(5)
  })
})
