import { describe, expect, it } from 'vitest'
import { NOT_RUN_RULE, ADOPT_RULE, CHECK_RULES, FOLDER_RULES, GOAL_RULE, messageParts, plainRuleText, canonicalTestId, checkModel, formatCheckGithub, formatCheckText, parseCheckConfig, parseTestIds, parseTestReport, parseTestResults, ratchetConfig, runCheck, serializeTestResults, withEarlierResults, type TestCase, type TestResults } from '../src/check'
import { findTests, globMatch, rebindTests } from '../src/check/reports'
import { serializeToMdFolderWithPaths } from '../src/formats/mdFolder'
import { builtInGovernanceMetamodel } from '../src/metamodel'
import type { C4Node, C4Relation, DiagramData } from '../src/c4'

const VITEST_JSON = JSON.stringify({
  numTotalTests: 3,
  testResults: [{
    name: '/repo/apps/cli/src/cli.test.ts',
    status: 'failed',
    assertionResults: [
      { ancestorTitles: ['radical check'], title: 'exits 0 with warnings only', status: 'passed' },
      { ancestorTitles: ['radical check', 'config'], title: 'ratchets', status: 'failed' },
      { ancestorTitles: [], title: 'later', status: 'todo' },
    ],
  }],
})

const PLAYWRIGHT_JSON = JSON.stringify({
  config: { rootDir: '/repo/apps/e2e/tests' },
  suites: [{
    title: 'studio/boot.spec.ts',
    file: 'studio/boot.spec.ts',
    specs: [{ title: 'boots', file: 'studio/boot.spec.ts', tests: [{ projectName: 'studio', status: 'expected' }] }],
    suites: [{
      title: 'Forge',
      file: 'studio/boot.spec.ts',
      specs: [
        { title: 'files stages', file: 'studio/boot.spec.ts', tests: [{ status: 'expected' }, { status: 'unexpected' }] },
        { title: 'is skipped', file: 'studio/boot.spec.ts', tests: [{ status: 'skipped' }] },
        { title: 'is flaky', file: 'studio/boot.spec.ts', tests: [{ status: 'flaky' }] },
      ],
    }],
  }],
})

const JUNIT_XML = `<?xml version="1.0" encoding="UTF-8" ?>
<testsuites name="vitest tests" tests="3">
  <testsuite name="src/cli.test.ts" tests="3">
    <testcase classname="src/cli.test.ts" name="radical check &gt; exits 0 &amp; more" time="0.01">
    </testcase>
    <testcase classname="src/cli.test.ts" name="radical check &gt; fails" time="0.01">
      <failure message="expected 1 to be 0">AssertionError</failure>
    </testcase>
    <testcase classname="src/cli.test.ts" name="skipped one" time="0"><skipped/></testcase>
    <testcase classname="Other" file="tests/x.test.ts" name="self closing"/>
  </testsuite>
</testsuites>`

