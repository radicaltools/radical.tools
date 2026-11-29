import { describe, expect, it } from 'vitest'
import { builtInGovernanceMetamodel } from '../src/metamodel'
import { CHECK_RULES, FOLDER_RULES, strictCheckConfig } from '../src/check'
import { CONCERNS_QUESTION_ID, FORGE_CHECK_PERSON_SETTLES, FORGE_CHECK_WAITS_FOR_CODE, REVIEW_CHECKED_GROUPS, SETTLE_CONCERN_TOOL, buildCheckFixPrompt, forgeCheckGuard, forgeCheckOf, forgeModelCheck, formatForgeCheck, isModelFinding, notNeededConcernAdr, quotesDescription, skippedClarifyAnswers, withConcernQuestions } from '../src/ai/forge'
import { checkModel } from '../src/check'
import type { C4Node, C4Relation, DiagramData } from '../src/c4'

const node = (id: string, type: string, label: string, extra: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 80, collapsed: false, ...extra }) as unknown as C4Node
const rel = (id: string, sourceId: string, targetId: string, relationType: string, extra: Record<string, unknown> = {}): C4Relation =>
  ({ id, sourceId, targetId, relationType, ...extra }) as unknown as C4Relation

const need = node('n', 'need', 'Click & collect', { description: 'Shoppers reserve products online.' })
const req = node('r', 'requirement', 'Reserve online', { ears_type: 'ubiquitous', action: 'let shoppers reserve products online' })
const scenario = node('s', 'scenario', 'Reserve a product', { given: 'a shopper', when: 'they reserve a product', then: 'the store holds it' })
const model = (more: { nodes?: C4Node[]; relations?: C4Relation[] } = {}): DiagramData => ({
  nodes: [need, req, scenario, ...(more.nodes ?? [])],
  relations: [rel('d', 'r', 'n', 'derives', { quote: 'Shoppers reserve products online' }), rel('v', 's', 'r', 'verifies'), ...(more.relations ?? [])],
  metamodel: builtInGovernanceMetamodel(),
})
const config = { rules: { 'requirement-unsatisfied': 'error' as const, 'scenario-without-metrics': 'error' as const } }

