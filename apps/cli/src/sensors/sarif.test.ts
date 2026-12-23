import { afterEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { sarifAdapter } from './sarif'

const dirs: string[] = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })

async function folder(files: Record<string, unknown>): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'radical-sarif-'))
  dirs.push(cwd)
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, path)), { recursive: true })
    await writeFile(join(cwd, path), typeof content === 'string' ? content : JSON.stringify(content))
  }
  return cwd
}

const measure = async (files: Record<string, unknown>, ...args: string[]) => sarifAdapter.measure({ args, options: {}, cwd: await folder(files) })
/** The values as `metric{label=value}: number`, without the labels' tool when there is one tool. */
const flat = (values: Awaited<ReturnType<typeof measure>>) => Object.fromEntries(values.map((v) => {
  const { tool, ...rest } = v.labels ?? {}
  const labels = Object.entries(rest).map(([k, x]) => `${k}=${x}`).join(',')
  return [`${tool} ${v.metric.replace('sarif.', '')}${labels ? `{${labels}}` : ''}`, v.value]
}))

const rule = (id: string, severity?: string, tags: string[] = []) => ({ id, properties: { tags, ...(severity ? { 'security-severity': severity } : {}) } })
const run = (results: unknown, rules = [rule('inject', '9.8'), rule('redos', '7.5'), rule('tagged', undefined, ['security']), rule('style')], more: object = {}) => ({ tool: { driver: { name: 'Scan', rules } }, results, ...more })
const sarif = (...runs: unknown[]) => ({ version: '2.1.0', runs })
const finding = (ruleId: string, more: object = {}) => ({ ruleId, message: { text: 'x' }, ...more })

