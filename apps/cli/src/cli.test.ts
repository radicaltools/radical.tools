import { afterEach, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import type { C4Node, DiagramData } from '@radical/common/c4'
import { serializeCheckConfig, strictCheckConfig } from '@radical/common/check'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { main } from './cli'

const exec = promisify(execFile)

const dirs: string[] = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })

const node = (id: string, type: string, label: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node

/** A working directory holding `model/`: one requirement no scenario verifies,
 *  satisfied by an outside system, which no concern pack asks about. */
async function workspace(data: Partial<DiagramData> = {}): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'radical-cli-'))
  dirs.push(cwd)
  const files = serializeToMdFolder({
    metamodel: builtInGovernanceMetamodel(),
    nodes: [
      node('sys', 'system', 'Shop', { external: true }),
      node('need', 'need', 'Brief', { description: 'Shoppers pay by card.' }),
      node('req', 'requirement', 'Pay', { action: 'take the payment' }),
    ],
    relations: [
      { id: 'r1', relationType: 'derives', sourceId: 'req', targetId: 'need', quote: 'pay by card' } as DiagramData['relations'][number],
      { id: 'r2', relationType: 'satisfies', sourceId: 'sys', targetId: 'req' },
    ],
    ...data,
  }, 'Test')
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, 'model', path)), { recursive: true })
    await writeFile(join(cwd, 'model', path), content)
  }
  return cwd
}

async function run(cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = ''
  let err = ''
  const code = await main(args, { cwd, out: (t) => { out += t + '\n' }, err: (t) => { err += t + '\n' } })
  return { code, out, err }
}

