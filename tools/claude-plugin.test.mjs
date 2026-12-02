import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadWorkflows } from './ci/workflows.mjs'

const dirs = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

/** The job claude-plugin of npm-publish.yml. */
function job() {
  const found = loadWorkflows().find(({ name }) => name === 'npm-publish.yml')?.doc.jobs['claude-plugin']
  if (!found) throw new Error('npm-publish.yml has no job claude-plugin.')
  return found
}

describe('the branch claude-plugin', () => {
  it('holds the plugin folder alone, one commit for each release that changes it', () => {
    const { env, steps } = job()
    const script = steps.find((step) => step.name === 'Commit the plugin folder to its branch').run
    const base = mkdtempSync(join(tmpdir(), 'radical-plugin-branch-'))
    dirs.push(base)
    const [remote, work] = [join(base, 'remote.git'), join(base, 'work')]
    const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    git(base, 'init', '-q', '--bare', remote)
    git(base, 'init', '-q', work)
    git(work, 'config', 'user.name', 'test')
    git(work, 'config', 'user.email', 'test@example.com')
    git(work, 'remote', 'add', 'origin', pathToFileURL(remote).href)

    const release = (version) => {
      mkdirSync(join(work, env.FOLDER), { recursive: true })
      writeFileSync(join(work, env.FOLDER, 'README.md'), `radical-tools ${version}\n`)
      git(work, 'add', '-A')
      git(work, 'commit', '-q', '--allow-empty', '-m', version)
    }
    const publish = (version) => {
      const run = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], { cwd: work, encoding: 'utf8', env: { ...process.env, ...env, VERSION: version } })
      expect(run.status, run.stderr).toBe(0)
    }
    const commits = () => git(remote, 'log', '--format=%s', env.BRANCH).split('\n')

    writeFileSync(join(work, 'other.txt'), 'not the plugin\n')
    release('0.3.0')
    publish('0.3.0')
    expect(git(remote, 'ls-tree', '-r', '--name-only', env.BRANCH)).toBe('README.md')
    expect(commits()).toEqual(['radical-tools 0.3.0'])

    // Run again, nothing changed.
    publish('0.3.0')
    expect(commits()).toEqual(['radical-tools 0.3.0'])

    release('0.3.1')
    publish('0.3.1')
    expect(commits()).toEqual(['radical-tools 0.3.1', 'radical-tools 0.3.0'])
    expect(git(remote, 'show', `${env.BRANCH}:README.md`)).toBe('radical-tools 0.3.1')
  }, 30_000)

  it('waits for npm and leaves out a pre-release', () => {
    const { needs, if: condition } = job()
    expect(needs).toBe('publish')
    expect(condition).toContain("!contains(github.ref_name, '-')")
    expect(condition).toContain('!inputs.dry-run')
  })
})