describe('radical sense sarif', () => {
  it('counts the open findings of each tool: security by severity, quality, by rule, suppressed apart', async () => {
    const cwd = await folder(sarifAdapter.fixture.files as Record<string, string>)
    const values = flat(await sarifAdapter.measure({ args: ['reports/sarif'], options: {}, cwd }))
    expect(values).toMatchObject({
      'CodeQL findings': 2, 'CodeQL security': 1, 'CodeQL security.severity{severity=critical}': 1, 'CodeQL security.severity{severity=high}': 0,
      'CodeQL quality': 1, 'CodeQL rule{rule=js/command-line-injection}': 1, 'CodeQL rule{rule=js/unused-local-variable}': 1,
      'CodeQL suppressed': 2, 'CodeQL suppressed.in_source': 2, 'CodeQL suppressed.external': 0, 'CodeQL suppressed.unjustified': 1, 'CodeQL rules': 3,
      'ESLint findings': 1, 'ESLint security': 0, 'ESLint quality': 1, 'ESLint suppressed': 1, 'ESLint suppressed.external': 1, 'ESLint suppressed.unjustified': 0,
    })
    expect(values).not.toHaveProperty(['CodeQL rule{rule=js/polynomial-redos}'])
  })

  it('gives a count over every tool the name a rule of a pack asks for (Linter errors counted without a script)', async () => {
    const lint = sarif({ ...run([
      finding('complexity', { level: 'error' }), finding('complexity', { level: 'error', suppressions: [{ kind: 'external' }] }),
      finding('semi', { level: 'error' }), finding('style', { level: 'warning' }), finding('strict'), finding('style'),
    ], [{ ...rule('strict'), defaultConfiguration: { level: 'error' } } as never, rule('style')]) })
    const cwd = await folder({ 'lint.sarif': lint, 'scan.sarif': sarif(run([finding('inject')])) })
    const named = async (...metric: string[]) => Object.fromEntries((await sarifAdapter.measure({ args: ['lint.sarif', 'scan.sarif'], options: { metric }, cwd })).filter((v) => !v.metric.startsWith('sarif.')).map((v) => [v.metric, v.value]))
    // A finding without a level has its rule's, else it is a warning.
    expect(await named('code.linter-errors=errors', 'code.complex-functions=rule:complexity', 'all=findings', 'input.injection-findings=security', 'two=rule:semi,strict'))
      .toEqual({ 'code.linter-errors': 3, 'code.complex-functions': 1, all: 6, 'input.injection-findings': 1, two: 2 })
    expect(await named()).toEqual({})
    await expect(named('code.linter-errors=problems')).rejects.toThrow('"problems" is no count; it is one of findings, errors, security or rule:<id>[,<id>]')
    await expect(named('errors')).rejects.toThrow('is not <metric>=<count>')
  })

  it('counts a clean run as zeros, and a tool over all the files named', async () => {
    expect(flat(await measure({ 'a.sarif': sarif(run([])) }, 'a.sarif'))).toMatchObject({ 'Scan findings': 0, 'Scan security': 0, 'Scan suppressed': 0, 'Scan rules': 4 })
    const both = flat(await measure({ 'a.sarif': sarif(run([finding('inject')])), 'b/c.sarif': sarif(run([finding('inject'), finding('style')])) }, 'a.sarif', 'b'))
    expect(both).toMatchObject({ 'Scan findings': 3, 'Scan security': 2, 'Scan rule{rule=inject}': 2, 'Scan rules': 4 })
  })

  it('reads the severity from the rule or the finding, and the tag security when neither gives one', async () => {
    const values = flat(await measure({ 'a.sarif': sarif(run([
      finding('redos'), finding('tagged'), finding('style', { properties: { 'security-severity': '4.0' } }), { ruleIndex: 0, message: { text: 'x' } },
    ])) }, 'a.sarif'))
    expect(values).toMatchObject({
      'Scan security': 4, 'Scan security.severity{severity=critical}': 1, 'Scan security.severity{severity=high}': 1,
      'Scan security.severity{severity=medium}': 1, 'Scan security.severity{severity=low}': 0, 'Scan security.severity{severity=unrated}': 1, 'Scan rule{rule=inject}': 1,
    })
  })

  it('counts no result that passed or is gone, and a suppression only once it is accepted', async () => {
    const values = flat(await measure({ 'a.sarif': sarif(run([
      finding('inject', { kind: 'pass' }), finding('inject', { baselineState: 'absent' }),
      finding('inject', { suppressions: [{ kind: 'external', status: 'underReview' }] }),
      finding('inject', { suppressions: [{ kind: 'external', status: 'rejected' }] }),
      finding('inject', { suppressions: [{ kind: 'inSource', justification: 'the program\'s own pattern' }] }),
      finding('inject', { suppressions: [{ kind: 'inSource', justification: ' ' }] }),
    ])) }, 'a.sarif'))
    expect(values).toMatchObject({ 'Scan findings': 2, 'Scan suppressed': 2, 'Scan suppressed.unjustified': 1 })
  })

  it('measures nothing from an analysis that failed, did not finish or is not there', async () => {
    await expect(measure({ 'a.sarif': sarif(run([], undefined, { invocations: [{ executionSuccessful: false, exitCodeDescription: 'out of memory' }] })) }, 'a.sarif')).rejects.toThrow('a.sarif: Scan says its analysis failed (out of memory)')
    await expect(measure({ 'a.sarif': sarif(run(null)) }, 'a.sarif')).rejects.toThrow('has no results: its analysis did not finish')
    await expect(measure({ 'a.sarif': sarif() }, 'a.sarif')).rejects.toThrow('holds no run')
    await expect(measure({ 'a.sarif': { version: '2.1.0' } }, 'a.sarif')).rejects.toThrow('is no SARIF file')
    await expect(measure({ 'a.sarif': '<html>' }, 'a.sarif')).rejects.toThrow('a.sarif is no JSON')
    await expect(measure({ 'a.sarif': sarif({ tool: {}, results: [] }) }, 'a.sarif')).rejects.toThrow('names no tool')
    await expect(measure({}, 'gone.sarif')).rejects.toThrow('cannot read gone.sarif: no such file or directory')
    await expect(measure({ 'reports/a.json': '{}' }, 'reports')).rejects.toThrow('no *.sarif file in reports')
    await expect(measure({})).rejects.toThrow('name the SARIF files')
  })
})
