// Exercise the npm tarball from a temporary project outside the monorepo.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(await readFile(join(workspace, 'package.json'), 'utf8'))
const npmCli = process.env.npm_execpath
assert(npmCli, 'Run this check with npm run test:package')
const args = process.argv.slice(2)
assert(args.length === 0 || (args.length === 2 && args[0] === '--out-dir'), 'Usage: npm run test:package -- [--out-dir <dir>]')
const output = args.length ? resolve(args[1]) : undefined
const temporary = await mkdtemp(join(tmpdir(), 'radical-crucible-package-'))
const project = join(temporary, 'consumer')
const env = { ...process.env }
delete env.NODE_PATH

function npm(args, cwd) {
  return execFileSync(process.execPath, [npmCli, ...args], {
    cwd, env, encoding: 'utf8', timeout: 240_000, maxBuffer: 8 * 1024 * 1024,
  })
}

const FUZZ_FILE = `import { describe, expect, it } from 'vitest'
import { Fuzzer, fc, fuzzOptionsFromEnv } from '@radicaltools/crucible'
import { fuzzSuite } from '@radicaltools/crucible/vitest'
import { readFindings } from '@radicaltools/crucible/findings'

const suite = (bug) => ({
  name: 'counter',
  file: 'tests/counter.fuzz.test.js',
  rules: ['bounded'],
  actions: fc.record({ by: fc.integer({ min: 1, max: 9 }) }),
  worlds: { zero: { seed: 7, runs: 100, maxLength: 8 } },
  prepare: () => null,
  start: () => ({ n: 0 }),
  step(run, action, ctx) {
    ctx.actions.push(action)
    run.n = bug ? run.n + action.by : Math.min(20, run.n + action.by)
    ctx.trace.push('to ' + run.n)
    if (run.n > 20) ctx.fail({ rule: 'bounded', detail: run.n + ' is past 20', differences: [] })
  },
})

fuzzSuite(suite(false), { title: 'counter' })

describe('the engine', () => {
  it('shrinks a broken rule and names it', async () => {
    const fuzzer = new Fuzzer(suite(true), fuzzOptionsFromEnv({}))
    await expect(fuzzer.runWorld('zero')).rejects.toThrow('bounded')
    expect([...fuzzer.brokenIn('zero')]).toEqual(['bounded'])
  })
  it('reads the finding files', () => {
    expect(typeof readFindings).toBe('function')
  })
})
`

try {
  const [packed] = JSON.parse(npm(['pack', '--json', '--foreground-scripts=false', '--pack-destination', temporary], workspace))
  const tarball = join(temporary, packed.filename)
  const paths = packed.files.map((f) => f.path)
  for (const file of ['README.md', 'LICENSE', 'package.json', 'dist/index.js', 'dist/index.d.ts', 'dist/vitest.js', 'dist/vitest.d.ts', 'dist/findings.js', 'dist/findings.d.ts']) {
    assert(paths.includes(file), `the archive has ${file}`)
  }
  const stray = paths.filter((p) => !p.startsWith('dist/') && !['README.md', 'LICENSE', 'package.json'].includes(p))
  assert.deepEqual(stray, [], 'the archive holds only dist/, README.md, LICENSE and package.json')
  assert.equal(manifest.license, 'MIT')
  for (const name of Object.keys(manifest.dependencies ?? {})) assert(!name.startsWith('@radical/'), `${name} is bundled, not a dependency`)
  for (const file of paths.filter((p) => p.endsWith('.js') || p.endsWith('.d.ts'))) {
    assert(!(await readFile(join(workspace, file), 'utf8')).includes('@radical/crucible'), `${file} names no private package`)
  }

  // A hardened finding of the counter, which fuzzSuite replays by default:
  // the findings folder of the project's .radical/crucible/crucible.json.
  const FINDING = ['---', 'id: "F-0001"', 'title: "bounded broken after a step"', 'source: "fuzz"', 'status: "hardened"', 'rule: "bounded"',
    'file: "tests/counter.fuzz.test.js"', 'suite: "counter"', 'world: "zero"', 'sequence: [{"by":9},{"by":9},{"by":9}]', '---', '', '## Steps', ''].join('\n')
  const readme = await readFile(join(workspace, 'README.md'), 'utf8')
  const example = readme.match(/```ts\n([\s\S]*?)```/)
  assert(example, 'the README has a fuzz file')
  const exampleSpec = readme.match(/```json\n([\s\S]*?)```/)
  assert(exampleSpec && JSON.parse(exampleSpec[1]).suite === 'cart', 'the README has the spec its fuzz file implements')
  // Each Vitest the package declares it works with.
  for (const vitest of ['^4', '3.2']) {
    await rm(project, { recursive: true, force: true })
    await mkdir(join(project, 'tests'), { recursive: true })
    await mkdir(join(project, '.radical', 'crucible', 'findings'), { recursive: true })
    await writeFile(join(project, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }, null, 2))
    await writeFile(join(project, '.radical', 'crucible', 'crucible.json'), JSON.stringify({ findings: '.radical/crucible/findings', fuzz: [{ file: 'tests/counter.fuzz.test.js' }] }))
    await writeFile(join(project, '.radical', 'crucible', 'findings', 'F-0001.md'), FINDING)
    await writeFile(join(project, 'tests', 'counter.fuzz.test.js'), FUZZ_FILE)
    // What the README tells people to write has to work as it stands.
    await writeFile(join(project, 'tests', 'cart.fuzz.test.ts'), example[1])
    await mkdir(join(project, '.radical', 'crucible', 'suites'), { recursive: true })
    await writeFile(join(project, '.radical', 'crucible', 'suites', 'cart.json'), exampleSpec[1])
    npm(['install', '--no-audit', '--no-fund', tarball, `vitest@${vitest}`], project)
    const report = join(temporary, 'report.json')
    npm(['exec', '--offline', '--workspaces=false', '--', 'vitest', 'run', '--reporter=json', `--outputFile=${report}`], project)
    const { testResults } = JSON.parse(await readFile(report, 'utf8'))
    const cases = testResults.flatMap((f) => f.assertionResults).map((t) => [t.title, t.status])
    const named = (title) => cases.find(([t]) => t === title)
    assert.deepEqual(named('in world zero: bounded holds'), ['in world zero: bounded holds', 'passed'], `a case per rule of a world (Vitest ${vitest})`)
    assert.deepEqual(named('in world zero'), ['in world zero', 'passed'], `a case per world (Vitest ${vitest})`)
    assert.deepEqual(named('F-0001 stays fixed: bounded broken after a step'), ['F-0001 stays fixed: bounded broken after a step', 'passed'], `a hardened finding replays without the file naming the findings (Vitest ${vitest})`)
    assert.deepEqual(named('in world empty: totalMatchesLines holds'), ['in world empty: totalMatchesLines holds', 'passed'], `the README's fuzz file runs (Vitest ${vitest})`)
    assert.deepEqual(named('the implementation follows the spec'), ['the implementation follows the spec', 'passed'], `the README's fuzz file follows its spec (Vitest ${vitest})`)
    assert(cases.every(([, status]) => status === 'passed'), `every case passes: ${JSON.stringify(cases)}`)
    console.log(`Vitest ${vitest}: ${cases.length} cases passed.`)
  }

  if (output) {
    await mkdir(output, { recursive: true })
    await copyFile(tarball, join(output, packed.filename))
  }
  console.log(`${packed.filename}: installs outside the monorepo beside Vitest 4 and 3.2 and runs a fuzz file.`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
