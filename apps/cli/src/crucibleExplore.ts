// ─── radical crucible init --explore: the settings found, not guessed ────────
//
// Reads the repository's root package.json, its lockfile and its Vite and
// Playwright configs, and writes from them the "explore" settings of an
// exploratory round and the "runners" of radical harden. Nothing runs and
// nothing is asked: the same files give the same settings, and what is not
// found is said, for the user (or the agent) to fill in.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CRUCIBLE_ROUNDS, MODEL_FOLDER } from '@radical/node-files/repositoryLayout'

export interface ExploreServer { cwd: string; command: string[] }

export interface ExploreSettings {
  rounds: string
  brief?: string
  known: string[]
  model?: string
  build: string[][]
  copy: Record<string, string>
  serve: ExploreServer[]
  ports: number
  rules: string[]
}

export interface Runner {
  files: string
  cwd: string
  command: string[]
  build?: string[][]
  repeat?: string[]
}

export interface FoundSettings {
  explore: ExploreSettings
  runners: Runner[]
  /** What each setting was found from, one line each. */
  found: string[]
  /** What could not be found, for the user to fill in. */
  missing: string[]
  /** What was set but is worth a look: not wrong, only not certain. */
  notes: string[]
}

const BRIEFS = ['docs/EXPLORATORY-TESTING.md', 'EXPLORATORY-TESTING.md', 'README.md']
const KNOWN = ['docs/IMPROVEMENTS.md', 'docs/KNOWN-ISSUES.md', 'KNOWN-ISSUES.md']
const CONFIG_EXTENSIONS = ['ts', 'mts', 'js', 'mjs', 'cjs']

/** The first of `names` that is a file of the repository. */
const firstFile = (root: string, names: string[]) => names.find((n) => existsSync(join(root, n)))

/** The text of a config, e.g. vite.config.*, in the repository's root. */
function configText(root: string, base: string): { file: string; text: string } | undefined {
  const file = firstFile(root, CONFIG_EXTENSIONS.map((e) => `${base}.${e}`))
  return file ? { file, text: readFileSync(join(root, file), 'utf8') } : undefined
}

/** A string option written literally in a config: `name: 'value'`. */
function literal(text: string, name: string): string | undefined {
  return new RegExp(`\\b${name}\\s*:\\s*['"\`]([^'"\`]+)['"\`]`).exec(text)?.[1]
}

/** A path from the root, without ./ and with a trailing slash. */
const folder = (path: string) => `${path.replace(/^\.\//, '').replace(/\/+$/, '')}/`

/** The package manager the lockfile names (npm without one). */
function packageManager(root: string): string {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return 'pnpm'
  if (existsSync(join(root, 'yarn.lock'))) return 'yarn'
  return 'npm'
}

/** The explore settings and runners the repository's files give. */
export function findExploreSettings(root: string): FoundSettings {
  let pkg: { scripts?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> } = {}
  try { pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) } catch { /* none: nothing to build or serve */ }
  const scripts = pkg.scripts ?? {}
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  const pm = packageManager(root)
  const found: string[] = []
  const missing: string[] = []
  const notes: string[] = []

  // The build: the build script, once a round.
  const build = scripts.build ? [[pm, 'run', 'build']] : []
  if (build.length) found.push(`build: the build script (${pm} run build)`)
  else notes.push('build: no build script, so a round builds nothing; add the commands to explore.build if the product needs building')

  // The server: Vite's preview of a copy of the build, Next's start, or the
  // start script on PORT; the copy keeps a rebuild during the round away.
  const copy: Record<string, string> = {}
  const serve: ExploreServer[] = []
  const vite = configText(root, 'vite.config')
  if ('vite' in deps && build.length) {
    const outDir = (vite && literal(vite.text, 'outDir')) ?? 'dist'
    copy.app = outDir.replace(/^\.\//, '').replace(/\/+$/, '')
    serve.push({ cwd: '.', command: ['npx', 'vite', 'preview', '--port', '{port}', '--strictPort', '--outDir', '{build}/app'] })
    found.push(`serve: vite preview of a copy of ${copy.app}${vite ? ` (outDir of ${vite.file})` : ' (Vite\'s default outDir)'}`)
  } else if ('next' in deps) {
    serve.push({ cwd: '.', command: ['npx', 'next', 'start', '-p', '{port}'] })
    found.push('serve: next start on the run\'s port (from the repository\'s .next)')
  } else if (scripts.start) {
    serve.push({ cwd: '.', command: ['env', 'PORT={port}', pm, 'run', 'start'] })
    found.push(`serve: the start script with PORT set to the run's port (${pm} run start)`)
    notes.push('serve: check that the start script listens on PORT')
  } else {
    missing.push('serve: no Vite, Next or start script; add the command that serves the product on {port} to explore.serve, or leave it empty for a library or a CLI')
  }

  // What the agents read: the brief, what is known already, the model.
  const brief = firstFile(root, BRIEFS)
  if (brief) found.push(`brief: ${brief}`)
  else missing.push(`brief: no ${BRIEFS.join(' or ')}; write how to tell that something is wrong and how to drive the product, and name it in explore.brief`)
  const known = KNOWN.filter((k) => existsSync(join(root, k)))
  if (known.length) found.push(`known: ${known.join(', ')}`)
  const model = existsSync(join(root, MODEL_FOLDER)) ? MODEL_FOLDER : undefined
  if (model) found.push(`model: ${model}`)

  const rules = [
    'Do not change the repository: write scripts, screenshots and notes only in your run\'s folder.',
    ...(model ? [`Do not edit ${model}: copy it into your run's folder first.`] : []),
  ]

  // radical harden's runners: Playwright for its test folder, Jest for the
  // rest (Vitest needs none: it is harden's default).
  const runners: Runner[] = []
  const playwright = configText(root, 'playwright.config')
  if ('@playwright/test' in deps) {
    const testDir = playwright && literal(playwright.text, 'testDir')
    if (testDir) {
      const command = ['npx', 'playwright', 'test', '{file}', '-g', '{name}', '--reporter', 'line']
      // A web server on a fixed port cannot run twice side by side.
      const repeat = /\bwebServer\b/.test(playwright.text)
        ? ['npx', 'playwright', 'test', '{file}', '-g', '{name}', '--repeat-each', '{runs}', '--workers', '{runs}', '--reporter', 'line']
        : undefined
      runners.push({ files: folder(testDir), cwd: '.', command, ...(build.length ? { build } : {}), ...(repeat ? { repeat } : {}) })
      found.push(`runner: Playwright for ${folder(testDir)} (testDir of ${playwright.file})`)
    } else {
      missing.push(`runner: Playwright without a literal testDir${playwright ? ` in ${playwright.file}` : ''}; add a runner whose "files" is its test folder`)
    }
  }
  if ('jest' in deps && !('vitest' in deps)) {
    runners.push({ files: '', cwd: '.', command: ['npx', 'jest', '{file}', '-t', '{name}'] })
    found.push('runner: Jest for every other test')
  }

  return {
    explore: { rounds: CRUCIBLE_ROUNDS, ...(brief ? { brief } : {}), known, ...(model ? { model } : {}), build, copy, serve, ports: 4500, rules },
    runners, found, missing, notes,
  }
}
