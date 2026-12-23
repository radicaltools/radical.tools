/**
 * Concern packs — the Hub's packs of one concern each (catalogue/concern),
 * built from their specs (packs/<group>/<id>.ts).
 *
 *   - every pack's trigger runs, and it holds one decision and its rules
 *   - every pack meets the standard, and every group has packs
 *   - imported with every combination of answers and bound to an element its
 *     trigger finds, it settles its concern and brings in nothing the check
 *     flags but the tests the team still has to name
 *   - every file is what its spec builds
 */
import { describe, it, expect } from 'vitest'
import { readCatalogue, validateCatalogue, concernPacksOf } from '../src/catalogue'
import { alreadyProposed, answerTexts, buildConcernInsert, concernPackProblems, CONCERN_GROUPS, isConcernPack, openConcerns, pickVariant } from '@radical/common/concerns'
import { buildPackDoc, conditionLines, packFile, packFileText, specProblems, type PackSpec, type RuleSpec } from '../src/packSpec'
import { checkModel, parseConditions, type Measurement } from '@radical/common/check'
import { docToConcept } from '@radical/common/hubFormat'
import { boundImportProblems, shopModel } from '../src/packCheck'

const entries = readCatalogue()
const packs = entries.filter(({ doc }) => doc.hub.category === 'concern')
const specs = Object.values(import.meta.glob<{ default: PackSpec }>('../packs/**/*.ts', { eager: true })).map((m) => m.default)