describe('a Forge run and the model\'s check.json (Forge fixes what the check finds)', () => {
  it('fails the model on a rule of the model, and leaves out a scenario\'s tests, which come with the code', () => {
    const check = forgeModelCheck(model(), config)
    expect(check.gate).toBe('check.json')
    expect(check.passes).toBe(false)
    expect(check.toFix.map((f) => [f.rule, f.nodeId])).toEqual([['requirement-unsatisfied', 'r']])
    const prompt = buildCheckFixPrompt(check)
    expect(prompt).toContain('the model fails the model\'s check.json on 1 finding')
    expect(prompt).toContain('- requirement-unsatisfied: ')
    expect(prompt).toContain('(node r)')
    expect(prompt).not.toContain('scenario-without-metrics')
    expect(prompt).toContain('Delete nothing the person made, never change the text of a need')
  })

  it('passes once the requirement is satisfied, and lists the findings the run made first', () => {
    const system = node('sys', 'system', 'Shop')
    expect(forgeModelCheck(model({ nodes: [system], relations: [rel('sat', 'sys', 'r', 'satisfies')] }), config).passes).toBe(true)
    expect(formatForgeCheck(forgeModelCheck(model({ nodes: [system], relations: [rel('sat', 'sys', 'r', 'satisfies')] }), config))).toEqual(['The model passes the model\'s check.json (radical check, the implementation left out).'])
    const other = node('r2', 'requirement', 'Pick up', { ears_type: 'ubiquitous', action: 'hold the product' })
    const check = forgeModelCheck(model({ nodes: [other], relations: [rel('d2', 'r2', 'n', 'derives', { quote: 'reserve products online' })] }), config)
    expect(buildCheckFixPrompt(check, new Set(['r2'])).split('\n').filter((l) => l.startsWith('- ')).map((l) => /\(node (\w+)\)/.exec(l)![1])).toEqual(['r2', 'r'])
  })

  it('a finding within its baseline passes; without check.json the strict gate checks it', () => {
    expect(forgeModelCheck(model(), { rules: { 'requirement-unsatisfied': { severity: 'error', max: 1 } } }).passes).toBe(true)
    const strict = forgeModelCheck(model(), null)
    expect(strict.gate).toBe('strict')
    expect(strict.toFix.some((f) => f.rule === 'requirement-unsatisfied')).toBe(true)
    // The goal of a model's metric is the model's; one read from the tests is not.
    expect(strict.toFix.some((f) => f.rule === 'goal-unmet' && f.code === 'requirements-satisfied')).toBe(true)
    expect(strict.toFix.some((f) => f.rule === 'goal-unmet' && f.code === 'scenarios-with-metrics')).toBe(false)
    expect(Object.keys(strictCheckConfig().rules!).length).toBeGreaterThan(0)
  })

  it('knows the model\'s rules from the implementation\'s', () => {
    const ids = new Set([...CHECK_RULES, ...FOLDER_RULES].map((r) => r.id))
    for (const id of [...FORGE_CHECK_WAITS_FOR_CODE, ...FORGE_CHECK_PERSON_SETTLES]) if (id !== 'baselines-pending') expect(ids.has(id), id).toBe(true)
    expect(isModelFinding({ rule: 'test-failed' })).toBe(false)
    expect(isModelFinding({ rule: 'metric-failed' })).toBe(false)
    expect(isModelFinding({ rule: 'requirement-without-scenario' })).toBe(true)
    expect(isModelFinding({ rule: 'goal-unmet', code: 'requirements-verified' })).toBe(false)
    expect(isModelFinding({ rule: 'concern-unaddressed' })).toBe(true)
  })

  it('an open concern left after Review is settled when it is of the security or operability group or the description calls for it; the others are the person\'s and do not fail the run', () => {
    const pack = { id: 'concern-backup', name: 'Backup', concern: { id: 'backup', why: 'Data is lost.' }, templateParams: [{ key: 'RPO', label: 'How much data may be lost?', options: [{ value: 'hour', label: 'An hour' }, { value: 'day', label: 'A day' }], defaultValue: 'day' }] }
    const concern = { rule: 'concern-unaddressed', key: 'concern-unaddressed', severity: 'error' as const, code: 'concern-backup', message: 'Backup: Data is lost. No accepted ADR marked "backup" settles it for Orders.', nodeId: 'db' }
    const check = forgeCheckOf({ findings: [concern] } as never, 'check.json')
    // A live run settled every open concern and brought in 44 packs.
    expect(check.passes).toBe(true)
    expect(check.toSettle).toHaveLength(1)
    const prompt = buildCheckFixPrompt(check, new Set(), undefined, [pack as never])
    expect(prompt).toContain('passes the model\'s check.json but for the open concerns below')
    expect(prompt).toContain('each one of the security or operability group, and any other only when the description calls for what it covers')
    expect(prompt).toContain('Leave the others alone: they are the person\'s to decide')
    expect(prompt).toContain('- concern-backup (Backup):')
    expect(prompt).toContain('  - RPO: How much data may be lost? [hour = An hour; day = A day] (default day)')
    expect(SETTLE_CONCERN_TOOL.inputSchema.required).toEqual(['packId'])
    expect(REVIEW_CHECKED_GROUPS).toEqual(['security', 'operability'])
    const mcp = formatForgeCheck(check).join('\n')
    expect(mcp).toContain('The model passes the model\'s check.json')
    expect(mcp).toContain('ask the person about them as in the Review stage, checked those of the security and operability groups')
    expect(mcp).toContain('record each one left out as not needed')
    expect(mcp).toContain('they do not fail the run')
    // With a finding to fix too, the run fails on that finding alone.
    const failing = forgeCheckOf({ findings: [concern, { rule: 'requirement-unsatisfied', key: 'requirement-unsatisfied', severity: 'error', message: 'x', nodeId: 'r' }] } as never, 'check.json')
    expect(failing.passes).toBe(false)
    expect(buildCheckFixPrompt(failing)).toContain('fails the model\'s check.json on 1 finding')
  })

  it('the words quoted for a concern must be the description\'s, as written', () => {
    const description = 'Readers reserve a book online. Every "backup" runs nightly; data must survive a disaster.'
    expect(quotesDescription(description, 'data must survive a disaster')).toBe(true)
    expect(quotesDescription(description, 'Every backup runs nightly')).toBe(true)
    expect(quotesDescription(description, 'must be accessible to everyone')).toBe(false)
    expect(quotesDescription(description, 'surviv')).toBe(false)
    expect(quotesDescription(description, 'a')).toBe(false)
    expect(quotesDescription(description, undefined)).toBe(false)
  })

  it('Review tries to address the open concerns: security and operability checked, skipping takes them, one left out is recorded as not needed', () => {
    const pack = (id: string, name: string, group: string) => ({ id, name, description: name, concern: { id: id.replace('concern-', ''), why: `${name} matters.`, trigger: 'LIST NODES WHERE type = "database"', group } })
    const packs = [pack('concern-backup-recovery', 'Backup', 'operability'), pack('concern-encryption', 'Encryption', 'security'), pack('concern-api-errors', 'Errors', 'api'), pack('concern-retention', 'Retention', 'compliance')]
    const { questions } = withConcernQuestions([{ id: CONCERNS_QUESTION_ID, question: 'Settle?', kind: 'select', multiSelect: true, options: packs.map((p) => p.name), answers: [{ pack: 'concern-retention', key: 'K', answer: 'x', because: 'kept for a year' }] }], packs as never, 'review')
    const choose = questions.find((q) => q.id === CONCERNS_QUESTION_ID)!
    expect(choose.options).toEqual(['Backup', 'Encryption', 'Errors', 'Retention'])
    expect([...choose.defaultOptions!].sort()).toEqual(['Backup', 'Encryption', 'Retention'])
    expect(choose.question).toContain('one you uncheck is recorded as not needed')
    expect(skippedClarifyAnswers(questions, 'review')).toEqual({ [CONCERNS_QUESTION_ID]: choose.defaultOptions })
    expect(skippedClarifyAnswers(questions, 'requirements')).toEqual({})

    // Not needed: an accepted ADR marked with the concern settles it, and asks for no fitness function.
    const db = node('db', 'database', 'Orders DB')
    const { node: adr, constrains } = notNeededConcernAdr(packs[2] as never, ['db'], '2026-11-29')
    expect(adr.properties).toMatchObject({ status: 'accepted', concern: 'api-errors', concern_outcome: 'not-needed' })
    expect(adr.properties.decision).toContain('does not settle "Errors"')
    const withAdr = model({ nodes: [db, node('a', 'adr', adr.label, adr.properties)], relations: constrains.map((t, i) => rel(`c${i}`, 'a', t, 'constrains')) })
    const before = checkModel(model({ nodes: [db] }), { rules: { 'concern-unaddressed': 'error', 'adr-without-fitness-fn': 'error' } }, { concerns: [packs[2] as never] })
    expect(before.findings.some((f) => f.rule === 'concern-unaddressed')).toBe(true)
    const after = checkModel(withAdr, { rules: { 'concern-unaddressed': 'error', 'adr-without-fitness-fn': 'error' } }, { concerns: [packs[2] as never] })
    expect(after.findings.filter((f) => f.rule === 'concern-unaddressed' || f.rule === 'adr-without-fitness-fn')).toEqual([])
  })

  it('a fitness function\'s check, like a scenario\'s, comes with the code', () => {
    expect(isModelFinding({ rule: 'fitness-fn-without-metrics' })).toBe(false)
    expect(isModelFinding({ rule: 'goal-unmet', code: 'fitness-fns-with-metrics' })).toBe(false)
    expect(isModelFinding({ rule: 'metric-invalid' })).toBe(true)
  })

  it('a round of the check deletes nothing the person made and never rewrites a need', () => {
    const made = new Set(['x'])
    const typeOf = (id: string) => ({ n: 'need', r: 'requirement' } as Record<string, string>)[id]
    const same = (id: string) => id
    expect(forgeCheckGuard('delete_node', { id: 'r' }, same, made, typeOf)).toContain('deletes nothing the person made')
    expect(forgeCheckGuard('delete_node', { id: 'x' }, same, made, typeOf)).toBeNull()
    expect(forgeCheckGuard('delete_relation', { id: 'd' }, same, made, typeOf)).toContain('was not made by this Forge run')
    expect(forgeCheckGuard('update_node', { id: 'n', description: 'other words' }, same, made, typeOf)).toContain('the words of a need are the person\'s')
    expect(forgeCheckGuard('update_node', { id: 'r', properties: { action: 'x' } }, same, made, typeOf)).toBeNull()
    expect(forgeCheckGuard('reset_diagram', {}, same, made, typeOf)).toContain('never clears the model')
    expect(forgeCheckGuard('create_view', { name: 'C4 Containers' }, same, made, typeOf)).toContain('makes and keeps the views of a run itself')
    expect(forgeCheckGuard('add_relation', { sourceId: 'a', targetId: 'r', relationType: 'satisfies' }, same, made, typeOf)).toBeNull()
  })
})