describe('radical check', () => {
  it('finds the values of a scenario its tests do not use (Scenario values found in its tests)', async () => {
    const cwd = await workspace({
      nodes: [
        node('need', 'need', 'Brief', { description: 'Shoppers pay by card.' }),
        node('req', 'requirement', 'Floor', { action: 'keep the price above its cost' }),
        node('sc', 'scenario', 'Sale stops at the floor', { given: 'a mug at 1230 cents, 23 % VAT, 3 lines, on 2026-03-14', when: 'a sale of 70 % runs', then: 'the mug pays 984' }),
      ],
      relations: [
        { id: 'r1', relationType: 'derives', sourceId: 'req', targetId: 'need' },
        { id: 'v1', relationType: 'verifies', sourceId: 'sc', targetId: 'req' },
      ],
    })
    await mkdir(join(cwd, '.radical'), { recursive: true })
    await mkdir(join(cwd, 'test'), { recursive: true })
    await writeFile(join(cwd, 'test', 'sale.test.ts'), "const MUG = { price: 1_230, vat: 23 }\nit('stops at the floor', () => { expect(pay(MUG, 70)).toBeGreaterThanOrEqual(800) })\n")
    await writeFile(join(cwd, '.radical', 'radical.json'), JSON.stringify({ verifies: [{ element: 'sc', tests: ['test/sale.test.ts › stops at the floor'] }] }))
    const { out } = await run(cwd, 'check', 'model', '--verbose')
    expect(out).toContain('Scenario "Sale stops at the floor" names "984", which the file of the test bound to it does not use')
    expect(out).not.toMatch(/names "984", "|"3"|2026-03-14/)
    // Without the file the rule says nothing.
    await rm(join(cwd, 'test'), { recursive: true })
    expect((await run(cwd, 'check', 'model', '--verbose')).out).not.toContain('scenario-value-untested')
  })

  it('exits 0 with warnings only, and says what it found', async () => {
    const cwd = await workspace()
    const { code, out } = await run(cwd, 'check', 'model')
    expect(code).toBe(0)
    expect(out).toContain('radical check: model (3 elements, 2 relations)')
    expect(out).toMatch(/⚠ requirement-without-scenario {2}1\n {4}warning {2}model\/nodes\/.*\.md {2}No scenario verifies requirement "Pay"\./)
    expect(out).toContain('✓ 0 errors, 1 warning')
  })

  it('exits 1 when the config makes a finding an error, read from the model\'s check.json', async () => {
    const cwd = await workspace()
    await writeFile(join(cwd, 'model/check.json'), JSON.stringify({ rules: { 'requirement-without-scenario': 'error' } }))
    const { code, out } = await run(cwd, 'check', 'model')
    expect(code).toBe(1)
    expect(out).toContain('✖ 1 error, 0 warnings')
  })

  it('prints the result as JSON', async () => {
    const cwd = await workspace()
    const { out } = await run(cwd, 'check', 'model', '--format', 'json')
    const result = JSON.parse(out)
    expect(result).toMatchObject({ ok: true, errors: 0, warnings: 1, nodeCount: 3 })
    expect(result.findings[0]).toMatchObject({ rule: 'requirement-without-scenario', nodeId: 'req' })
  })

  it('ratchets the baseline in the config file', async () => {
    const cwd = await workspace()
    await writeFile(join(cwd, 'gate.json'), JSON.stringify({ rules: { 'requirement-without-scenario': { severity: 'error', max: 4 } } }))
    const { code, err } = await run(cwd, 'check', 'model', '--config', 'gate.json', '--ratchet')
    expect(code).toBe(0)
    expect(err).toContain('requirement-without-scenario 4 → 1')
    expect(JSON.parse(await readFile(join(cwd, 'gate.json'), 'utf8'))).toEqual({ rules: { 'requirement-without-scenario': { severity: 'error', max: 1 } } })
  })

  it('leaves the model\'s baselines alone in a repository that judges its part of a model kept elsewhere', async () => {
    // Two requirements no scenario verifies; the repository builds what satisfies one.
    const cwd = await workspace({
      nodes: [
        node('sys', 'system', 'Shop'), node('web', 'container', 'Web', { parentId: 'sys' }), node('api', 'container', 'API', { parentId: 'sys' }),
        node('need', 'need', 'Brief', { description: 'Shoppers see a basket and pay by card.' }),
        node('basket', 'requirement', 'Basket', { action: 'show the basket' }), node('pay', 'requirement', 'Pay', { action: 'take the payment' }),
      ],
      relations: [
        { id: 'r1', relationType: 'derives', sourceId: 'basket', targetId: 'need' }, { id: 'r2', relationType: 'derives', sourceId: 'pay', targetId: 'need' },
        { id: 'r3', relationType: 'satisfies', sourceId: 'web', targetId: 'basket' }, { id: 'r4', relationType: 'satisfies', sourceId: 'api', targetId: 'pay' },
      ],
    })
    const config = JSON.stringify({ rules: { 'requirement-without-scenario': { severity: 'error', max: 2 }, 'concern-unaddressed': 'off' } })
    await writeFile(join(cwd, 'model', 'check.json'), config)
    await mkdir(join(cwd, '.radical'))
    await writeFile(join(cwd, '.radical', 'radical.json'), JSON.stringify({ model: { repo: '../central' }, implements: [{ element: 'web', paths: ['.'] }] }))
    const ratchet = await run(cwd, 'check', 'model', '--ratchet')
    expect(ratchet.code).toBe(2)
    expect(ratchet.err).toContain('baselines of the whole model of ../central')
    expect(await readFile(join(cwd, 'model', 'check.json'), 'utf8')).toBe(config)
    // A config of the repository's own may follow its part.
    await writeFile(join(cwd, 'web.json'), config)
    expect((await run(cwd, 'check', 'model', '--config', 'web.json', '--ratchet')).err).toContain('requirement-without-scenario 2 → 1')
  })

  it('lowers no baseline from a check that leaves part out, with --alone or --trigger (F-0145)', async () => {
    const cwd = await workspace()
    const config = JSON.stringify({ rules: { 'requirement-without-scenario': { severity: 'error', max: 4 } } })
    await writeFile(join(cwd, 'model', 'check.json'), config)
    for (const partial of [['--alone'], ['--trigger', 'pull-request']]) {
      const ratchet = await run(cwd, 'check', 'model', '--ratchet', ...partial)
      expect(ratchet.code, partial[0]).toBe(2)
      expect(ratchet.err, partial[0]).toContain(`radical check --ratchet: with ${partial[0]} the check leaves part of the model out`)
      expect(await readFile(join(cwd, 'model', 'check.json'), 'utf8'), partial[0]).toBe(config)
    }
  })

  it('exits 1 on a folder that is no model', async () => {
    const cwd = await workspace()
    await rm(join(cwd, 'model/radical.md'))
    const { code, out } = await run(cwd, 'check', 'model')
    expect(code).toBe(1)
    expect(out).toContain('folder-manifest')
  })

  it('reports an unaddressed concern from the bundled catalogue', async () => {
    const cwd = await workspace({
      nodes: [node('user', 'person', 'Customer'), node('sys', 'system', 'Shop'), node('web', 'webapp', 'Storefront', { parentId: 'sys' })],
      relations: [{ id: 'u', relationType: 'interacts', sourceId: 'user', targetId: 'web' }],
    })
    const { code, out } = await run(cwd, 'check', 'model', '--format', 'json')
    const found = (JSON.parse(out) as { findings: Array<{ rule: string; code?: string; nodeId?: string; details?: string[] }> }).findings
      .filter((f) => f.rule === 'concern-unaddressed')
    // Several packs apply to a web app people use; authentication is one.
    const auth = found.find((f) => f.code === 'concern-authentication')
    expect(auth).toMatchObject({ nodeId: 'web' })
    expect(auth?.details?.[0]).toMatch(/^How do people sign in\? \(provider: /)
    expect(found.length).toBeGreaterThan(1)
    // A warning by default: it does not fail the check.
    expect(code).toBe(0)
  })

  it('exits 2 when it cannot run', async () => {
    const cwd = await workspace()
    expect((await run(cwd, 'check', 'nowhere')).code).toBe(2)
    expect((await run(cwd, 'check', 'model', '--format', 'xml')).code).toBe(2)
    expect((await run(cwd, 'check', 'model', '--config', 'missing.json')).code).toBe(2)
    expect((await run(cwd, 'check', 'model', '--bogus')).code).toBe(2)
    await writeFile(join(cwd, 'model/check.json'), '{ nope')
    expect((await run(cwd, 'check', 'model')).err).toContain('Cannot read the config')
  })

  it('counts the cases of a suite spec\'s rule as verifying the scenario the rule names, and reports a rule naming no element', async () => {
    const cwd = await workspace({
      nodes: [
        node('need', 'need', 'Brief', { description: 'Undo gives back the model.' }),
        node('req', 'requirement', 'Undo restores', { action: 'give back the model' }),
        node('sc', 'scenario', 'Undo over random sequences', { given: 'g', when: 'w', then: 't' }),
      ],
      relations: [
        { id: 'r1', relationType: 'derives', sourceId: 'req', targetId: 'need', quote: 'Undo gives back the model' } as DiagramData['relations'][number],
        { id: 'v', relationType: 'verifies', sourceId: 'sc', targetId: 'req' },
      ],
    })
    await mkdir(join(cwd, '.radical/crucible/suites'), { recursive: true })
    await writeFile(join(cwd, '.radical', 'radical.json'), JSON.stringify({ verifies: [] }))
    await writeFile(join(cwd, '.radical/crucible/suites/store.json'), JSON.stringify({
      suite: 'store', implementation: 'tests/store.fuzz.test.ts', title: 'the store keeps its rules', worldTitle: 'on {world}',
      worlds: [{ name: 'small', seed: 1, runs: 5, length: 5 }, { name: 'large', seed: 2, runs: 5, length: 5 }],
      actions: [{ name: 'add', weight: 1 }],
      rules: [{ name: 'undoRestores', verifies: 'sc' }, { name: 'gone', verifies: 'no-such-element' }],
    }))
    const report = (large: string) => JSON.stringify({ testResults: [{ name: `${cwd}/tests/store.fuzz.test.ts`, assertionResults: [
      { ancestorTitles: ['the store keeps its rules'], title: 'on small: undoRestores holds', status: 'passed' },
      { ancestorTitles: ['the store keeps its rules'], title: 'on large: undoRestores holds', status: large },
    ] }] })
    await writeFile(join(cwd, 'green.json'), report('passed'))
    await writeFile(join(cwd, 'red.json'), report('failed'))

    const green = await run(cwd, 'check', 'model', '--report', 'green.json', '--evidence', 'evidence.json')
    expect(JSON.parse(await readFile(join(cwd, 'evidence.json'), 'utf8')).nodes.req).toMatchObject({ status: 'verified', by: ['sc'] })
    expect(green.out).toContain('.radical/crucible/suites/store.json (rule gone): tests bound to no-such-element, which is no element of the model.')
    const red = await run(cwd, 'check', 'model', '--report', 'red.json')
    expect(red.out).toContain('Scenario "Undo over random sequences": test tests/store.fuzz.test.ts › the store keeps its rules › on large: undoRestores holds failed.')

    // A spec that cannot be read is reported, and binds nothing.
    await writeFile(join(cwd, '.radical/crucible/suites/broken.json'), '{ "suite": "broken" }')
    expect((await run(cwd, 'check', 'model')).out).toContain('.radical/crucible/suites/broken.json: "implementation" names no file.')
  })

  it('reads test reports, fails on a failed test, and writes the evidence', async () => {
    const cwd = await workspace({
      nodes: [
        node('req', 'requirement', 'Pay', { action: 'take the payment' }),
        node('sc', 'scenario', 'Paying', { given: 'g', when: 'w', then: 't', metrics: 'test(src/pay.test.ts › pays) passed\ntest(src/pay.test.ts › refunds) passed' }),
      ],
      relations: [{ id: 'v', relationType: 'verifies', sourceId: 'sc', targetId: 'req' }],
    })
    const report = (refunds: string) => JSON.stringify({ testResults: [{ name: `${cwd}/src/pay.test.ts`, assertionResults: [
      { ancestorTitles: [], title: 'pays', status: 'passed' },
      { ancestorTitles: [], title: 'refunds', status: refunds },
    ] }] })
    await writeFile(join(cwd, 'red.json'), report('failed'))
    await writeFile(join(cwd, 'green.json'), report('passed'))

    const red = await run(cwd, 'check', 'model', '--report', 'red.json', '--evidence', 'evidence.json')
    expect(red.code).toBe(1)
    expect(red.out).toContain('Scenario "Paying": test src/pay.test.ts › refunds failed. Not verified now: requirement "Pay".')
    expect(red.out).toContain('  Requirements: 1 broken')
    const evidence = JSON.parse(await readFile(join(cwd, 'evidence.json'), 'utf8'))
    expect(evidence.nodes.req).toMatchObject({ status: 'broken', by: ['sc'] })

    // The test cases are kept beside the model for Studio.
    const results = JSON.parse(await readFile(join(cwd, 'model/.state/test-results.json'), 'utf8'))
    expect(results).toMatchObject({ version: 1, reports: ['red.json'] })
    expect(results.cases).toHaveLength(2)
    expect(await readFile(join(cwd, 'model/.state/.gitignore'), 'utf8')).toBe('*\n')
    // Into the model folder's .radical directory, made with its .gitignore.
    await run(cwd, 'check', 'model', '--report', 'red.json', '--evidence', 'model/.state/evidence.json')
    expect(JSON.parse(await readFile(join(cwd, 'model/.state/evidence.json'), 'utf8')).nodes.req.status).toBe('broken')
    expect(await readFile(join(cwd, 'model/.state/.gitignore'), 'utf8')).toBe('*\n')

    const green = await run(cwd, 'check', 'model', '--report', 'red.json', '--report', 'green.json')
    // Either report failing the test fails it.
    expect(green.code).toBe(1)
    expect((await run(cwd, 'check', 'model', '--report', 'green.json')).code).toBe(0)
    // A directory: every report in it.
    await mkdir(join(cwd, 'reports'))
    await writeFile(join(cwd, 'reports/green.json'), report('passed'))
    await writeFile(join(cwd, 'reports/notes.txt'), 'not a report')
    const dir = await run(cwd, 'check', 'model', '--report', 'reports')
    expect(dir.code).toBe(0)
    expect(dir.out).toContain('Test reports: 2 test cases')
  })

  it('reads the JUnit report of go test, which names packages and no files', async () => {
    const cwd = await workspace({
      nodes: [
        node('req', 'requirement', 'Private memo', { action: 'show it to its author only' }),
        node('sc', 'scenario', 'Author reads', { given: 'g', when: 'w', then: 't', metrics: 'test(core/access/memo_test.go › TestRead) passed' }),
      ],
      relations: [{ id: 'v', relationType: 'verifies', sourceId: 'sc', targetId: 'req' }],
    })
    const report = (failure = '') => `<testsuites><testsuite name="github.com/acme/notes/core/access"><testcase classname="github.com/acme/notes/core/access" name="TestRead" time="0.01">${failure}</testcase></testsuite>
      <testsuite name="github.com/acme/notes/store"><testcase classname="github.com/acme/notes/store" name="TestWrite" time="0.01"></testcase></testsuite></testsuites>`
    await writeFile(join(cwd, 'green.xml'), report())
    await writeFile(join(cwd, 'red.xml'), report('<failure message="Failed" type="">got 1</failure>'))
    const green = await run(cwd, 'check', 'model', '--report', 'green.xml')
    expect(green.out).toContain('  Requirements: 1 verified')
    const red = await run(cwd, 'check', 'model', '--report', 'red.xml')
    expect(red.code).toBe(1)
    expect(red.out).toContain('test core/access/memo_test.go › TestRead failed. Not verified now: requirement "Private memo".')
  })

  it('keeps what the results beside the model say of the test files a run does not have', async () => {
    const cwd = await workspace({
      nodes: [
        node('pay', 'requirement', 'Pay', { action: 'take the payment' }),
        node('ship', 'requirement', 'Ship', { action: 'ship the order' }),
        node('s-pay', 'scenario', 'Paying', { given: 'g', when: 'w', then: 't', metrics: 'test(src/pay.test.ts › pays) passed' }),
        node('s-ship', 'scenario', 'Shipping', { given: 'g', when: 'w', then: 't', metrics: 'test(src/ship.test.ts › ships) passed' }),
      ],
      relations: [{ id: 'v1', relationType: 'verifies', sourceId: 's-pay', targetId: 'pay' }, { id: 'v2', relationType: 'verifies', sourceId: 's-ship', targetId: 'ship' }],
    })
    const file = (name: string, title: string, status: string) => ({ name: `${cwd}/src/${name}`, assertionResults: [{ ancestorTitles: [], title, status }] })
    await writeFile(join(cwd, 'all.json'), JSON.stringify({ testResults: [file('pay.test.ts', 'pays', 'passed'), file('ship.test.ts', 'ships', 'passed')] }))
    await writeFile(join(cwd, 'pay.json'), JSON.stringify({ testResults: [file('pay.test.ts', 'pays', 'failed')] }))
    const kept = async () => JSON.parse(await readFile(join(cwd, 'model/.state/test-results.json'), 'utf8'))

    // The whole run: both files, nothing kept from before.
    const whole = await run(cwd, 'check', 'model', '--report', 'all.json')
    expect(whole.code).toBe(0)
    expect(whole.err).not.toContain('Kept the results')
    expect((await kept()).kept).toBeUndefined()
    const since = (await kept()).readAt as string

    // A run of one file: its test failed, and the other file's test keeps
    // the outcome it had, so it is no test that did not run.
    const one = await run(cwd, 'check', 'model', '--report', 'pay.json')
    expect(one.code).toBe(1)
    expect(one.out).toContain('Scenario "Paying": test src/pay.test.ts › pays failed.')
    expect(one.out).not.toContain('did not run')
    expect(one.out).toContain('  Requirements: 1 verified, 1 broken')
    expect(one.err).toContain(`Kept the results of 1 test in 1 file the reports here do not have, read since ${since.slice(0, 10)}.`)
    const merged = await kept()
    expect(merged.reports).toEqual(['pay.json'])
    expect(merged.cases.map((c: { file: string; status: string }) => [c.file.replace(`${cwd}/`, ''), c.status])).toEqual([['src/pay.test.ts', 'failed'], ['src/ship.test.ts', 'passed']])
    expect(merged.kept).toEqual({ since, cases: 1, files: 1 })
    // Written whole: no part of a file is left beside it.
    expect((await readdir(join(cwd, 'model/.state'))).filter((name) => name.endsWith('.tmp'))).toEqual([])

    // Once more: what was kept is as old as it was.
    await run(cwd, 'check', 'model', '--report', 'pay.json')
    expect((await kept()).kept).toEqual({ since, cases: 1, files: 1 })
    // --quiet says nothing of it.
    expect((await run(cwd, 'check', 'model', '--report', 'pay.json', '--quiet')).err).toBe('')
    // The whole run again replaces every file: nothing is kept.
    expect((await run(cwd, 'check', 'model', '--report', 'all.json')).code).toBe(0)
    expect((await kept()).kept).toBeUndefined()
    expect((await kept()).cases).toHaveLength(2)
  })

  it('compares a condition against a baseline with the median of the --baseline files, keeping none of them beside the model', async () => {
    const cwd = await workspace({
      nodes: [
        node('adr', 'adr', 'Fast open', { status: 'accepted', date: '2026-10-30', context: 'c', decision: 'd', consequences: 'q' }),
        node('ff', 'fitness-fn', 'Open time', { metrics: 'studio.open_ms{model=x14} <= baseline + 20%', max_age: '3d' }),
      ],
      relations: [{ id: 'i', relationType: 'implements', sourceId: 'ff', targetId: 'adr' }],
    })
    const file = (value: number, daysAgo: number) => JSON.stringify({
      format: 'radical-metrics', version: 1, source: 'json', at: new Date(Date.now() - daysAgo * 86400e3).toISOString(),
      measurements: [{ metric: 'studio.open_ms', value, unit: 'ms', labels: { model: 'x14' } }],
    })
    await mkdir(join(cwd, 'history'))
    for (const [i, v] of [5000, 5200, 4800].entries()) await writeFile(join(cwd, `history/night-${i}.json`), file(v, i + 1))
    await writeFile(join(cwd, 'tonight.json'), file(6500, 0))
    // Without a baseline it is not evaluated: a warning, no error.
    const none = await run(cwd, 'check', 'model', '--metrics', 'tonight.json')
    expect(none.code).toBe(0)
    expect(none.out).toContain('studio.open_ms{model=x14} <= baseline + 20% was not evaluated: no baseline to compare with')
    // Against the median of the history (5000 ms): 6500 is beyond 6000.
    const slow = await run(cwd, 'check', 'model', '--metrics', 'tonight.json', '--baseline', 'history')
    expect(slow.code).toBe(1)
    expect(slow.out).toContain('baseline 5000 ms, the median of 3; limit 6000 ms')
    // The baseline is read, never kept: only tonight's measurement is beside the model.
    const store = JSON.parse(await readFile(join(cwd, 'model/.state/measurements.json'), 'utf8'))
    expect(store.measurements.map((m: { value: number }) => m.value)).toEqual([6500])
  })

  it('reads measurements given with --metrics, keeps them beside the model, and judges the conditions by them', async () => {
    const cwd = await workspace({
      nodes: [
        node('adr', 'adr', 'Fast pay', { status: 'accepted', date: '2026-10-29', context: 'c', decision: 'd', consequences: 'q' }),
        node('ff', 'fitness-fn', 'Pay latency', { metrics: 'pay.latency.p95{env=staging} <= 300 ms', max_age: '7d' }),
      ],
      relations: [{ id: 'i', relationType: 'implements', sourceId: 'ff', targetId: 'adr' }],
    })
    const file = (value: number, unit: string) => JSON.stringify({
      format: 'radical-metrics', version: 1, source: 'json', at: new Date().toISOString(), measurements: [{ metric: 'pay.latency.p95', value, unit, labels: { env: 'staging' } }],
    })
    await mkdir(join(cwd, 'metrics'))
    await writeFile(join(cwd, 'metrics/slow.json'), file(0.42, 's'))
    const red = await run(cwd, 'check', 'model', '--metrics', 'metrics', '--evidence', 'evidence.json')
    expect(red.code).toBe(1)
    expect(red.out).toMatch(/Fitness function "Pay latency": pay\.latency\.p95\{env=staging\} <= 300 ms does not hold \(0\.42 s from json, 0 min ago\)\./)
    expect(red.out).toContain('measurements: 1')
    expect(JSON.parse(await readFile(join(cwd, 'evidence.json'), 'utf8')).nodes.adr.status).toBe('broken')
    // Kept beside the model: radical check reads it without --metrics too.
    const store = JSON.parse(await readFile(join(cwd, 'model/.state/measurements.json'), 'utf8'))
    expect(store.measurements).toHaveLength(1)
    expect((await run(cwd, 'check', 'model')).code).toBe(1)
    // A later measurement replaces it.
    await writeFile(join(cwd, 'fast.json'), file(120, 'ms'))
    expect((await run(cwd, 'check', 'model', '--metrics', 'fast.json')).code).toBe(0)
    // An old one is stale, which warns and does not pass.
    await writeFile(join(cwd, 'model/.state/measurements.json'), JSON.stringify({ version: 1, measurements: [{ ...store.measurements[0], value: 100, unit: 'ms', at: new Date(Date.now() - 9 * 86400e3).toISOString() }] }))
    const stale = await run(cwd, 'check', 'model', '--format', 'json')
    expect(JSON.parse(stale.out).findings.map((f: { rule: string }) => f.rule)).toContain('metric-stale')
    // A file that is no radical-metrics/1 stops the check.
    await writeFile(join(cwd, 'bad.json'), '{"format":"other"}')
    const bad = await run(cwd, 'check', 'model', '--metrics', 'bad.json')
    expect(bad.code).toBe(2)
    expect(bad.err).toContain('bad.json is no radical-metrics/1 file')
  })

  it('prints the verification path of an element with --trace, from the reports or the results kept', async () => {
    const cwd = await workspace({
      nodes: [
        node('need', 'need', 'Brief'),
        node('req', 'requirement', 'Pay', { action: 'take the payment' }),
        node('red', 'scenario', 'Refunding', { given: 'g', when: 'w', then: 't', metrics: 'test(src/pay.test.ts › refunds) passed' }),
        node('green', 'scenario', 'Paying', { given: 'g', when: 'w', then: 't', metrics: 'test(src/pay.test.ts › pays) passed' }),
      ],
      relations: [
        { id: 'd', relationType: 'derives', sourceId: 'req', targetId: 'need' },
        { id: 'v1', relationType: 'verifies', sourceId: 'red', targetId: 'req' },
        { id: 'v2', relationType: 'verifies', sourceId: 'green', targetId: 'req' },
      ],
    })
    await writeFile(join(cwd, 'r.json'), JSON.stringify({ testResults: [{ name: `${cwd}/src/pay.test.ts`, assertionResults: [
      { ancestorTitles: [], title: 'pays', status: 'passed', duration: 2 },
      { ancestorTitles: [], title: 'refunds', status: 'failed', duration: 5, failureMessages: ['AssertionError: expected 0 to be 10'] },
    ] }] }))
    const expected = [
      'Verification path of Pay [req]',
      '- Need: Brief [need] — broken',
      '  ▶ Requirement: Pay [req] — broken',
      '    - Scenario: Refunding [red] — failed',
      '        · src/pay.test.ts › refunds — failed',
      '            AssertionError: expected 0 to be 10',
      '    - Scenario: Paying [green] — passed',
      '        · src/pay.test.ts › pays — passed',
    ].join('\n')
    const withReport = await run(cwd, 'check', 'model', '--report', 'r.json', '--trace', 'req')
    expect(withReport).toMatchObject({ code: 0, err: '' })
    expect(withReport.out.trim()).toBe(expected)
    // Without --report: the results the check above kept beside the model.
    expect((await run(cwd, 'check', 'model', '--trace', 'req')).out.trim()).toBe(expected)
    const json = JSON.parse((await run(cwd, 'check', 'model', '--trace', 'red', '--format', 'json')).out)
    expect(json.roots[0]).toMatchObject({ id: 'need', children: [{ id: 'req', children: [{ id: 'red', target: true, results: [{ outcome: 'failed', cases: [{ message: 'AssertionError: expected 0 to be 10' }] }] }] }] })
    const unknown = await run(cwd, 'check', 'model', '--trace', 'nope')
    expect(unknown.code).toBe(2)
    expect(unknown.err).toContain('radical check --trace: no element nope in model.')
  })

  it('exits 2 on a report it cannot read, or evidence without a report', async () => {
    const cwd = await workspace()
    await writeFile(join(cwd, 'bad.json'), '{"stats":{}}')
    const bad = await run(cwd, 'check', 'model', '--report', 'bad.json')
    expect(bad.code).toBe(2)
    expect(bad.err).toContain('Cannot read the test report bad.json')
    expect((await run(cwd, 'check', 'model', '--report', 'missing.json')).code).toBe(2)
    expect((await run(cwd, 'check', 'model', '--evidence', 'e.json')).code).toBe(2)
  })

  it('reads a check.json saved with a byte-order mark', async () => {
    const cwd = await workspace()
    await writeFile(join(cwd, 'model/check.json'), '\ufeff' + JSON.stringify({ rules: { 'requirement-without-scenario': 'error' } }))
    const { code, out, err } = await run(cwd, 'check', 'model')
    expect(err).toBe('')
    expect(code).toBe(1)
    expect(out).toContain('✖ 1 error, 0 warnings')
  })

  it('exits 2 on a report with no test case, naming it, and keeps the test results it had', async () => {
    const cwd = await workspace()
    await writeFile(join(cwd, 'green.json'), JSON.stringify({ testResults: [{ name: `${cwd}/src/pay.test.ts`, assertionResults: [{ ancestorTitles: [], title: 'pays', status: 'passed' }] }] }))
    expect((await run(cwd, 'check', 'model', '--report', 'green.json')).code).toBe(0)
    const kept = await readFile(join(cwd, 'model/.state/test-results.json'), 'utf8')

    await writeFile(join(cwd, 'notes.xml'), '<?xml version="1.0"?><notes><note>not a report</note></notes>')
    const xml = await run(cwd, 'check', 'model', '--report', 'notes.xml')
    expect(xml.code).toBe(2)
    expect(xml.err).toContain('notes.xml')
    expect(xml.err).toContain('no test case')
    await mkdir(join(cwd, 'empty'))
    const dir = await run(cwd, 'check', 'model', '--report', 'empty')
    expect(dir.code).toBe(2)
    expect(dir.err).toContain('empty')
    // With a good report beside it, too: the check does not run on part of the input.
    expect((await run(cwd, 'check', 'model', '--report', 'green.json', '--report', 'notes.xml')).code).toBe(2)
    expect(await readFile(join(cwd, 'model/.state/test-results.json'), 'utf8')).toBe(kept)
  })

  it('says that a goal on what the tests verify did not run without a report', async () => {
    const cwd = await workspace()
    await writeFile(join(cwd, 'model/check.json'), JSON.stringify({ goals: { 'requirements-verified': { min: 80 }, 'requirements-satisfied': { min: 50 } } }))
    const { code, out } = await run(cwd, 'check', 'model')
    // The model names no check at all, so nothing could ever meet the goal.
    expect(code).toBe(1)
    expect(out).toContain('Nothing in the model names a check, so a goal of check.json cannot be met: requirements-verified.')
    expect(out).toContain('Goals:\n  ✓ requirements-satisfied  100% (1 of 1, min 50%)\n  – requirements-verified  not run: no test report (min 80%)')
  })

  /** A strict model in order, its scenario bound to a test. */
  async function strict(): Promise<string> {
    const cwd = await workspace({
      nodes: [
        node('sys', 'system', 'Shop', { external: true }),
        node('need', 'need', 'Brief', { description: 'Shoppers pay by card.' }),
        node('req', 'requirement', 'Pay', { action: 'take the payment' }),
        node('sc', 'scenario', 'Paying', { given: 'a cart', when: 'paying', then: 'paid' }),
      ],
      relations: [
        { id: 'r1', relationType: 'derives', sourceId: 'req', targetId: 'need', quote: 'pay by card' } as DiagramData['relations'][number],
        { id: 'r2', relationType: 'satisfies', sourceId: 'sys', targetId: 'req' },
        { id: 'r3', relationType: 'verifies', sourceId: 'sc', targetId: 'req' },
      ],
    })
    await mkdir(join(cwd, '.radical'), { recursive: true })
    await mkdir(join(cwd, 'src'), { recursive: true })
    await writeFile(join(cwd, 'src/pay.test.ts'), "it('pays', () => {})\n")
    await bind(cwd, 'src/pay.test.ts › pays')
    await writeFile(join(cwd, 'model/check.json'), serializeCheckConfig(strictCheckConfig()))
    await writeFile(join(cwd, 'green.json'), JSON.stringify({ testResults: [{ name: `${cwd}/src/pay.test.ts`, assertionResults: [{ ancestorTitles: [], title: 'pays', status: 'passed' }] }] }))
    return cwd
  }
  const bind = (cwd: string, ...tests: string[]) => writeFile(join(cwd, '.radical', 'radical.json'), JSON.stringify({ verifies: [{ element: 'sc', tests }] }))

  it('fails a strict model no test results were read for, and passes it with --model-only, saying so', async () => {
    const cwd = await strict()
    const bare = await run(cwd, 'check', 'model')
    expect(bare.code).toBe(1)
    expect(bare.out).toContain('Not checked: 1 scenario names tests, and no test results were read')
    expect(bare.out.trim().split('\n').at(-1)).toBe('✖ 1 error, 0 warnings; not checked: 1 of the scenarios and fitness functions')

    const alone = await run(cwd, 'check', 'model', '--model-only')
    expect(alone.code).toBe(0)
    expect(alone.out.trim().split('\n').at(-1)).toBe('✓ 0 errors, 0 warnings; only the model was checked')
    const both = await run(cwd, 'check', 'model', '--model-only', '--report', 'green.json')
    expect(both.code).toBe(2)
    expect(both.err).toContain('--model-only')
  })

  it('checks with the test results kept beside the model when no report is given', async () => {
    const cwd = await strict()
    expect((await run(cwd, 'check', 'model', '--report', 'green.json')).code).toBe(0)
    const later = await run(cwd, 'check', 'model')
    expect(later.code).toBe(0)
    expect(later.err).toMatch(/Checked with the test results kept beside the model, read \d{4}-\d{2}-\d{2}/)
    expect(later.out.trim().split('\n').at(-1)).toBe('✓ 0 errors, 0 warnings')
    // The model alone stays the model alone, whatever is kept.
    expect((await run(cwd, 'check', 'model', '--model-only')).err).toBe('')
  })

  it('reports a bound test whose file the repository does not have, before any test runs', async () => {
    const cwd = await strict()
    await writeFile(join(cwd, 'model/check.json'), '{}')
    await exec('git', ['init', '-q'], { cwd })
    await mkdir(join(cwd, 'apps/shop/src'), { recursive: true })
    await writeFile(join(cwd, 'apps/shop/src/cart.test.ts'), '')
    // One that is there, one by the end of its path, a JUnit class, and one that is gone.
    await bind(cwd, 'src/pay.test.ts › pays', 'src/cart.test.ts › adds', 'shop.PayTest › pays', 'src/gone.test.ts › pays')
    const { code, out } = await run(cwd, 'check', 'model', '--format', 'json')
    expect(code).toBe(1)
    const found = JSON.parse(out).findings.filter((f: { rule: string }) => f.rule === 'test-file-missing')
    expect(found).toEqual([expect.objectContaining({ severity: 'error', nodeId: 'sc', test: 'src/gone.test.ts › pays' })])
  })

  it('reports a bound test as soon as its file is deleted, and finds the others in a folder without git', async () => {
    const cwd = await strict()
    await writeFile(join(cwd, 'model/check.json'), '{}')
    await mkdir(join(cwd, 'apps/shop/src'), { recursive: true })
    await writeFile(join(cwd, 'apps/shop/src/cart.test.ts'), '')
    await bind(cwd, 'src/pay.test.ts › pays', 'src/cart.test.ts › adds')
    const missing = async () => (JSON.parse((await run(cwd, 'check', 'model', '--format', 'json')).out).findings as Array<{ rule: string; test?: string }>)
      .filter((f) => f.rule === 'test-file-missing').map((f) => f.test)
    expect(await missing()).toEqual([])
    // git still lists a tracked file whose removal nobody staged.
    await exec('git', ['init', '-q'], { cwd })
    await exec('git', ['add', '-A'], { cwd })
    expect(await missing()).toEqual([])
    await rm(join(cwd, 'apps/shop/src/cart.test.ts'))
    expect(await missing()).toEqual(['src/cart.test.ts › adds'])
  })

  it('lists the rules', async () => {
    const { code, out } = await run(await workspace(), 'check', '--list-rules')
    expect(code).toBe(0)
    expect(out).toMatch(/^requirement-without-scenario +warning +Every requirement is verified by at least one scenario\.$/m)
    // What a rule asks is in bold where it is drawn; a terminal gets no marks.
    expect(out).not.toContain('**')
  })
})

describe('radical', () => {
  it('prints the product version with --version', async () => {
    const cwd = await workspace()
    const { version } = JSON.parse(await readFile(join(import.meta.dirname, '../package.json'), 'utf8')) as { version: string }
    for (const flag of ['--version', '-v']) {
      const { code, out } = await run(cwd, flag)
      expect(code).toBe(0)
      // The bare version on the commit tagged v<version>, with the commit otherwise.
      expect(out.trim()).toMatch(new RegExp(`^${version.replace(/\./g, '\\.')}(\\+[0-9a-f]{7,})?$`))
    }
  })

  it('stops quietly when the reader of its output goes away (radical … | head)', async () => {
    // Node threw on the unhandled EPIPE: a stack trace and exit 1.
    const many = Array.from({ length: 2000 }, (_, i) => node(`r${i}`, 'requirement', `Requirement number ${i} of many`, { action: 'act' }))
    const cwd = await workspace({ nodes: many, relations: [] })
    const child = spawn(process.execPath, ['--import', createRequire(import.meta.url).resolve('tsx'), join(import.meta.dirname, 'index.ts'), 'check', 'model', '--verbose'],
      { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    let err = ''
    child.stderr.on('data', (chunk: Buffer) => { err += chunk.toString() })
    // As head does: read the first lines, then close the pipe.
    child.stdout.once('data', () => child.stdout.destroy())
    const code = await new Promise<number | null>((done) => child.on('close', done))
    expect(err).toBe('')
    expect(code).toBe(0)
  }, 30_000)

  it('prints usage, and refuses an unknown command', async () => {
    const cwd = await workspace()
    expect((await run(cwd)).out).toContain('Usage: radical <command>')
    const unknown = await run(cwd, 'lint')
    expect(unknown.code).toBe(2)
    expect(unknown.err).toContain('Unknown command: lint')
  })

  it('answers --help for every command and subcommand its usage lists', async () => {
    const cwd = await workspace()
    const usage = (await run(cwd, '--help')).out
    // "  explore prepare|verify|record" and "  federation fetch [folder]":
    // the words up to the first argument, each choice of a|b|c on its own.
    const commands = usage.split('\n').filter((line) => /^ {2}[a-z]/.test(line)).flatMap((line) => {
      let lists: string[][] = [[]]
      for (const word of line.trim().split(/\s{2,}/)[0].split(' ')) {
        if (/^[[<"-]/.test(word) && !/^<[\w-]+(\|[\w-]+)+>$/.test(word)) break
        lists = lists.flatMap((list) => word.replace(/^<|>$/g, '').split('|').map((choice) => [...list, choice]))
      }
      return lists
    })
    for (const command of commands) {
      const help = await run(cwd, ...command, '--help')
      expect({ command, code: help.code, err: help.err }).toEqual({ command, code: 0, err: '' })
      // Its usage, the lines before the first blank one, has that command.
      const forms = help.out.split('\n\n')[0].split('\n').map((line) => line.replace(/^(Usage:)?\s*radical\s+/, '').split(' '))
      const named = forms.some((form) => command.every((word, i) => form[i]?.split('|').includes(word)))
      expect({ command, named }).toEqual({ command, named: true })
    }
    expect(commands.map((c) => c.join(' '))).toEqual(expect.arrayContaining(['check', 'federation fetch', 'explore verify']))
    // radical sense --help names the file a review is written to.
    expect((await run(cwd, 'sense', '--help')).out).toContain('.radical/reviews.json')
  })
})