describe('concern packs', () => {
  it('every pack has a trigger that parses, one decision and its rules', () => {
    expect(packs.length).toBeGreaterThan(0)
    expect(validateCatalogue(entries)).toEqual([])
    expect(concernPacksOf(entries).map((p) => p.id)).toEqual(packs.map(({ doc }) => doc.hub.id))
  })

  it('every pack meets the standard, and every group has packs', () => {
    for (const { file, doc } of packs) expect(concernPackProblems(doc), file).toEqual([])
    for (const spec of specs) expect(specProblems(spec), spec.id).toEqual([])
    const groups = new Set(packs.map(({ doc }) => doc.hub.concern?.group))
    for (const g of CONCERN_GROUPS) expect(groups.has(g.id), `group ${g.id} has no pack`).toBe(true)
  })

  it('specProblems: names a rule whose cadence, sensor or conditions a pack cannot hold', () => {
    const problemsWith = (change: Partial<RuleSpec>): string[] => specProblems({ ...specs[0], rules: [{ id: 'r', label: 'R', rule: 'It holds.', measured: 'A test.', characteristic: 'security', ...(change.sensor || change.manual || change.metrics ? {} : { tested: true as const }), ...change }] })
    expect(problemsWith({})).toEqual([])
    expect(problemsWith({ characteristic: 'usability' as never })).toEqual([expect.stringContaining('characteristic "usability" is not one of')])
    expect(problemsWith({ trigger: 'hourly' as never })).toEqual([expect.stringContaining('trigger "hourly" is not one of')])
    expect(problemsWith({ every: 'quarterly' })).toEqual([expect.stringContaining('every "quarterly" is no period')])
    expect(problemsWith({ manual: true })).toEqual([expect.stringContaining('does not say how often')])
    expect(problemsWith({ manual: true, every: '90d' })).toEqual([])
    // A pack names only the built-in sensors whose metrics it knows, by name alone.
    expect(problemsWith({ sensor: { name: 'test-results' as never, metrics: 'x >= 1' } })).toEqual([expect.stringContaining('measures with test-results: a pack names only the built-in sensors')])
    expect(problemsWith({ sensor: { name: 'github-actions', metrics: 'ci.pr.duration.p90 <= {{MINUTES}} min' } })).toEqual([])
    expect(problemsWith({ sensor: { name: 'github-actions', metrics: 'test(a.test.ts › b) passed' } })).toEqual([expect.stringContaining('names a test')])
    // One way of being checked, and only one.
    expect(problemsWith({ tested: undefined })).toEqual([expect.stringContaining('says no way it is checked')])
    expect(problemsWith({ tested: true, metrics: 'x.count == 0' })).toEqual([expect.stringContaining('says more than one way it is checked')])
    expect(problemsWith({ metrics: 'as few as we can' })).toEqual([expect.stringContaining('metrics line "as few as we can"')])
    // A person beside the number, for what it does not say.
    expect(problemsWith({ metrics: 'x.count >= 1', confirmed: '90d' })).toEqual([])
    expect(problemsWith({ metrics: 'x.count >= 1', confirmed: 'often' })).toEqual([expect.stringContaining('confirmed "often" is no period')])
    expect(problemsWith({ confirmed: '90d' })).toEqual([expect.stringContaining('counts nothing')])
  })

  it('every rule brings its condition, its review or says that a test checks it, and a metric means one thing in all packs (Pack rules carry conditions)', () => {
    const meaning = new Map<string, string>()
    for (const spec of specs) for (const r of spec.rules) {
      const at = `${spec.id} ${r.id}`
      const built = buildPackDoc(spec).nodes.filter((n) => n.type === 'fitness-fn' && n.label === r.label)
      expect(built.length, at).toBeGreaterThan(0)
      for (const n of built) {
        if (r.tested) expect(n.metrics, at).toBeUndefined()
        else if (r.manual) expect(n, at).toMatchObject({ metrics: `review(${r.label}) passed`, max_age: r.every })
        else if (r.confirmed) expect(n, at).toMatchObject({ metrics: `${conditionLines(r)}\nreview(${r.label}) passed`, max_age: r.confirmed })
        else expect(n.metrics, at).toBe(conditionLines(r))
        // Only a built-in sensor is named; the project's own is its own to name.
        if (!r.sensor) expect(n.measure, at).toBeUndefined()
      }
      for (const c of parseConditions(conditionLines(r).replace(/\{\{[A-Z0-9_]+\}\}/g, '1'))) {
        expect(c.kind, `${at}: ${c.raw}`).toBe('metric')
        if (c.kind !== 'metric') continue
        expect(meaning.get(c.metric) ?? at, c.metric).toBe(at)
        meaning.set(c.metric, at)
      }
    }
    expect(meaning.size).toBeGreaterThan(20)
  })

  it('a counted rule is judged by the number any sensor of the repository writes (Counted rule judged by any sensor)', () => {
    const { doc } = packs.find((p) => p.doc.hub.id === 'concern-module-boundaries')!
    const outcome = (today: string, cycles?: number) => {
      const data = shopModel()
      let id = 0
      const insert = buildConcernInsert(docToConcept(doc), {
        answers: { CYCLES: today }, elements: [data.nodes.find((n) => n.id === 'sys')!], metamodel: data.metamodel, today: '2026-12-22', newId: () => `n${++id}`, place: () => ({ x: 0, y: 0 }),
      })
      data.nodes.push(...Object.values(insert.nodes)); data.relations.push(...Object.values(insert.relations))
      const rule = Object.values(insert.nodes).find((n) => n.label === 'No new cycle') as unknown as Record<string, string>
      expect(rule.measure).toBeUndefined()
      const measured = (value: number, at: string): Measurement[] => [{ metric: 'modules.cycles', labels: {}, source: 'our-script', value, at }]
      const found = checkModel(data, {}, {
        measurements: cycles === undefined ? [] : measured(cycles, '2026-12-22T10:00:00Z'), now: Date.parse('2026-12-22T11:00:00Z'),
      }).findings.filter((f) => f.nodeId === rule.id && f.rule.startsWith('metric-')).map((f) => f.rule)
      return { condition: rule.metrics, found }
    }
    expect(outcome('0')).toEqual({ condition: 'modules.cycles <= 0', found: ['metric-not-measured'] })
    expect(outcome('0', 1).found).toEqual(['metric-failed'])
    expect(outcome('0', 0).found).toEqual([])
    // Old ones may stay: no more than there are today, and no earlier measurement is needed to say so.
    expect(outcome('3', 3)).toEqual({ condition: 'modules.cycles <= 3', found: [] })
    expect(outcome('3', 4).found).toEqual(['metric-failed'])
  })

  it('every fitness function states its characteristic, scope, cadence and invocation', () => {
    for (const { file, doc } of packs) for (const n of doc.nodes.filter((x) => x.type === 'fitness-fn')) {
      const at = `${file} ${String(n.id)}`
      for (const key of ['characteristic', 'scope', 'cadence', 'invocation']) expect(n[key], `${at} ${key}`).toBeTruthy()
      expect(n[n.cadence === 'temporal' ? 'every' : 'trigger'], at).toBeTruthy()
    }
  })

  /** What the pack `id` brings for `answers`: its decision and its rules' texts and conditions. */
  const brings = (id: string, answers: Record<string, string>): { decision: string; rules: Array<{ label: string; text: string; metrics?: string; measure?: string }> } => {
    const concept = docToConcept(packs.find(({ doc }) => doc.hub.id === id)!.doc)
    const values = { ...Object.fromEntries((concept.templateParams ?? []).map((p) => [p.key, p.defaultValue ?? ''])), ...answers }
    const nodes = pickVariant(concept, values).nodes as unknown as Array<Record<string, string>>
    const filled = (text: string | undefined): string | undefined => text?.replace(/\{\{(\w+)\}\}/g, (_, key: string) => answerTexts(concept.templateParams, values)[key])
    return {
      decision: filled(nodes.find((n) => n.type === 'adr')!.decision)!,
      rules: nodes.filter((n) => n.type === 'fitness-fn').map((n) => ({ label: n.label, text: filled(n.description)!, ...(n.metrics ? { metrics: filled(n.metrics) } : {}), ...(n.measure ? { measure: n.measure } : {}) })),
    }
  }

  it('CI/CD is measured by the github-actions sensor on GitHub and by the team elsewhere, and asks for an approval only where a second person can give one (CI/CD pack imported)', () => {
    const team = brings('concern-ci-cd', { APPROVE: 'person', HOST: 'github' })
    expect(team.decision).toContain('a second person has approved it')
    expect(team.rules.map((r) => [r.label, r.metrics])).toEqual([
      ['Merge only through the gate', 'ci.required-checks >= 1\nreview(Merge only through the gate) passed'],
      ['A second person approves', 'ci.required-reviews >= 1'],
      ['An answer in ten minutes', 'ci.pr.duration.p90 <= 10 min'],
    ])
    const alone = brings('concern-ci-cd', { APPROVE: 'gate', HOST: 'other' })
    expect(alone.rules.map((r) => [r.label, r.metrics])).toEqual([['Merge only through the gate', 'ci.required-checks >= 1\nreview(Merge only through the gate) passed'], ['An answer in ten minutes', 'ci.pr.duration.p90 <= 10 min']])
    // The same numbers, but only GitHub's come from a sensor Radical has.
    expect([team.rules, alone.rules].map((rules) => rules.map((r) => r.measure ?? 'own'))).toEqual([['github-actions', 'github-actions', 'github-actions'], ['own', 'own']])
  })

  it('CI/CD names the checks of every pull request, Performance holds the API and the Web Vitals to limits, Accessibility holds WCAG 2.2 AA, Usability holds one navigation and a trial with new people (Practices of delivery, speed and use)', () => {
    const gate = brings('concern-ci-cd', {})
    for (const check of ['build', 'tests', 'linter', 'static code analysis', 'dependency check', 'secret scan', 'radical check']) {
      expect(gate.decision).toContain(check)
      expect(gate.rules[0].text).toContain(check)
    }
    expect(gate.decision).toContain('Container images and infrastructure code are scanned too')
    const tests = brings('concern-tests', { COVERAGE: '70' })
    expect(tests.rules.map((r) => [r.label, r.metrics])).toEqual([['New code is tested', 'tests.changed-lines-covered >= 70 %'], ['Main journeys are tested', undefined], ['No test by chance', 'tests.flaky == 0']])
    const speed = brings('concern-performance', { API_MS: '250' })
    expect(speed.rules[0].text).toContain('95 of 100 requests are answered within 250 ms')
    expect(speed.rules[1].text).toMatch(/2\.5 s \(LCP\).*200 ms \(INP\).*0\.1 \(CLS\)/)
    expect(speed.rules[2].metrics).toContain('web.lab.lcp.max{device=mobile}')
    // An API nobody opens a page of has no Web Vitals.
    const api = brings('concern-performance', { PAGES: 'no' })
    expect(api.rules.map((r) => r.label)).toEqual(['The API answers in time'])
    expect(api.decision).toContain('a speed limit for the API alone')
    expect(api.decision).not.toContain('Web Vitals')
    expect(brings('concern-accessibility', {}).decision).toContain('WCAG 2.2 AA')
    const use = brings('concern-usability', {})
    expect(use.decision).toContain('people like our users, who have not seen it before')
    expect(use.rules.map((r) => r.label)).toEqual(['New people manage alone', 'One navigation, clear links', 'Errors help'])
  })

  it('old violations may stay up to the number there are today, and every number a pack asks for is checked by a rule (Practices of delivery, speed and use)', () => {
    for (const [id, key, metric] of [
      ['concern-code-quality', 'ERRORS', 'code.linter-errors'], ['concern-code-quality', 'COMPLEX', 'code.complex-functions'],
      ['concern-module-boundaries', 'CYCLES', 'modules.cycles'], ['concern-module-boundaries', 'IMPORTS', 'modules.internal-imports'], ['concern-accessibility', 'VIOLATIONS', 'a11y.violations'],
    ]) {
      expect(brings(id, {}).rules.map((r) => r.metrics), id).toContain(`${metric} <= 0`)
      const old = brings(id, { [key]: '12' })
      expect(old.rules.find((r) => r.metrics === `${metric} <= 12`)?.text, `${id} ${key}`).toContain('12')
      expect(old.decision, id).toContain('it only goes down')
    }
    // No limit waits for earlier measurements somebody has to keep.
    for (const spec of specs) for (const r of spec.rules) expect(conditionLines(r), `${spec.id} ${r.id}`).not.toContain('baseline')
    const { doc } = packs.find((p) => p.doc.hub.id === 'concern-personal-data')!
    const promised = { ...doc, nodes: doc.nodes.map((n) => (typeof n.description === 'string' ? { ...n, description: n.description.split('{{MONTHS}}').join('24') } : n)) }
    expect(concernPackProblems(promised)).toEqual(['question MONTHS asks for a number that no rule checks'])
  })

  it('Technology stack names no technology and settles nothing until the team has written its stack and the reason (Stack left open, then written)', () => {
    const { doc } = packs.find((p) => p.doc.hub.id === 'concern-technology-stack')!
    const pack = isConcernPack(doc.hub) ? doc.hub : undefined!
    const imported = (answers: Record<string, string>) => {
      const shop = shopModel()
      let id = 0
      const insert = buildConcernInsert(docToConcept(doc), {
        answers, elements: [shop.nodes.find((n) => n.id === 'sys')!], metamodel: shop.metamodel, today: '2026-12-22', newId: () => `n${++id}`, place: () => ({ x: 0, y: 0 }),
      })
      const nodes = { ...Object.fromEntries(shop.nodes.map((n) => [n.id, n])), ...insert.nodes }
      const relations = { ...Object.fromEntries(shop.relations.map((r) => [r.id, r])), ...insert.relations }
      const adr = Object.values(insert.nodes).find((n) => n.type === 'adr') as unknown as Record<string, string>
      return { adr, open: openConcerns([pack], nodes, relations, shop.metamodel), waiting: alreadyProposed(pack, nodes) }
    }
    const empty = imported({})
    expect(empty.adr).toMatchObject({ status: 'proposed', concern: 'technology-stack' })
    expect(empty.adr.decision).toMatch(/Frontend:\*\* not chosen yet\n.*Backend:\*\* not chosen yet\n.*Database:\*\* not chosen yet\n.*Communication:\*\* not chosen yet\n.*Infrastructure:\*\* not chosen yet\n.*Other:\*\* nothing else\n\nThe reason: not written down yet\./)
    expect(empty.open.map((s) => s.pending.map((n) => n.id))).toEqual([[empty.adr.id]])
    expect(empty.waiting).toContain('set its status to accepted, instead of importing the pack again')
    const all = { FRONTEND: 'none', BACKEND: 'our runtime 1.0', DATABASE: 'our database', COMMUNICATION: 'our API', INFRASTRUCTURE: 'our host', WHY: 'the team knows it' }
    // One part left out, or no reason, is half a decision; "none" is an answer.
    for (const key of Object.keys(all)) expect(imported({ ...all, [key]: '  ' }).adr.status, key).toBe('proposed')
    const written = imported(all)
    expect(written.adr.status).toBe('accepted')
    expect(written.adr.decision).toContain('- **Frontend:** none\n- **Backend:** our runtime 1.0\n- **Database:** our database\n- **Communication:** our API\n- **Infrastructure:** our host\n- **Other:** nothing else\n\nThe reason: the team knows it.')
    // Anything else may be written, and does not have to be.
    expect(imported({ ...all, OTHER: 'our monitoring' }).adr).toMatchObject({ status: 'accepted', decision: expect.stringContaining('**Other:** our monitoring') })
    expect(written.open).toEqual([])
    expect(written.waiting).toBeNull()
    // The place is empty: no technology by name, as a default or an example.
    expect(JSON.stringify(doc)).not.toMatch(/\b(Java|TypeScript|JavaScript|Python|React|Angular|Vue|Node|\.NET|C#|Go|Rust|PostgreSQL|MySQL|MongoDB|AWS|Azure|Kubernetes|Docker)\b/)
  })

  it('every pack imported and bound passes radical check', () => {
    for (const { file, doc } of packs) expect(boundImportProblems(doc), file).toEqual([])
  })

  it('every pack is what its spec builds', () => {
    expect(specs.map((s) => packFile(s)).sort()).toEqual(packs.map((p) => p.file).sort())
    for (const spec of specs) {
      expect(JSON.stringify(packs.find((p) => p.file === packFile(spec))?.doc), `${packFile(spec)}: run npm run build:packs -w @radical/hub-catalogue`)
        .toBe(JSON.stringify(JSON.parse(packFileText(spec))))
      expect(buildPackDoc(spec).hub.concern?.group, spec.id).toBe(spec.group)
    }
  })
})
