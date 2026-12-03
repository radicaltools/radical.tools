// The npm release of the MCP server (@radicaltools/mcp): the job publish of
// .github/workflows/npm-publish.yml, read as YAML. Its conditions are
// evaluated for a run (a release tag, a manual run, a version npm already
// has), so the test says which steps that run takes; the scripts of its
// guards are run with bash against a repository and an npm of the test's own.
import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadWorkflows } from './ci/workflows.mjs'

const ROOT = resolve(import.meta.dirname, '..')

const dirs = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
function temp(name) {
  const dir = mkdtempSync(join(tmpdir(), `radical-${name}-`))
  dirs.push(dir)
  return dir
}

function workflow() {
  const found = loadWorkflows().find(({ name }) => name === 'npm-publish.yml')?.doc
  if (!found?.jobs?.publish) throw new Error('npm-publish.yml has no job publish.')
  return found
}

/** A GitHub Actions expression (`${{ … }}` or bare), evaluated for a run.
 *  The expressions of this workflow use what JavaScript writes the same way
 *  (==, !=, &&, ||, !, 'text') and the functions given here. */
function evaluate(expression, context) {
  const source = String(expression).trim().replace(/^\$\{\{([\s\S]*)\}\}$/, '$1').replace(/\binputs\.dry-run\b/g, "inputs['dry-run']")
  const functions = {
    fromJSON: (text) => JSON.parse(text),
    format: (template, ...values) => template.replace(/\{(\d+)\}/g, (_, i) => values[Number(i)]),
    contains: (text, part) => String(text).includes(part),
  }
  return new Function('github', 'inputs', 'env', 'matrix', ...Object.keys(functions), `return (${source})`)(
    context.github, context.inputs ?? {}, context.env ?? {}, context.matrix ?? {}, ...Object.values(functions))
}

const describeStep = (step) => step.name ?? step.uses ?? step.run.trim()

/** The steps the job publish takes for the MCP server in a run, in order,
 *  up to the first that fails: `event` is push or workflow_dispatch,
 *  `onNpm` whether npm already has the version. */