describe('test reports', () => {
  it('reads a Vitest or Jest JSON report', () => {
    expect(parseTestReport(VITEST_JSON, 'v.json')).toEqual([
      { file: '/repo/apps/cli/src/cli.test.ts', title: ['radical check', 'exits 0 with warnings only'], status: 'passed' },
      { file: '/repo/apps/cli/src/cli.test.ts', title: ['radical check', 'config', 'ratchets'], status: 'failed' },
      { file: '/repo/apps/cli/src/cli.test.ts', title: ['later'], status: 'skipped' },
    ])
  })

  it('reads a Playwright JSON report: a spec fails when one of its projects did', () => {
    expect(parseTestReport(PLAYWRIGHT_JSON, 'pw.json')).toEqual([
      { file: '/repo/apps/e2e/tests/studio/boot.spec.ts', title: ['boots'], status: 'passed' },
      { file: '/repo/apps/e2e/tests/studio/boot.spec.ts', title: ['Forge', 'files stages'], status: 'failed' },
      { file: '/repo/apps/e2e/tests/studio/boot.spec.ts', title: ['Forge', 'is skipped'], status: 'skipped' },
      { file: '/repo/apps/e2e/tests/studio/boot.spec.ts', title: ['Forge', 'is flaky'], status: 'passed' },
    ])
  })

  it('reads a JUnit XML report', () => {
    expect(parseTestReport(JUNIT_XML, 'j.xml')).toEqual([
      { file: 'src/cli.test.ts', title: ['radical check', 'exits 0 & more'], status: 'passed', durationMs: 10 },
      { file: 'src/cli.test.ts', title: ['radical check', 'fails'], status: 'failed', message: 'AssertionError', durationMs: 10 },
      { file: 'src/cli.test.ts', title: ['skipped one'], status: 'skipped', durationMs: 0 },
      { file: 'tests/x.test.ts', title: ['self closing'], status: 'passed' },
    ])
  })

  it('keeps why a test failed, how long it ran and its line, from each report', () => {
    const red = '\u001b[31m'
    const off = '\u001b[39m'
    const vitest = parseTestReport(JSON.stringify({
      testResults: [{ name: '/repo/a.test.ts', assertionResults: [
        { ancestorTitles: ['sum'], title: 'adds', status: 'failed', duration: 3.6, location: { line: 12, column: 3 },
          failureMessages: [`${red}AssertionError: expected 3 to be 4${off}\n    at a.test.ts:13:5`] },
        { ancestorTitles: ['sum'], title: 'zero', status: 'passed', duration: 1.2, location: { line: 20, column: 3 }, failureMessages: [] },
      ] }],
    }), 'v.json')
    expect(vitest).toEqual([
      { file: '/repo/a.test.ts', title: ['sum', 'adds'], status: 'failed', message: 'AssertionError: expected 3 to be 4\n    at a.test.ts:13:5', durationMs: 4, line: 12 },
      { file: '/repo/a.test.ts', title: ['sum', 'zero'], status: 'passed', durationMs: 1, line: 20 },
    ])
    const playwright = parseTestReport(JSON.stringify({
      config: { rootDir: '/repo/e2e' },
      suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [
        { title: 'opens', file: 'a.spec.ts', line: 7, tests: [{ status: 'unexpected', results: [
          { duration: 900, error: { message: 'first try' } },
          { duration: 1200, error: { message: `${red}Error: expect(locator).toBeVisible()${off}\n\nLocator: getByText('Path')` } },
        ] }] },
        { title: 'closes', file: 'a.spec.ts', line: 30, tests: [{ status: 'expected', results: [{ duration: 450, errors: [] }] }] },
      ] }],
    }), 'pw.json')
    expect(playwright).toEqual([
      { file: '/repo/e2e/a.spec.ts', title: ['opens'], status: 'failed', message: "Error: expect(locator).toBeVisible()\n\nLocator: getByText('Path')", durationMs: 1200, line: 7 },
      { file: '/repo/e2e/a.spec.ts', title: ['closes'], status: 'passed', durationMs: 450, line: 30 },
    ])
    const junit = parseTestReport(`<testsuites><testsuite name="s">
      <testcase classname="t.test.ts" name="cdata" time="1.5" line="9"><failure message="short"><![CDATA[Expected <a> & got <b>]]></failure></testcase>
      <testcase classname="t.test.ts" name="attribute only" time="0.25"><error message="boom &amp; bust"/></testcase>
      <testcase classname="t.test.ts" name="fine" time="0.002"/>
    </testsuite></testsuites>`, 'j.xml')
    expect(junit).toEqual([
      { file: 't.test.ts', title: ['cdata'], status: 'failed', message: 'Expected <a> & got <b>', durationMs: 1500, line: 9 },
      { file: 't.test.ts', title: ['attribute only'], status: 'failed', message: 'boom & bust', durationMs: 250 },
      { file: 't.test.ts', title: ['fine'], status: 'passed', durationMs: 2 },
    ])
  })

  it('cuts a long failure message to its first lines', () => {
    const long = Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n')
    const [c] = parseTestReport(JSON.stringify({ testResults: [{ name: 'x.test.ts', assertionResults: [{ title: 't', status: 'failed', failureMessages: [`\n\n${long}\n`] }] }] }), 'v.json')
    expect(c.message!.split('\n')).toHaveLength(13)
    expect(c.message!.startsWith('line 0\nline 1')).toBe(true)
    expect(c.message!.endsWith('line 11\n…')).toBe(true)
  })

  it('refuses what is no report', () => {
    expect(() => parseTestReport('{"stats":{}}', 'r.json')).toThrow('r.json is no Vitest, Jest or Playwright JSON report')
    expect(() => parseTestReport('nope', 'r.txt')).toThrow('r.txt is neither JSON nor JUnit XML')
  })

  it('reads test ids one per line, leaving out comments; a title may hold "; "', () => {
    expect(parseTestIds('# Covered by:\napps/cli/src/cli.test.ts › radical check › prints JSON\n\napps/e2e/tests/studio/wizard.spec.ts › opens its wizard; finishing creates it\n')
      .map((id) => [id.file, id.title])).toEqual([
      ['apps/cli/src/cli.test.ts', ['radical check', 'prints JSON']],
      ['apps/e2e/tests/studio/wizard.spec.ts', ['opens its wizard; finishing creates it']],
    ])
    expect(parseTestIds(undefined)).toEqual([])
  })

  it('reads a test id as Vitest prints it, with > between its parts, as it reads one with ›', () => {
    const cases: TestCase[] = [{ file: '/repo/src/pay.test.ts', title: ['pay', 'takes a card'], status: 'passed' }]
    const [vitest] = parseTestIds('src/pay.test.ts > pay > takes a card')
    expect([vitest.file, vitest.title]).toEqual(['src/pay.test.ts', ['pay', 'takes a card']])
    expect(findTests(vitest, cases)).toEqual({ fileSeen: true, matches: cases })
    // An id with a › splits only on it: its title may hold " > ".
    expect(parseTestIds('src/a.test.ts › compares a > b')[0].title).toEqual(['compares a > b'])
  })

  it('reads a test id as Playwright and Vitest print it, with its project and its line, as the same test (F-0144)', () => {
    const cases = parseTestReport(JSON.stringify({ config: { rootDir: '/repo' }, suites: [{ title: 'tests/pay.spec.ts', file: 'tests/pay.spec.ts', specs: [], suites: [{ title: 'pay', file: 'tests/pay.spec.ts', specs: [{ title: 'takes a card', file: 'tests/pay.spec.ts', line: 2, tests: [{ projectName: 'chromium', status: 'expected' }] }] }] }] }), 'pw.json')
    for (const printed of [
      'tests/pay.spec.ts › pay › takes a card',
      'tests/pay.spec.ts:2:3 › pay › takes a card',
      'tests/pay.spec.ts:2 › pay › takes a card',
      '[chromium] › tests/pay.spec.ts:2:3 › pay › takes a card',
      '[1/4] [chromium] › tests/pay.spec.ts:2:3 › pay › takes a card',
      '[1/4] tests/pay.spec.ts:2:3 › pay › takes a card',
      'tests/pay.spec.ts > pay > takes a card',
      '|e2e| tests/pay.spec.ts > pay > takes a card',
    ]) {
      expect(canonicalTestId(printed), printed).toBe('tests/pay.spec.ts › pay › takes a card')
      expect(findTests(parseTestIds(printed)[0], cases).matches.map((c) => c.status), printed).toEqual(['passed'])
    }
    // A file alone, and a title that only looks like a project, stay as written.
    expect(canonicalTestId('tests/pay.spec.ts')).toBe('tests/pay.spec.ts')
    expect(canonicalTestId('tests/pay.spec.ts › [chromium] only')).toBe('tests/pay.spec.ts › [chromium] only')
  })

  it('binds a test once however it is written, and drops it written another way (F-0157)', () => {
    expect(rebindTests(['tests/pay.test.ts > checkout > pays by card'], ['tests/pay.test.ts › checkout › pays by card'], []))
      .toEqual(['tests/pay.test.ts > checkout > pays by card'])
    expect(rebindTests(['a.test.ts › t', 'a.test.ts > t'], ['[chromium] › b.spec.ts:1:2 › u', 'b.spec.ts › u'], ['a.test.ts:3 › t']))
      .toEqual(['b.spec.ts › u'])
  })

  it('finds a test by a path suffix either way and the end of its title', () => {
    const cases: TestCase[] = [
      { file: '/repo/apps/cli/src/cli.test.ts', title: ['radical check', 'prints JSON'], status: 'passed' },
      { file: 'src/cli.test.ts', title: ['radical check', 'prints JSON'], status: 'failed' },
      { file: '/repo/apps/mcp/src/cli.test.ts', title: ['radical check', 'prints JSON'], status: 'passed' },
    ]
    const [full] = parseTestIds('apps/cli/src/cli.test.ts › radical check › prints JSON')
    expect(findTests(full, cases).matches).toEqual([cases[0], cases[1]])
    const [short] = parseTestIds('apps/cli/src/cli.test.ts › prints JSON')
    expect(findTests(short, cases).matches).toHaveLength(2)
    const [other] = parseTestIds('apps/cli/src/cli.test.ts › prints XML')
    expect(findTests(other, cases)).toEqual({ fileSeen: true, matches: [] })
    const [block] = parseTestIds('apps/cli/src/cli.test.ts › radical check')
    expect(findTests(block, cases).matches).toEqual([cases[0], cases[1]])
    const [file] = parseTestIds('apps/cli/src/cli.test.ts')
    expect(findTests(file, cases).matches).toEqual([cases[0], cases[1]])
    const [dir] = parseTestIds('apps/cli')
    expect(findTests(dir, cases).matches).toEqual([cases[0]])
    const [elsewhere] = parseTestIds('apps/web/a.test.ts › prints JSON')
    expect(findTests(elsewhere, cases)).toEqual({ fileSeen: false, matches: [] })
  })
})

