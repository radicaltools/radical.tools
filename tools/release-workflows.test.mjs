// What a pushed tag v<version> starts: release.yml builds the desktop
// installers and drafts a GitHub Release, vscode-publish.yml publishes the
// VS Code extension. The workflows are read as YAML and checked without
// running them on GitHub; their conditions are evaluated for the refs that
// matter, and the step that refuses a tag is run here as the job runs it.
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import yaml from 'js-yaml'
import { loadWorkflows } from './ci/workflows.mjs'

const ROOT = join(import.meta.dirname, '..')
const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'))

function workflow(name) {
  const found = loadWorkflows(ROOT).find((w) => w.name === name)
  if (!found) throw new Error(`.github/workflows/${name} is not there.`)
  return found
}

const runs = (job) => job.steps.map((step) => (typeof step.run === 'string' ? step.run.trim() : ''))
/** The place of the first step of `job` that runs `command`. */
function stepAt(job, command) {
  const at = runs(job).findIndex((run) => run.includes(command))
  expect(at, `a step that runs "${command}"`).toBeGreaterThanOrEqual(0)
  return at
}

/** A GitHub Actions condition (`if:`), evaluated for a run on `ref`. Only
 *  what these workflows use: startsWith, contains, !, &&, github.ref,
 *  github.ref_name and inputs. */