function run({ event, ref, inputs = {}, onNpm = false }) {
  const job = workflow().jobs.publish
  const github = { event_name: event, ref, ref_name: ref.replace(/^refs\/(heads|tags)\//, '') }
  const packages = evaluate(job.strategy.matrix.package, { github, inputs })
  const env = { PACKAGE: 'mcp', DRY_RUN: String(evaluate(job.env.DRY_RUN, { github, inputs })) }
  const taken = []
  for (const step of job.steps) {
    if (step.if !== undefined && !evaluate(step.if, { github, inputs, env, matrix: { package: 'mcp' } })) continue
    taken.push(describeStep(step))
    if (step.name === 'Publish only from main') break // its script exits 1, see below
    if (step.name === 'Skip a version npm already has' && onNpm) env.PUBLISHED = 'true'
  }
  return { packages, env, taken }
}

const CHECKS = ['npm run check:workspaces', 'npm run typecheck', 'npm test', 'Verify the installable tarball', 'actions/upload-artifact@v4']
const PUBLISH = 'Publish the verified tarball with OIDC'
const DRY_PUBLISH = 'Check the publish command without releasing'

describe('npm release of the MCP server', () => {
  it('starts on a release tag v<version>, and by hand for one package as a dry run', () => {
    const { on } = workflow()
    expect(on.push.tags).toEqual(['v*'])
    expect(on.push.branches).toBeUndefined()
    expect(on.workflow_dispatch.inputs.package.options).toContain('mcp')
    expect(on.workflow_dispatch.inputs['dry-run'].default).toBe(true)

    expect(run({ event: 'push', ref: 'refs/tags/v1.2.3' }).packages).toContain('mcp')
    expect(run({ event: 'workflow_dispatch', ref: 'refs/heads/main', inputs: { package: 'mcp', 'dry-run': true } }).packages).toEqual(['mcp'])
  })

  it('a release tag checks boundaries, types and tests, verifies the packed archive, keeps it and publishes that same archive with provenance', () => {
    const { taken, env } = run({ event: 'push', ref: 'refs/tags/v1.2.3' })
    expect(env.DRY_RUN).toBe('false')
    const order = [...CHECKS, PUBLISH].map((step) => taken.indexOf(step))
    expect(order.every((at) => at >= 0), taken.join(' | ')).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(taken).toContain('Release tag is on main and matches the product version')
    expect(taken).not.toContain(DRY_PUBLISH)

    const job = workflow().jobs.publish
    const step = (name) => job.steps.find((s) => describeStep(s) === name)
    // The archive verified is written to release/, uploaded from there and published from there.
    expect(step('Verify the installable tarball').run).toBe('npm run test:package -w "@radicaltools/$PACKAGE" -- --out-dir ../../release')
    expect(step('actions/upload-artifact@v4').with).toMatchObject({ path: 'release/radicaltools-${{ matrix.package }}-*.tgz', 'if-no-files-found': 'error' })
    expect(step(PUBLISH).run).toMatch(/^npm publish \.\/release\/radicaltools-"\$PACKAGE"-\*\.tgz .*--provenance\b/)
    expect(step(PUBLISH).run).not.toContain('--dry-run')
    expect(job.permissions['id-token']).toBe('write')
    // Nothing packs or builds again once the archive is verified.
    const after = job.steps.slice(job.steps.indexOf(step('Verify the installable tarball')) + 1)
    for (const s of after) expect(s.run ?? '').not.toMatch(/npm (pack|run build|ci|install)\b/)
    // Every publish of the job takes the archive, never the workspace.
    for (const s of job.steps.filter((s) => /npm publish/.test(s.run ?? ''))) expect(s.run).toContain('./release/radicaltools-"$PACKAGE"-*.tgz')
  })

  it('the archive is verified by installing and running it outside the monorepo', () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'apps/mcp/package.json'), 'utf8'))
    expect(manifest.name).toBe('@radicaltools/mcp')
    expect(manifest.scripts['test:package']).toBe('node scripts/test-package.mjs')
    const script = readFileSync(join(ROOT, 'apps/mcp/scripts/test-package.mjs'), 'utf8')
    // Packed into a temporary folder, installed there in a project of its own, and its server run.
    expect(script).toMatch(/mkdtemp\(join\(tmpdir\(\)/)
    expect(script).toMatch(/npm\(\['pack',[^\]]*'--pack-destination', temporary/)
    expect(script).toMatch(/npm\(\['install', tarball,[^\]]*\], project\)/)
    expect(script).toMatch(/'exec', '--offline', '--workspaces=false', '--', 'radical-mcp'/)
    expect(script).toMatch(/call\(client, 'get_model_summary'\)/)
    // --out-dir keeps the archive that was verified, not another one.
    expect(script).toMatch(/copyFile\(tarball, join\(output, packed\.filename\)\)/)
  })

  it('a manual run publishes only on main and only when it is not a dry run', () => {
    const manual = (ref, dryRun) => run({ event: 'workflow_dispatch', ref, inputs: { package: 'mcp', 'dry-run': dryRun } })

    // The default: a dry run, from any ref, checks and packs but releases nothing.
    const dry = manual('refs/heads/feature', true)
    expect(dry.taken).toEqual(expect.arrayContaining([...CHECKS, DRY_PUBLISH]))
    expect(dry.taken).not.toContain(PUBLISH)
    expect(dry.taken).not.toContain('Release tag is on main and matches the product version')

    const real = manual('refs/heads/main', false)
    expect(real.taken).toEqual(expect.arrayContaining([...CHECKS, PUBLISH]))
    expect(real.taken).not.toContain(DRY_PUBLISH)

    // From another ref it stops at its first step.
    const elsewhere = manual('refs/heads/feature', false)
    expect(elsewhere.taken).toEqual(['Publish only from main'])
    const job = workflow().jobs.publish
    expect(describeStep(job.steps[0])).toBe('Publish only from main')
    const guard = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', job.steps[0].run], { encoding: 'utf8' })
    expect(guard.status).toBe(1)
    expect(guard.stdout).toContain('Publish npm releases from main')
  })

  it('a release tag whose commit is not on main fails before anything is installed; one on main has its version checked', () => {
    const job = workflow().jobs.publish
    const at = job.steps.findIndex((s) => s.name === 'Release tag is on main and matches the product version')
    expect(at).toBeGreaterThan(-1)
    expect(at).toBeLessThan(job.steps.findIndex((s) => s.run === 'npm ci --ignore-scripts'))
    const script = job.steps[at].run

    const base = temp('release-tag')
    const [remote, work] = [join(base, 'remote.git'), join(base, 'work')]
    const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    git(base, 'init', '-q', '--bare', remote)
    git(base, 'init', '-q', '-b', 'main', work)
    git(work, 'config', 'user.name', 'test')
    git(work, 'config', 'user.email', 'test@example.com')
    git(work, 'remote', 'add', 'origin', pathToFileURL(remote).href)
    // In place of the release script: it writes down what it was asked.
    mkdirSync(join(work, 'tools'))
    writeFileSync(join(work, 'tools/release.mjs'), "import { writeFileSync } from 'node:fs'\nwriteFileSync('asked.json', JSON.stringify(process.argv.slice(2)))\n")
    git(work, 'add', '-A')
    git(work, 'commit', '-q', '-m', 'release 1.2.3')
    git(work, 'push', '-q', 'origin', 'main')
    git(work, 'fetch', '-q', 'origin')
    const tagged = (sha) => spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], { cwd: work, encoding: 'utf8', env: { ...process.env, GITHUB_SHA: sha, GITHUB_REF_NAME: 'v1.2.3' } })

    const onMain = tagged(git(work, 'rev-parse', 'HEAD'))
    expect(onMain.status, onMain.stderr).toBe(0)
    expect(JSON.parse(readFileSync(join(work, 'asked.json'), 'utf8'))).toEqual(['check', 'v1.2.3'])

    // A commit main does not have: a tag put on a branch.
    rmSync(join(work, 'asked.json'))
    git(work, 'checkout', '-q', '-b', 'feature')
    git(work, 'commit', '-q', '--allow-empty', '-m', 'not merged')
    const offMain = tagged(git(work, 'rev-parse', 'HEAD'))
    expect(offMain.status).toBe(1)
    expect(offMain.stdout).toContain('v1.2.3 is not on main')
    expect(existsSync(join(work, 'asked.json'))).toBe(false)
  }, 30_000)

  it('a version npm already has is skipped: nothing is checked, packed or published', () => {
    const skipped = run({ event: 'push', ref: 'refs/tags/v1.2.3', onNpm: true })
    for (const step of [...CHECKS, PUBLISH, DRY_PUBLISH, 'npm ci --ignore-scripts']) expect(skipped.taken, step).not.toContain(step)
    expect(skipped.taken).toContain('Skip a version npm already has')

    // The step itself, with an npm that has 1.2.3 of the MCP server and no other version.
    const script = workflow().jobs.publish.steps.find((s) => s.name === 'Skip a version npm already has').run
    const base = temp('npm-has')
    mkdirSync(join(base, 'apps/mcp'), { recursive: true })
    mkdirSync(join(base, 'bin'))
    writeFileSync(join(base, 'bin/npm'), '#!/bin/sh\necho "$@" >> "$NPM_ASKED"\n[ "$1 $2 $3" = "view @radicaltools/mcp@1.2.3 version" ] && echo 1.2.3 && exit 0\nexit 1\n')
    chmodSync(join(base, 'bin/npm'), 0o755)
    const skip = (version) => {
      writeFileSync(join(base, 'apps/mcp/package.json'), JSON.stringify({ name: '@radicaltools/mcp', version }))
      writeFileSync(join(base, 'github.env'), '')
      writeFileSync(join(base, 'asked.txt'), '')
      const done = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], {
        cwd: base, encoding: 'utf8',
        env: { ...process.env, PATH: `${join(base, 'bin')}${delimiter}${process.env.PATH}`, PACKAGE: 'mcp', GITHUB_ENV: join(base, 'github.env'), NPM_ASKED: join(base, 'asked.txt') },
      })
      expect(done.status, done.stderr).toBe(0)
      return { env: readFileSync(join(base, 'github.env'), 'utf8').trim().split('\n'), asked: readFileSync(join(base, 'asked.txt'), 'utf8').trim(), said: done.stdout }
    }

    const has = skip('1.2.3')
    expect(has.asked).toBe('view @radicaltools/mcp@1.2.3 version')
    expect(has.env).toEqual(['VERSION=1.2.3', 'PUBLISHED=true'])
    expect(has.said).toContain('@radicaltools/mcp@1.2.3 is on npm already')

    const hasNot = skip('1.2.4')
    expect(hasNot.asked).toBe('view @radicaltools/mcp@1.2.4 version')
    expect(hasNot.env).toEqual(['VERSION=1.2.4'])
  })
})