describe('Go tests, reported by package', () => {
  // gotestsum 1.13 --junitfile: a package, never a file.
  const report = (cases: Array<[pkg: string, name: string, failed?: boolean]>) => parseTestReport(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites>${cases.map(([pkg, name, failed]) => `<testsuite name="${pkg}"><properties><property name="go.version" value="go1.27.4 darwin/arm64"></property></properties>
  <testcase classname="${pkg}" name="${name}" time="0.010000">${failed ? '<failure message="Failed" type="">memo_test.go:12: got 1</failure>' : ''}</testcase></testsuite>`).join('')}</testsuites>`, 'go.xml')
  const outcome = (id: string, cases: TestCase[]) => {
    const { fileSeen, matches } = findTests(parseTestIds(id)[0], cases)
    return { fileSeen, statuses: matches.map((c) => c.status) }
  }
  const cases = report([
    ['github.com/acme/notes', 'TestMain2'],
    ['github.com/acme/notes/access', 'TestRead', true],
    ['github.com/acme/notes/core/access', 'TestRead'],
    ['github.com/acme/notes/core/access', 'TestRead/private_memo'],
    ['github.com/acme/notes/store', 'TestWrite'],
  ])

  it('finds a test by the folder of its file and its name, a subtest by its own', () => {
    expect(outcome('core/access/memo_test.go › TestRead', cases)).toEqual({ fileSeen: true, statuses: ['passed'] })
    expect(outcome('core/access/memo_test.go › TestRead/private_memo', cases)).toEqual({ fileSeen: true, statuses: ['passed'] })
    expect(outcome('access/memo_test.go › TestRead', cases)).toEqual({ fileSeen: true, statuses: ['failed'] })
    expect(outcome('notes_test.go › TestMain2', cases)).toEqual({ fileSeen: true, statuses: ['passed'] })
    // The package ran and has no such test any more.
    expect(outcome('store/store_test.go › TestRead', cases)).toEqual({ fileSeen: true, statuses: [] })
  })

  it('counts a test as not run when a package only ends like its folder', () => {
    const others = report([['github.com/acme/notes/core/access', 'TestRead'], ['github.com/acme/notes/store', 'TestWrite']])
    expect(outcome('access/memo_test.go › TestRead', others)).toEqual({ fileSeen: false, statuses: [] })
    expect(outcome('memo_test.go › TestWrite', others)).toEqual({ fileSeen: false, statuses: [] })
    const relative = report([['core/access', 'TestRead'], ['store', 'TestWrite']])
    expect(outcome('access/memo_test.go › TestRead', relative)).toEqual({ fileSeen: false, statuses: [] })
    // The file alone: its package does not say which tests are in it.
    expect(outcome('core/access/memo_test.go', others)).toEqual({ fileSeen: false, statuses: [] })
  })

  it('finds them beside the tests of other runners, by relative packages too, and by the file a report names', () => {
    const vitest: TestCase = { file: 'web/src/access/memo.test.ts', title: ['TestRead'], status: 'failed' }
    expect(outcome('core/access/memo_test.go › TestRead', [vitest, ...cases])).toEqual({ fileSeen: true, statuses: ['passed'] })
    expect(outcome('core/access/memo_test.go › TestRead', report([['core/access', 'TestRead'], ['store', 'TestWrite']]))).toEqual({ fileSeen: true, statuses: ['passed'] })
    expect(outcome('core/access/memo_test.go › TestRead', [...cases, ...report([['example.com/lint/rules', 'TestRules']])])).toEqual({ fileSeen: true, statuses: ['passed'] })
    const named: TestCase = { file: 'core/access/memo_test.go', title: ['TestRead'], status: 'failed' }
    expect(outcome('core/access/memo_test.go › TestRead', [named, ...cases])).toEqual({ fileSeen: true, statuses: ['failed'] })
  })
})

const node = (id: string, type: string, label: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node
const rel = (id: string, relationType: string, sourceId: string, targetId: string): C4Relation =>
  ({ id, relationType, sourceId, targetId })

/** Four scenarios, one per outcome, each verifying its own requirement; a
 *  fitness function for an ADR; a scenario that names no test. */
function model(): DiagramData {
  const scenario = (id: string, test: string) => node(id, 'scenario', id.toUpperCase(), { given: 'g', when: 'w', then: 't', metrics: test && `test(${test}) passed` })
  return {
    metamodel: builtInGovernanceMetamodel(),
    nodes: [
      node('pass', 'requirement', 'Passing', { action: 'a' }),
      node('fail', 'requirement', 'Failing', { action: 'a' }),
      node('gone', 'requirement', 'Renamed', { action: 'a' }),
      node('later', 'requirement', 'Not run', { action: 'a' }),
      node('none', 'requirement', 'No test', { action: 'a' }),
      scenario('s-pass', 'apps/cli/src/cli.test.ts › radical check › exits 0 with warnings only'),
      scenario('s-fail', 'apps/cli/src/cli.test.ts › config › ratchets'),
      scenario('s-gone', 'apps/cli/src/cli.test.ts › radical check › old title'),
      scenario('s-later', 'apps/web/site.spec.ts › loads'),
      node('s-none', 'scenario', 'S-NONE', { given: 'g', when: 'w', then: 't' }),
      node('adr', 'adr', 'Decision', { status: 'accepted', date: 'd', context: 'c', decision: 'd', consequences: 'c' }),
      node('ff', 'fitness-fn', 'Guard', { metrics: 'test(apps/e2e/tests/studio/boot.spec.ts › Forge › is skipped) passed' }),
    ],
    relations: [
      rel('v1', 'verifies', 's-pass', 'pass'),
      rel('v2', 'verifies', 's-fail', 'fail'),
      rel('v3', 'verifies', 's-gone', 'gone'),
      rel('v4', 'verifies', 's-later', 'later'),
      rel('v5', 'verifies', 's-none', 'none'),
      rel('i1', 'implements', 'ff', 'adr'),
    ],
  }
}

const tests = [...parseTestReport(VITEST_JSON, 'v.json'), ...parseTestReport(PLAYWRIGHT_JSON, 'pw.json')]
const checkWith = (data: DiagramData, withTests = true) =>
  runCheck(serializeToMdFolderWithPaths(data, 'T').files, {}, withTests ? { tests } : {})
const messages = (result: ReturnType<typeof checkWith>, rule: string) =>
  result.findings.filter((f) => f.rule === rule).map((f) => f.message)

describe('the words of a rule and of a finding', () => {
  it('marks in bold what each rule asks, and prints it without the marks', () => {
    for (const rule of [...FOLDER_RULES, ...CHECK_RULES, NOT_RUN_RULE, GOAL_RULE, ADOPT_RULE]) {
      expect(rule.description, rule.id).toMatch(/\*\*[^*]+\*\*/)
      // Whole marks only, and none left in what a terminal prints.
      expect((rule.description.match(/\*\*/g) ?? []).length % 2, rule.id).toBe(0)
      expect(plainRuleText(rule.description), rule.id).not.toContain('*')
    }
    expect(CHECK_RULES.find((r) => r.id === 'requirement-without-scenario')?.description).toBe('**Every requirement is verified by at least one scenario**.')
    expect(plainRuleText('**Every scenario has what checks it**: tests, or metric conditions (property `metrics`).')).toBe('Every scenario has what checks it: tests, or metric conditions (property `metrics`).')
  })

  it('reads a finding by what it quotes: words and values in quotation marks, names in backticks', () => {
    expect(messageParts('Requirement "Pay" does not say "20 %", which the words it quotes from "Pay online" say.')).toEqual([
      { kind: 'text', text: 'Requirement ' }, { kind: 'quote', text: '"Pay"' }, { kind: 'text', text: ' does not say ' }, { kind: 'quote', text: '"20 %"' },
      { kind: 'text', text: ', which the words it quotes from ' }, { kind: 'quote', text: '"Pay online"' }, { kind: 'text', text: ' say.' },
    ])
    expect(messageParts('Property `metrics` of "Guard" reads.')).toEqual([
      { kind: 'text', text: 'Property ' }, { kind: 'code', text: 'metrics' }, { kind: 'text', text: ' of ' }, { kind: 'quote', text: '"Guard"' }, { kind: 'text', text: ' reads.' },
    ])
    // No quote: one part; an inch mark or an open quotation mark is text.
    expect(messageParts('No report has its file.')).toEqual([{ kind: 'text', text: 'No report has its file.' }])
    expect(messageParts('A 5" screen and "an end')).toEqual([{ kind: 'text', text: 'A 5" screen and "an end' }])
    expect(messageParts('')).toEqual([])
  })
})

describe('a run of some test files', () => {
  const tc = (file: string, title: string, status: TestCase['status'] = 'passed'): TestCase => ({ file, title: [title], status })
  const earlier = (cases: TestCase[], extra: Partial<TestResults> = {}): TestResults => ({ version: 1, readAt: '2026-11-20T10:00:00.000Z', reports: ['all.json'], cases, ...extra })

  it('replaces the results of its files and keeps what was read before of the others', () => {
    const before = earlier([tc('/repo/src/pay.test.ts', 'pays'), tc('/repo/src/pay.test.ts', 'refunds'), tc('/repo/src/ship.test.ts', 'ships'), tc('/repo/e2e/trend.spec.ts', 'draws')])
    const merged = withEarlierResults([tc('/repo/src/pay.test.ts', 'pays', 'failed')], before)
    // The file run again is as the run has it: a test it no longer has is gone.
    expect(merged.cases.map((c) => [c.file, c.title[0], c.status])).toEqual([
      ['/repo/src/pay.test.ts', 'pays', 'failed'],
      ['/repo/src/ship.test.ts', 'ships', 'passed'],
      ['/repo/e2e/trend.spec.ts', 'draws', 'passed'],
    ])
    expect(merged.kept).toEqual({ since: '2026-11-20T10:00:00.000Z', cases: 2, files: 2 })
  })

  it('takes a file named by its whole path and by the end of it for one file', () => {
    const before = earlier([tc('/home/runner/work/app/e2e/trend.spec.ts', 'draws'), tc('src\\win.test.ts', 'runs'), tc('/repo/src/other.test.ts', 'stays')])
    const merged = withEarlierResults([tc('trend.spec.ts', 'draws', 'failed'), tc('/repo/src/win.test.ts', 'runs')], before)
    expect(merged.cases.map((c) => c.file)).toEqual(['trend.spec.ts', '/repo/src/win.test.ts', '/repo/src/other.test.ts'])
    expect(merged.kept).toMatchObject({ cases: 1, files: 1 })
  })

  it('keeps nothing when the run has every file, or nothing was read before', () => {
    const run = [tc('a.test.ts', 'a'), tc('b.test.ts', 'b')]
    expect(withEarlierResults(run, earlier([tc('/repo/a.test.ts', 'a', 'failed'), tc('/repo/b.test.ts', 'old')]))).toEqual({ cases: run })
    expect(withEarlierResults(run, null)).toEqual({ cases: run })
    expect(withEarlierResults(run, earlier([]))).toEqual({ cases: run })
  })

  it('says since when the kept results are: the earliest reading, or the run of CI', () => {
    const again = withEarlierResults([tc('a.test.ts', 'a')], earlier([tc('a.test.ts', 'a'), tc('b.test.ts', 'b')], { readAt: '2026-11-25T08:00:00.000Z', kept: { since: '2026-11-20T10:00:00.000Z', cases: 1, files: 1 } }))
    expect(again.kept?.since).toBe('2026-11-20T10:00:00.000Z')
    const ci = { provider: 'github' as const, commit: 'c0ffee', behind: 0, runs: [{ id: 1, url: 'u', sha: 'c0ffee', ranAt: '2026-11-19T07:00:00Z', workflow: 'CI', artifacts: ['r'] }] }
    expect(withEarlierResults([tc('a.test.ts', 'a')], earlier([tc('b.test.ts', 'b')], { ci })).kept?.since).toBe('2026-11-19T07:00:00Z')
  })

  it('is kept with the results, and read back', () => {
    const kept = { since: '2026-11-20T10:00:00.000Z', cases: 2, files: 1 }
    const text = serializeTestResults([tc('a.test.ts', 'a')], ['a.json'], new Date('2026-11-26T12:00:00Z'), { commit: 'abc', kept })
    expect(parseTestResults(text)).toMatchObject({ readAt: '2026-11-26T12:00:00.000Z', commit: 'abc', kept })
    expect(parseTestResults(serializeTestResults([tc('a.test.ts', 'a')], ['a.json']))?.kept).toBeUndefined()
    expect(parseTestResults(JSON.stringify({ version: 1, readAt: 'x', cases: [], kept: { since: 5 } }))?.kept).toBeUndefined()
  })
})

describe('radical check with test reports', () => {
  it('finds each test outcome and names what it takes down', () => {
    const result = checkWith(model())
    expect(messages(result, 'test-failed')).toEqual(['Scenario "S-FAIL": test apps/cli/src/cli.test.ts › config › ratchets failed. Not verified now: requirement "Failing".'])
    expect(messages(result, 'test-not-found')).toEqual(['Scenario "S-GONE": no test apps/cli/src/cli.test.ts › radical check › old title in the reports, though its file ran; renamed or deleted? Not verified now: requirement "Renamed".'])
    expect(messages(result, 'test-not-run')).toEqual(['Scenario "S-LATER": test apps/web/site.spec.ts › loads did not run: no report has its file.'])
    expect(messages(result, 'test-skipped')).toEqual(['Fitness function "Guard": test apps/e2e/tests/studio/boot.spec.ts › Forge › is skipped was skipped.'])
    expect(messages(result, 'scenario-without-metrics')).toEqual(['Scenario "S-NONE" names no check.'])
    expect(result.errors).toBe(2)
    expect(result.ok).toBe(false)
  })

  it('leaves the baselines of the rules that read reports as they are when none was given', () => {
    // They counted 0 and showed ✓ though they did not run: --ratchet (and
    // the Inspector's Ratchet) lowered their baselines to 0, and the next
    // check with the reports failed.
    const config = { rules: { 'test-not-found': { severity: 'error' as const, max: 1 }, 'scenario-without-metrics': { max: 3 } } }
    const files = serializeToMdFolderWithPaths(model(), 'T').files
    const without = runCheck(files, config)
    expect(without.rules.find((r) => r.id === 'test-not-found')).toMatchObject({ count: 0, max: 1, notRun: 'no-report', failed: false })
    expect(ratchetConfig(config, without).lowered).toEqual([{ id: 'scenario-without-metrics', from: 3, to: 1 }])
    expect(formatCheckText(without, { folder: 'm' })).toContain('– test-not-found  not run: no test report (max 1)')
    const withReports = runCheck(files, config, { tests })
    expect(withReports.rules.find((r) => r.id === 'test-not-found')?.notRun).toBeUndefined()
    expect(ratchetConfig(config, withReports).lowered).toEqual([{ id: 'scenario-without-metrics', from: 3, to: 1 }])
  })

  it('reads no outcomes without reports', () => {
    const result = checkWith(model(), false)
    expect(result.findings.filter((f) => f.rule.startsWith('test-'))).toEqual([])
    expect(result.evidence).toBeUndefined()
  })

  it('works out the evidence of scenarios, requirements, fitness functions and ADRs', () => {
    const { evidence } = checkWith(model())
    const status = (id: string) => evidence!.nodes[id].status
    expect([status('s-pass'), status('s-fail'), status('s-gone'), status('s-later'), status('s-none')]).toEqual(['passed', 'failed', 'failed', 'not-run', 'no-checks'])
    expect([status('pass'), status('fail'), status('gone'), status('later'), status('none')]).toEqual(['verified', 'broken', 'broken', 'unverified', 'unverified'])
    expect([status('ff'), status('adr')]).toEqual(['not-run', 'unverified'])
    expect(evidence!.nodes['s-gone'].tests).toEqual([{ id: 'apps/cli/src/cli.test.ts › radical check › old title', outcome: 'not-found' }])
    expect(evidence!.nodes.fail.by).toEqual(['s-fail'])
    expect(evidence!.testCases).toBe(7)
  })

  it('sums the evidence up in the text output', () => {
    const text = formatCheckText(checkWith(model()), { folder: 'm' })
    expect(text).toContain([
      'Test reports: 7 test cases',
      '  Requirements: 1 verified, 2 broken, 2 unverified',
      '  Scenarios: 1 passed, 2 failed, 1 not-run, 1 no-checks',
      '  ADRs: 1 unverified',
      '  Fitness functions: 1 not-run',
    ].join('\n'))
  })
})

describe('radical check on a model in memory, and the files beside it', () => {
  it('gives what runCheck gives, but for the folder rules, and links what a failure takes down', () => {
    const data = model()
    const inMemory = checkModel(data, {}, { tests })
    const fromFolder = checkWith(data)
    expect(inMemory.findings.map((f) => f.message).sort()).toEqual(fromFolder.findings.map((f) => f.message).sort())
    expect(inMemory.evidence).toEqual(fromFolder.evidence)
    expect(inMemory.findings.find((f) => f.rule === 'test-failed')).toMatchObject({ nodeId: 's-fail', relatedIds: ['fail'] })
    expect(inMemory.findings.find((f) => f.rule === 'test-skipped')!.relatedIds).toBeUndefined()
  })

  it('writes and reads the test results, dropping what is not a test case', () => {
    const text = serializeTestResults(tests, ['v.json', 'pw.json'], new Date('2026-10-14T12:54:00Z'))
    expect(parseTestResults(text)).toEqual({ version: 1, readAt: '2026-10-14T12:54:00.000Z', reports: ['v.json', 'pw.json'], cases: tests })
    const bad = JSON.stringify({ version: 1, readAt: 'x', cases: [{ file: 'a', title: ['t'], status: 'odd' }, tests[0]] })
    expect(parseTestResults(bad)!.cases).toEqual([tests[0]])
    expect(parseTestResults('{"version":2}')).toBeNull()
    expect(parseTestResults('nope')).toBeNull()
    // Where they come from: the commit read at, and for CI the runs.
    const ci = { provider: 'github' as const, commit: 'c0ffee', behind: 2, runs: [{ id: 11, url: 'https://github.com/o/r/actions/runs/11', sha: 'feed', ranAt: '2026-10-31T10:30:00Z', workflow: 'CI', pr: 7, artifacts: ['test-reports'] }] }
    const fromCi = serializeTestResults(tests, ['run 11 test-reports/a.json'], new Date('2026-10-31T11:00:00Z'), { commit: 'head', ci })
    expect(parseTestResults(fromCi)).toMatchObject({ commit: 'head', ci })
    expect(parseTestResults(JSON.stringify({ ...JSON.parse(fromCi), ci: { provider: 'gitlab' } }))!.ci).toBeUndefined()
  })

  it('reads a config and refuses what is none', () => {
    expect(parseCheckConfig('{"rules":{"metamodel":"error"}}')).toEqual({ rules: { metamodel: 'error' } })
    expect(parseCheckConfig('{"ci":{"artifacts":["test-reports"]}}')).toEqual({ ci: { artifacts: ['test-reports'] } })
    expect(() => parseCheckConfig('{"ci":{"artifacts":"test-reports"}}')).toThrow('"ci" is an object')
    expect(() => parseCheckConfig('[]')).toThrow('a config is a JSON object')
    expect(() => parseCheckConfig('{"rules":[]}')).toThrow('"rules" is an object of rule settings')
  })
})

describe('test-unbound', () => {
  const unbound = (data: DiagramData, setting?: unknown) => {
    const config = setting === undefined ? {} : { rules: { 'test-unbound': setting as never } }
    return runCheck(serializeToMdFolderWithPaths(data, 'T').files, config, { tests }).findings.filter((f) => f.rule === 'test-unbound')
  }

  it('finds nothing unless the project includes test files', () => {
    expect(unbound(model())).toEqual([])
    expect(unbound(model(), 'warning')).toEqual([])
  })

  it('counts per file the tests no element names by title or describe block; a whole file or directory covers none', () => {
    const data = model()
    // An umbrella over the whole e2e suite, as "E2E regression" has.
    data.nodes.push(node('ff-all', 'fitness-fn', 'All e2e', { metrics: 'test(apps/e2e/tests) passed' }))
    const [finding] = unbound(data, { include: ['apps/e2e/**'] })
    // The fitness function "Guard" names one test of the four precisely.
    expect(finding).toMatchObject({
      severity: 'warning',
      testFile: 'apps/e2e/tests/studio/boot.spec.ts',
      message: 'apps/e2e/tests/studio/boot.spec.ts: 3 of 4 tests named by no scenario or fitness function.',
      details: ['boots', 'Forge › files stages', 'Forge › is flaky'],
    })
    expect(finding.nodeId).toBeUndefined()
  })

  it('takes a describe block as naming the tests in it, and leaves excluded files out', () => {
    const data = model()
    data.nodes.push(node('sc-forge', 'scenario', 'Forge', { given: 'g', when: 'w', then: 't', metrics: 'test(apps/e2e/tests/studio/boot.spec.ts › Forge) passed' }))
    expect(unbound(data, { include: ['apps/e2e/'] }).map((f) => f.details)).toEqual([['boots']])
    expect(unbound(data, { include: ['apps/e2e/**'], exclude: ['**/boot.spec.ts'] })).toEqual([])
    // The unit tests are no part of it unless included.
    expect(unbound(data, { include: ['apps/cli/**'] }).map((f) => f.testFile)).toEqual(['apps/cli/src/cli.test.ts'])
  })

  it('is listed with the test file in the text and as a GitHub annotation on it', () => {
    const data = model()
    const result = runCheck(serializeToMdFolderWithPaths(data, 'T').files, { rules: { 'test-unbound': { include: ['apps/e2e/**'] } } }, { tests })
    expect(formatCheckText(result, { folder: 'm', verbose: true })).toContain(
      '    warning  apps/e2e/tests/studio/boot.spec.ts: 3 of 4 tests named by no scenario or fitness function.\n               boots\n')
    // As an error, so the cap on warning annotations does not drop it.
    const strict = runCheck(serializeToMdFolderWithPaths(data, 'T').files, { rules: { 'test-unbound': { severity: 'error', include: ['apps/e2e/**'] } } }, { tests })
    expect(formatCheckGithub(strict, { folder: 'm' })).toContain('::error file=apps/e2e/tests/studio/boot.spec.ts,title=radical check%3A test-unbound::')
  })

  it('matches globs over repository paths against the paths reports give', () => {
    expect(globMatch('apps/e2e/**', '/repo/apps/e2e/tests/a.spec.ts')).toBe('apps/e2e/tests/a.spec.ts')
    expect(globMatch('apps/e2e/', '/__w/r/r/apps/e2e/b.spec.ts')).toBe('apps/e2e/b.spec.ts')
    expect(globMatch('apps/*/tests/*.ts', '/repo/apps/e2e/tests/d.ts')).toBe('apps/e2e/tests/d.ts')
    expect(globMatch('apps/*/tests/*.ts', '/repo/apps/e2e/tests/sub/d.ts')).toBeNull()
    expect(globMatch('apps/e2e/**', '/repo/apps/e2e2/x.ts')).toBeNull()
    expect(globMatch('**/*.spec.ts', '/repo/x/c.spec.ts')).toBe('/repo/x/c.spec.ts')
    expect(globMatch('tests/a.b.ts', 'tests/aXb.ts')).toBeNull()
  })
})