function holds(condition, ref, inputs = {}) {
  const expression = String(condition).replace(/^\$\{\{\s*/, '').replace(/\s*\}\}$/, '')
  expect(expression).toMatch(/^[\w\s.,'()!&|/-]+$/)
  const github = { ref, ref_name: ref.replace(/^refs\/(heads|tags)\//, '') }
  const startsWith = (text, start) => String(text).toLowerCase().startsWith(String(start).toLowerCase())
  const contains = (text, part) => String(text).toLowerCase().includes(String(part).toLowerCase())
  return !!new Function('github', 'inputs', 'startsWith', 'contains', `return (${expression})`)(github, inputs, startsWith, contains)
}

const RELEASE_TAG = 'refs/tags/v1.2.3'
const PRE_RELEASE_TAG = 'refs/tags/v1.0.0-rc.1'
const BRANCH = 'refs/heads/main'

describe('a pushed tag v<version>: the desktop installers', () => {
  const { doc } = workflow('release.yml')
  const { verify, build, release } = doc.jobs

  it('is refused when it is not the version of apps/studio/package.json; else the type-check and the tests run', () => {
    expect(doc.on.push.tags).toEqual(['v*'])
    stepAt(verify, 'npm run typecheck')
    stepAt(verify, 'npm test')

    const check = verify.steps.find((step) => step.name === 'Tag matches the product version')
    expect(holds(check.if, RELEASE_TAG)).toBe(true)
    expect(holds(check.if, BRANCH)).toBe(false)
    // The step, as the job runs it, on this repository.
    const version = json('apps/studio/package.json').version
    const pushed = (tag) => spawnSync('bash', ['-e', '-o', 'pipefail', '-c', check.run], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, GITHUB_REF_NAME: tag } })
    const same = pushed(`v${version}`)
    expect(same.status, same.stderr).toBe(0)
    const other = pushed('v0.0.1')
    expect(other.status).toBe(1)
    expect(other.stderr).toContain(`apps/studio/package.json carries ${version}, not 0.0.1.`)
    // Nothing is built or released for a tag that was refused.
    expect([build.needs].flat()).toEqual(['verify'])
    expect([release.needs].flat()).toEqual(['build'])
  })

  it('builds unsigned installers for macOS (.dmg), Windows (.exe) and Linux (.AppImage)', () => {
    expect(build.strategy.matrix.os).toEqual(['macos-latest', 'windows-latest', 'ubuntu-latest'])
    expect(build['runs-on']).toBe('${{ matrix.os }}')
    const dist = build.steps[stepAt(build, 'npm run dist')]
    // Unsigned: electron-builder is told not to look for a certificate.
    expect(dist.env.CSC_IDENTITY_AUTO_DISCOVERY).toBe(false)
    // npm run dist is electron-builder on Studio, which publishes nothing itself.
    expect(json('package.json').scripts.dist).toBe('npm run dist -w radical-model')
    expect(json('apps/studio/package.json').name).toBe('radical-model')
    expect(json('apps/studio/package.json').scripts.dist).toMatch(/electron-builder --publish never$/)
    const builder = yaml.load(readFileSync(join(ROOT, 'apps/studio/electron-builder.yml'), 'utf8'))
    expect(builder.mac.target.map((t) => t.target)).toEqual(['dmg'])
    expect(builder.win.target.map((t) => t.target)).toEqual(['nsis']) // an .exe installer
    expect(builder.linux.target.map((t) => t.target)).toEqual(['AppImage'])
    // Each runner hands on its installers, and fails when it made none.
    const upload = build.steps.find((step) => /^actions\/upload-artifact@/.test(step.uses ?? ''))
    expect(upload.with.path.trim().split(/\s+/)).toEqual(['apps/studio/dist/*.dmg', 'apps/studio/dist/*.exe', 'apps/studio/dist/*.AppImage'])
    expect(upload.with['if-no-files-found']).toBe('error')
    expect(upload.with.name).toBe('installers-${{ runner.os }}')
  })

  it('drafts a GitHub Release that holds the installers, for a tag only', () => {
    expect(holds(release.if, RELEASE_TAG)).toBe(true)
    expect(holds(release.if, BRANCH)).toBe(false)
    expect(holds(release.if, 'refs/pull/7/merge')).toBe(false)
    expect(release.permissions).toEqual({ contents: 'write' })
    const download = release.steps.find((step) => /^actions\/download-artifact@/.test(step.uses ?? ''))
    expect(download.with).toMatchObject({ pattern: 'installers-*', path: 'installers', 'merge-multiple': true })
    const create = release.steps[stepAt(release, 'gh release create')]
    expect(release.steps.indexOf(download)).toBeLessThan(release.steps.indexOf(create))
    expect(create.run).toContain('gh release create "$GITHUB_REF_NAME" installers/*')
    // A draft: the maintainer publishes it.
    expect(create.run).toMatch(/--draft\b/)
  })
})

describe('a pushed tag v<version>: the VS Code extension', () => {
  const { doc, text } = workflow('vscode-publish.yml')
  const job = doc.jobs.publish

  it('is published for a release tag, not for a pre-release tag', () => {
    expect(doc.on.push.tags).toEqual(['v*'])
    expect(Object.keys(doc.jobs)).toEqual(['publish'])
    expect(holds(job.if, RELEASE_TAG)).toBe(true)
    expect(holds(job.if, PRE_RELEASE_TAG)).toBe(false)
    const publish = job.steps[stepAt(job, 'npx vsce publish')]
    expect(holds(publish.if, RELEASE_TAG)).toBe(true)
    // A manual run with dry_run packages without publishing.
    expect(holds(job.if, BRANCH, { dry_run: true })).toBe(true)
    expect(holds(publish.if, BRANCH, { dry_run: true })).toBe(false)
  })

  it('is type-checked, tested, bundled with Studio\'s web build, packaged as a VSIX that is kept, then published', () => {
    const order = [
      stepAt(job, 'npm run typecheck'),
      stepAt(job, 'npm test'),
      stepAt(job, 'npm run build:web'),
      stepAt(job, 'npm run bundle-webview'),
      stepAt(job, 'npm run compile'),
      stepAt(job, 'npx vsce package'),
      job.steps.findIndex((step) => /^actions\/upload-artifact@/.test(step.uses ?? '')),
      stepAt(job, 'npx vsce publish'),
    ]
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(new Set(order).size).toBe(order.length)
    expect(order.every((at) => at >= 0)).toBe(true)

    // The web build is Studio's, and bundle-webview copies it into the
    // extension's webview folder, which the VSIX takes.
    expect(json('package.json').scripts['build:web']).toBe('npm run build:web -w radical-model')
    const extension = json('apps/vscode/package.json')
    const bundle = job.steps[order[3]]
    expect(bundle['working-directory']).toBe('apps/vscode')
    for (const part of [/radical-model\/package\.json/, /\bout\W+renderer\b/, /cpSync\(src,\s*'webview'/]) expect(extension.scripts['bundle-webview']).toMatch(part)
    for (const step of [job.steps[order[5]], job.steps[order[7]]]) expect(step['working-directory']).toBe('apps/vscode')
    // The VSIX kept as the run's artifact is the one published.
    expect(job.steps[order[6]].with.path).toBe('apps/vscode/*.vsix')
    expect(job.steps[order[7]].run).toContain('--packagePath ./*.vsix')
  })

  it('is published through Trusted Publishing: the job\'s OIDC token, no stored token', () => {
    const publish = job.steps[stepAt(job, 'npx vsce publish')]
    expect(publish.run).toMatch(/\bvsce publish --oidc\b/)
    expect({ ...doc.permissions, ...job.permissions }['id-token']).toBe('write')
    // --oidc is vsce 4's.
    expect(json('apps/vscode/package.json').devDependencies['@vscode/vsce']).toMatch(/^\^?4\./)
    // No secret, and no token handed to vsce.
    expect(text).not.toMatch(/\bsecrets\./)
    expect(text).not.toMatch(/VSCE_PAT|--pat\b|-p\s+\$/)
    for (const step of job.steps) expect(Object.keys(step.env ?? {}), step.name).toEqual([])
    expect(job.env ?? {}).toEqual({})
    expect(doc.env ?? {}).toEqual({})
  })
})
