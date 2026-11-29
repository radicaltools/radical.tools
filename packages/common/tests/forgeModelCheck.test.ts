import { describe, expect, it } from 'vitest'
import { builtInGovernanceMetamodel } from '../src/metamodel'
import { CHECK_RULES, FOLDER_RULES, strictCheckConfig } from '../src/check'
import { CONCERNS_QUESTION_ID, FORGE_CHECK_PERSON_SETTLES, FORGE_CHECK_WAITS_FOR_CODE, REVIEW_CHECKED_GROUPS, SETTLE_CONCERN_TOOL, buildCheckFixPrompt, forgeCheckGuard, forgeCheckOf, forgeModelCheck, formatForgeCheck, isModelFinding, NOT_NEEDED_LABEL, buildClarifyPrompt, notNeededAdrOf, notNeededConcernsAdr, quotesDescription, skippedClarifyAnswers, withConcernQuestions } from '../src/ai/forge'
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
    const pack = { id: 'concern-backup', name: 'Backup', concern: { id: 'backup', why: 'Data is lost.', group: 'operability', fits: [{}] }, templateParams: [{ key: 'RPO', label: 'How much data may be lost?', options: [{ value: 'hour', label: 'An hour' }, { value: 'day', label: 'A day' }], defaultValue: 'day' }] }
    const concern = { rule: 'concern-unaddressed', key: 'concern-unaddressed', severity: 'error' as const, code: 'concern-backup', message: 'Backup: Data is lost. No accepted ADR marked "backup" settles it for Orders.', nodeId: 'db' }
    const check = forgeCheckOf({ findings: [concern] } as never, 'check.json')
    // A live run settled every open concern and brought in 44 packs.
    expect(check.passes).toBe(true)
    expect(check.toSettle).toHaveLength(1)
    const prompt = buildCheckFixPrompt(check, new Set(), undefined, [pack as never])
    expect(prompt).toContain('passes the model\'s check.json but for the open concerns below')
    expect(prompt).toContain('Settle with settle_concern those the system profile fits (USERS = known')
    expect(prompt).toContain('): concern-backup; and any other only when the description calls for what it covers')
    // A pack the profile does not fit is left to the description.
    const tenants = { ...pack, id: 'concern-backup', concern: { ...pack.concern, fits: [{ TENANTS: ['several'] }] } }
    expect(buildCheckFixPrompt(check, new Set(), undefined, [tenants as never])).toContain('): none; and any other')
    expect(buildCheckFixPrompt(check, new Set(), undefined, [tenants as never], { TENANTS: 'several' })).toContain('): concern-backup; and any other')
    expect(prompt).toContain('Leave the others alone: they are the person\'s to decide')
    expect(prompt).toContain('- concern-backup (Backup):')
    expect(prompt).toContain('  - RPO: How much data may be lost? [hour = An hour; day = A day] (default day)')
    expect(SETTLE_CONCERN_TOOL.inputSchema.required).toEqual(['packId'])
    expect(REVIEW_CHECKED_GROUPS).toEqual(['security', 'operability'])
    const mcp = formatForgeCheck(check).join('\n')
    expect(mcp).toContain('The model passes the model\'s check.json')
    expect(mcp).toContain('ask the person about them as in the Review stage, checked those the description calls for and those of the security and operability groups the system profile fits (none)')
    expect(formatForgeCheck(check, undefined, [pack as never]).join('\n')).toContain('the system profile fits (concern-backup)')
    expect(mcp).toContain('record those left out as not needed, all in the one accepted ADR labelled "Concerns not needed"')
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

  it('Review checks the security and operability concerns the system profile fits, skipping takes them, and those left out are recorded as not needed in one ADR (Fitting concerns checked in Review)', () => {
    const pack = (id: string, name: string, group: string, fits?: unknown) => ({ id, name, description: name, concern: { id: id.replace('concern-', ''), why: `${name} matters.`, trigger: 'LIST NODES WHERE type = "database"', group, ...(fits ? { fits } : {}) } })
    const packs = [pack('concern-backup-recovery', 'Backup', 'operability', [{}]), pack('concern-tenant-isolation', 'Tenants', 'security', [{ TENANTS: ['several'] }]), pack('concern-api-errors', 'Errors', 'api', [{}]), pack('concern-retention', 'Retention', 'compliance')]
    // The profile decides, whatever the model names: Backup fits every system; tenant isolation, with one
    // customer organisation, does not; Errors fits too, but is not of security or operability.
    const all = { id: CONCERNS_QUESTION_ID, question: 'Settle?', kind: 'select' as const, multiSelect: true, options: packs.map((p) => p.name), answers: [{ pack: 'concern-retention', key: 'K', answer: 'x', because: 'kept for a year' }] }
    const { questions } = withConcernQuestions([all], packs as never, 'review', { TENANTS: 'one' })
    expect(withConcernQuestions([all], packs as never, 'review', { TENANTS: 'several' }).questions.find((q) => q.id === CONCERNS_QUESTION_ID)!.defaultOptions).toContain('Tenants')
    const choose = questions.find((q) => q.id === CONCERNS_QUESTION_ID)!
    // Every open concern is shown; checked: the fitting one of security and operability, and what the description calls for.
    expect([...choose.options!].sort()).toEqual(['Backup', 'Errors', 'Retention', 'Tenants'])
    expect([...choose.defaultOptions!].sort()).toEqual(['Backup', 'Retention'])
    expect(choose.question).toContain('those of security and operability your system profile fits; those left unchecked are recorded as not needed')
    expect(skippedClarifyAnswers(questions, 'review')).toEqual({ [CONCERNS_QUESTION_ID]: choose.defaultOptions })
    expect(skippedClarifyAnswers(questions, 'requirements')).toEqual({})
    expect(buildClarifyPrompt('Review', 'A bookshop.', packs as never, undefined, 'ask', { stage: 'review', profile: { TENANTS: 'one' } })).toContain('the system profile fits (USERS = known (people we know), TENANTS = one (one organisation)')
    expect(buildClarifyPrompt('Review', 'A bookshop.', packs as never, undefined, 'ask', { stage: 'review', profile: { TENANTS: 'one' } })).toContain('): Backup;')

    // Not needed: one accepted ADR marked with all the concerns left out settles each, and asks for no fitness function.
    const db = node('db', 'database', 'Orders DB')
    const rules = { rules: { 'concern-unaddressed': 'error', 'adr-without-fitness-fn': 'error' } } as const
    const both = { concerns: [packs[1], packs[2]] as never }
    const { node: adr, constrains } = notNeededConcernsAdr([{ pack: packs[1] as never, openFor: ['db'] }, { pack: packs[2] as never, openFor: ['db'] }], '2026-11-29')
    expect(adr.label).toBe(NOT_NEEDED_LABEL)
    expect(adr.properties).toMatchObject({ status: 'accepted', concern: 'tenant-isolation, api-errors', concern_outcome: 'not-needed' })
    expect(adr.properties.context).toContain('- **Tenants** (tenant-isolation): Tenants matters.')
    expect(adr.properties.context).toContain('- **Errors** (api-errors): Errors matters.')
    expect(constrains).toEqual(['db'])
    expect(checkModel(model({ nodes: [db] }), rules, both).findings.filter((f) => f.rule === 'concern-unaddressed')).toHaveLength(2)
    const a = node('a', 'adr', adr.label, adr.properties)
    const withAdr = model({ nodes: [db, a], relations: constrains.map((t, i) => rel(`c${i}`, 'a', t, 'constrains')) })
    expect(checkModel(withAdr, rules, both).findings.filter((f) => f.rule === 'concern-unaddressed' || f.rule === 'adr-without-fitness-fn')).toEqual([])
    // A concern left out later joins the same ADR.
    expect(notNeededAdrOf({ a } as never)).toBe(a)
    const more = notNeededConcernsAdr([{ pack: packs[0] as never, openFor: ['db'] }, { pack: packs[1] as never, openFor: ['db'] }], '2026-12-01', a)
    expect(more.node.properties.concern).toBe('tenant-isolation, api-errors, backup-recovery')
    expect(more.node.properties.date).toBe('2026-11-29')
    expect(more.node.properties.context.match(/\*\*Tenants\*\*/g)).toHaveLength(1)
    expect(more.node.properties.context).toContain('- **Backup** (backup-recovery)')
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
