// The scripts behind the job Static analysis (ADR Static analysis on every
// pull request): what they make of CodeQL's and ESLint's findings, what the
// model's conditions say of them, and how ESLint's record of old findings
// holds. CodeQL itself is not run here (npm run codeql does).
import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadWorkflows } from './workflows.mjs'
import { openOnly, reasonIn, withReasons } from './codeql.mjs'
import { lint, toSarif } from './lint.mjs'

const ROOT = join(import.meta.dirname, '../..')
const dirs = []
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }) })

describe('accepting a CodeQL finding', () => {
  it('takes the reason from the comment above the finding, for the rule it names', () => {
    expect(reasonIn('  // codeql[js/redos] the pattern is our own', 'js/redos')).toBe('the pattern is our own')
    expect(reasonIn('{/* codeql[js/redos, js/polynomial-redos]: the pattern is our own */}', 'js/polynomial-redos')).toBe('the pattern is our own')
    expect(reasonIn('// codeql[js/redos] the pattern is our own', 'js/xss')).toBe('')
    expect(reasonIn('// codeql[js/redos]', 'js/redos')).toBe('')
    expect(reasonIn(undefined, 'js/redos')).toBe('')
  })

  const sarif = () => ({ runs: [{ results: [5, 8, 11].map((startLine, i) => ({
    ruleId: 'js/redos', suppressions: i < 2 ? [{ kind: 'inSource' }] : [],
    locations: [{ physicalLocation: { artifactLocation: { uri: 'a.js' }, region: { startLine } } }],
  })) }] })
  const lines = () => ['', '', '', '// codeql[js/redos] our own pattern', 'x', '', '// codeql[js/redos]', 'y', '', '', 'z']

  it('writes the reason into the SARIF; a comment without one stays unjustified', () => {
    const [a, b, c] = withReasons(sarif(), lines).runs[0].results
    expect(a.suppressions).toEqual([{ kind: 'inSource', justification: 'our own pattern' }])
    expect(b.suppressions).toEqual([{ kind: 'inSource' }])
    expect(c.suppressions).toEqual([])
  })

  it('hands GitHub the open findings only', () => {
    expect(openOnly(sarif()).runs[0].results.map((r) => r.locations[0].physicalLocation.region.startLine)).toEqual([11])
  })
})

describe('ESLint\'s findings', () => {
  it('as SARIF: recorded ones suppressed outside the code, disabled ones in it with their reason', () => {
    const message = (ruleId, more = {}) => ({ ruleId, severity: 2, message: 'm', line: 3, column: 2, ...more })
    const { runs: [run] } = toSarif([{
      filePath: join(ROOT, 'a/b.ts'),
      messages: [message('complexity'), { severity: 2, fatal: true, message: 'Parsing error' }],
      suppressedMessages: [message('no-explicit-any', { suppressions: [{ kind: 'file', justification: '' }] }), message('no-var', { suppressions: [{ kind: 'directive', justification: 'a global' }] })],
    }], { version: '10' })
    expect(run.tool.driver).toMatchObject({ name: 'ESLint', version: '10', rules: [{ id: 'complexity' }, { id: 'no-explicit-any' }, { id: 'no-var' }, { id: 'parse-error' }] })
    expect(run.results.map((r) => [r.ruleId, r.locations[0].physicalLocation.artifactLocation.uri, r.locations[0].physicalLocation.region.startLine, r.suppressions])).toEqual([
      ['complexity', 'a/b.ts', 3, undefined],
      ['parse-error', 'a/b.ts', 1, undefined],
      ['no-explicit-any', 'a/b.ts', 3, [{ kind: 'external' }]],
      ['no-var', 'a/b.ts', 3, [{ kind: 'inSource', justification: 'a global' }]],
    ])
  })

  it('recorded are let be, one more in the file is open, and one fewer asks to lower the record', () => {
    const root = mkdtempSync(join(tmpdir(), 'radical-lint-'))
    dirs.push(root)
    symlinkSync(join(ROOT, 'node_modules'), join(root, 'node_modules'), 'junction')
    writeFileSync(join(root, 'package.json'), '{"type":"module"}')
    writeFileSync(join(root, 'eslint.config.mjs'), 'export default [{ files: ["**/*.js"], rules: { "no-var": "error" } }]\n')
    const write = (n) => writeFileSync(join(root, 'a.js'), Array.from({ length: n }, (_, i) => `var a${i} = ${i}\n`).join(''))
    const open = (r) => r.sarif.runs[0].results.filter((x) => !x.suppressions?.length).length
    write(2)
    expect(lint({ root, args: ['--suppress-all'] }).code).toBe(0)
    const recorded = lint({ root })
    expect([recorded.code, open(recorded), recorded.sarif.runs[0].results.length]).toEqual([0, 0, 2])
    write(3)
    const more = lint({ root })
    expect(more.code).toBe(1)
    expect(open(more)).toBeGreaterThan(0)
    write(1)
    const fewer = lint({ root })
    expect(fewer.code).toBe(2)
    expect(fewer.said).toContain('--prune-suppressions')
    expect(lint({ root, args: ['--prune-suppressions'] }).code).toBe(0)
    expect(lint({ root }).code).toBe(0)
  }, 30_000)
})

describe('the pipeline', () => {
  const ci = loadWorkflows(ROOT).find((w) => w.name === 'ci.yml').doc.jobs
  const { sensors } = JSON.parse(readFileSync(join(ROOT, '.radical/sensors/sensors.json'), 'utf8'))
  const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

  it('analyses on every pull request, hands what it measured to the model\'s check, and is part of the gate', () => {
    expect(ci['static-analysis'].if).toBeUndefined()
    const runs = ci['static-analysis'].steps.map((s) => s.run ?? s.uses)
    expect(runs).toEqual(expect.arrayContaining(['npm run lint', 'npm run codeql -- --open reports/code-scanning', 'npm run sense:static-analysis']))
    expect(ci.architecture.needs).toContain('static-analysis')
    expect(ci.architecture.steps.some((s) => s.with?.name === 'static-analysis')).toBe(true)
    expect(ci.ci.needs).toContain('static-analysis')
  })

  it('measures each sensor in one of the two jobs', () => {
    for (const [name, adapter] of [['codeql', 'sarif'], ['eslint', 'sarif'], ['npm-vulnerabilities', 'npm-audit']]) {
      expect(sensors[name].adapter).toBe(adapter)
      expect(scripts['sense:static-analysis']).toContain(`--only ${name}`)
      expect(scripts['sense:pull-request']).toContain(`--except ${name}`)
    }
  })
})
