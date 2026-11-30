import { describe, expect, it } from 'vitest'
import { changeFeedback, formatChangeFeedback, formatChangeFeedbackBrief } from '../src/ai/forge'

const unsatisfied = { rule: 'requirement-unsatisfied', message: 'Requirement "Reserve" is satisfied by nothing.', nodeId: 'r1' }
const noScenario = { rule: 'requirement-without-scenario', message: 'No scenario verifies requirement "Reserve".', nodeId: 'r1' }
const measure = { rule: 'measure-with-arguments', message: 'Fitness function "Fast": measure "playwright a.spec.ts" has the repository\'s arguments.', nodeId: 'ff1' }
const quote = { rule: 'derives-quote-missing', message: 'Requirement "Reserve" quotes nothing of its need.', nodeId: 'r1' }

describe('what a change did to the model\'s check (every change tells the agent)', () => {
  it('tells apart what a later stage fills, what this stage is to fill, and what to fix now', () => {
    // The Fitness stage adds a fitness function with arguments and a requirement.
    const fb = changeFeedback([], [unsatisfied, noScenario, measure], { current: 'fitness', done: ['requirements', 'domain'] })
    expect(fb.now).toEqual([measure])
    expect(fb.thisStage).toEqual([])
    expect(fb.later.map((f) => [f.rule, f.stage])).toEqual([['requirement-unsatisfied', 'c4'], ['requirement-without-scenario', 'scenarios']])

    const text = formatChangeFeedback(fb, true)!
    expect(text).toContain('radical check after this change: 3 new findings.')
    expect(text).toContain('To fix now: nothing later in the run fills it, so most likely your change is wrong')
    expect(text).toContain(`  - ${measure.message} (rule measure-with-arguments, element ff1)`)
    expect(text).toContain('Fine for now, a later stage fills them: 1 for C4 model, 1 for Gherkin scenarios.')
  })

  it('gives the stage being generated what it is to fill, and a stage done what it left', () => {
    const during = changeFeedback([], [noScenario, quote], { current: 'scenarios', done: ['requirements'] })
    expect(during.thisStage).toEqual([noScenario])
    // A requirement quoting nothing, its stage done: the change's own.
    expect(during.now).toEqual([quote])
    expect(formatChangeFeedback(during, true)).toContain('For this stage to fill before it ends:\n  - No scenario verifies requirement "Reserve".')
  })

  it('counts what the change took away, and a finding whose words changed at the same place is not new', () => {
    const fb = changeFeedback([unsatisfied, measure], [{ ...measure, message: 'other words' }], { done: [] })
    expect(fb).toMatchObject({ now: [], thisStage: [], later: [], gone: 1 })
    expect(formatChangeFeedback(fb, true)).toBe('radical check after this change: 0 new findings, 1 gone.')
    expect(formatChangeFeedback(changeFeedback([measure], [measure]), true)).toBeNull()
  })

  it('tells as brought in only what is new at its place, not warnings a goal turned into errors', () => {
    // One requirement more without a scenario put coverage below its goal:
    // the rule's findings, warnings before, are errors now, all at once.
    const other = { rule: 'requirement-without-scenario', message: 'No scenario verifies requirement "Pay".', nodeId: 'r2' }
    const goal = { rule: 'goal-unmet', message: 'Requirements with a scenario: 97% (goal 98%).' }
    const fb = changeFeedback([{ ...other, severity: 'warning' }], [{ ...other, severity: 'error' }, { ...noScenario, severity: 'error' }, { ...goal, severity: 'error' }])
    expect(fb.now).toEqual([{ ...noScenario, severity: 'error' }, { ...goal, severity: 'error' }])
    expect(fb.gone).toBe(0)
    // Back above the goal: what the change settled is gone, the warnings it
    // turned back are not counted as gone.
    const back = changeFeedback([{ ...other, severity: 'error' }, { ...noScenario, severity: 'error' }, { ...goal, severity: 'error' }], [{ ...other, severity: 'warning' }])
    expect(back).toMatchObject({ now: [], gone: 2 })
    // A warning that comes in is no finding to fix.
    expect(changeFeedback([], [{ ...measure, severity: 'warning' }]).now).toEqual([])
  })

  it('says it in a few lines for an agent: what to fix now, the rest counted, nothing when nothing came in', () => {
    const fb = changeFeedback([], [unsatisfied, noScenario, measure, quote], { current: 'requirements', done: [] })
    const text = formatChangeFeedbackBrief(fb, true)!
    expect(text.split('\n')).toEqual([
      'radical check after this change: 4 new findings.',
      'To fix now (nothing later in the run fills it; most likely your change):',
      `  - ${measure.message} (rule measure-with-arguments, element ff1)`,
      `1 for this stage to fill (e.g. ${quote.message.replace(/\.$/, '')}); 2 a later stage fills (fine for now).`,
    ])
    // Only taken away: nothing to say.
    expect(formatChangeFeedbackBrief(changeFeedback([measure], []), true)).toBeNull()
  })

  it('fills a goal at the stage of the rule its metric counts, and a goal whose percent moved is not new', () => {
    const goal = (percent: number) => ({ rule: 'goal-unmet', code: 'requirements-satisfied', message: `Requirements satisfied: ${percent}% (0 of 1), below the goal of 100%.` })
    const fb = changeFeedback([], [goal(0)], { current: 'requirements', done: [] })
    expect(fb.now).toEqual([])
    expect(fb.later.map((f) => f.stage)).toEqual(['c4'])
    expect(changeFeedback([goal(0)], [goal(50)], { current: 'requirements', done: [] })).toMatchObject({ now: [], thisStage: [], later: [], gone: 0 })
  })

  it('outside a run says what is new, to fix before finishing', () => {
    const fb = changeFeedback([], [unsatisfied])
    expect(fb.now).toEqual([unsatisfied])
    expect(formatChangeFeedback(fb, false)).toContain('New (fine while you are still building; fix them before you finish):')
  })
})
