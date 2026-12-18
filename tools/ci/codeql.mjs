#!/usr/bin/env node
// CodeQL over the repository, for the fitness functions "No open security
// finding" and "No open code quality finding" (ADR Static analysis on every
// pull request): the code that ships and the workflows, with the
// security-and-quality queries. Writes reports/sarif/codeql-<language>.sarif,
// which the sensor codeql (radical sense sarif) measures, and prints the open
// findings. It judges nothing: exits 0 whatever it finds, 2 when it cannot
// analyse.
//
// A finding is accepted in the code, on the line above it:
//   // codeql[js/polynomial-redos] the pattern is the program's own
// CodeQL leaves the reason out of its SARIF, so it is written in here; one
// without a reason is counted by the sensor and fails the check.
//
//   npm run codeql
//   node tools/ci/codeql.mjs --open <dir>   also writes the files without the
//                                           accepted findings there, for
//                                           GitHub's Security tab
//
// CodeQL's CLI is pinned: the one in CODEQL_DIST, the runner's tool cache, or
// its release bundle, downloaded once (about 660 MB, 1.2 GB for macOS) into
// ~/.cache/radical-codeql and checked against its SHA-256. Its licence allows
// its use on open-source code.

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'

const ROOT = resolve(import.meta.dirname, '../..')

export const CODEQL_VERSION = '2.27.7'
/** SHA-256 of the release's bundles (codeql-bundle-<platform>.tar.gz.checksum.txt). */
const BUNDLES = {
  'linux-x64': ['linux64', '3305b7323394d5a0e31b1804bdb6869ecb79417d14b8a7d1ae66e5fdc347ff60'],
  'darwin-x64': ['osx64', '28d9d65c3f477c859927e6c1cc6b52ae9c8939b310876ab130e862634cdff4ad'],
  'darwin-arm64': ['osx64', '28d9d65c3f477c859927e6c1cc6b52ae9c8939b310876ab130e862634cdff4ad'],
  'win32-x64': ['win64', '567208220678647fa65691b3b697beea6d942c3c751bb3719575a36222929c56'],
}

/** The languages analysed, each with its queries; AlertSuppression.ql reads
 *  the codeql[…] comments (the actions pack has none: fix those). */
const LANGUAGES = {
  javascript: ['codeql/javascript-queries:codeql-suites/javascript-security-and-quality.qls', 'codeql/javascript-queries:AlertSuppression.ql'],
  actions: ['codeql/actions-queries:codeql-suites/actions-security-and-quality.qls'],
}

const exeIn = (dir) => join(dir, process.platform === 'win32' ? 'codeql.exe' : 'codeql')

/** The path of the pinned CodeQL CLI, downloaded when missing. */
async function codeql() {
  if (process.env.CODEQL_DIST) return exeIn(process.env.CODEQL_DIST)
  const cached = process.env.RUNNER_TOOL_CACHE && exeIn(join(process.env.RUNNER_TOOL_CACHE, 'CodeQL', CODEQL_VERSION, 'x64', 'codeql'))
  if (cached && existsSync(cached)) return cached
  const home = join(homedir(), '.cache', 'radical-codeql')
  const dir = join(home, CODEQL_VERSION)
  const exe = exeIn(join(dir, 'codeql'))
  if (existsSync(exe)) return exe
  const bundle = BUNDLES[`${process.platform}-${process.arch}`]
  if (!bundle) throw new Error(`no pinned CodeQL ${CODEQL_VERSION} bundle for ${process.platform}-${process.arch}: name an unpacked one in CODEQL_DIST`)
  const [platform, sha256] = bundle
  const name = `codeql-bundle-${platform}.tar.gz`
  console.log(`Downloading CodeQL ${CODEQL_VERSION} (${name}) into ${home}, once…`)
  mkdirSync(home, { recursive: true })
  // Unpacked beside its place and renamed, so a broken download is no CLI.
  const work = mkdtempSync(join(home, 'download-'))
  try {
    const res = await fetch(`https://github.com/github/codeql-action/releases/download/codeql-bundle-v${CODEQL_VERSION}/${name}`)
    if (!res.ok || !res.body) throw new Error(`cannot download ${name}: HTTP ${res.status}`)
    await pipeline(Readable.fromWeb(res.body), createWriteStream(join(work, name)))
    const hash = createHash('sha256')
    await pipeline(createReadStream(join(work, name)), hash)
    const got = hash.digest('hex')
    if (got !== sha256) throw new Error(`${name} has SHA-256 ${got}, not ${sha256}`)
    const tar = spawnSync('tar', ['-xzf', name], { cwd: work, encoding: 'utf8' })
    if (tar.status !== 0) throw new Error(`cannot unpack ${name}: ${tar.stderr}`)
    rmSync(join(work, name))
    if (!existsSync(dir)) renameSync(work, dir)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
  return exe
}

/** Runs the CLI; its output is shown only when it fails. */
const run = (exe, args) => new Promise((done, fail) => {
  const child = spawn(exe, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => { output += d })
  child.on('error', fail)
  child.on('close', (code) => (code === 0 ? done(output) : fail(new Error(`codeql ${args.slice(0, 2).join(' ')} exited with ${code}:\n${output.split('\n').slice(-40).join('\n')}`))))
})

const locationOf = (result) => {
  const at = result.locations?.[0]?.physicalLocation
  return { file: at?.artifactLocation?.uri ?? '', line: at?.region?.startLine ?? 1 }
}

/** The reason in a codeql[…] comment for `rule` on a line of code, or ''. */
export function reasonIn(line, rule) {
  for (const m of (line ?? '').matchAll(/codeql\[([^\]]*)\]([^\n]*)/g)) {
    if (m[1].split(',').some((r) => r.trim() === rule)) return m[2].replace(/\*\/\s*\}?\s*$/, '').replace(/^\s*[:–—-]*\s*/, '').trim()
  }
  return ''
}

/** Writes the reasons of the suppressions into the SARIF (its justification);
 *  `lines` gives a file's lines. */
export function withReasons(sarif, lines) {
  for (const result of sarif.runs.flatMap((r) => r.results ?? [])) {
    const inSource = (result.suppressions ?? []).filter((s) => s.kind === 'inSource')
    if (!inSource.length) continue
    const { file, line } = locationOf(result)
    const reason = reasonIn(lines(file)[line - 2], result.ruleId)
    if (reason) for (const s of inSource) s.justification = reason
  }
  return sarif
}

/** The SARIF with the open findings only: GitHub shows a suppressed finding
 *  as an open alert. */
export const openOnly = (sarif) => ({ ...sarif, runs: sarif.runs.map((r) => ({ ...r, results: (r.results ?? []).filter((x) => !x.suppressions?.length) })) })

export async function analyse({ openTo } = {}) {
  const exe = await codeql()
  const out = join(ROOT, 'reports', 'sarif')
  mkdirSync(out, { recursive: true })
  if (openTo) mkdirSync(openTo, { recursive: true })
  const work = mkdtempSync(join(tmpdir(), 'radical-codeql-'))
  const read = new Map()
  const lines = (file) => {
    if (!read.has(file)) read.set(file, existsSync(join(ROOT, file)) ? readFileSync(join(ROOT, file), 'utf8').split('\n') : [])
    return read.get(file)
  }
  try {
    // The languages side by side; -1 leaves a core to the rest of the machine.
    return await Promise.all(Object.entries(LANGUAGES).map(async ([language, queries]) => {
      const db = join(work, language)
      const file = join(out, `codeql-${language}.sarif`)
      rmSync(file, { force: true })
      await run(exe, ['database', 'create', db, `--language=${language}`, `--source-root=${ROOT}`, `--codescanning-config=${join(ROOT, '.github/codeql/codeql-config.yml')}`, '--threads=-1'])
      await run(exe, ['database', 'analyze', db, ...queries, '--threads=-1', '--format=sarif-latest', `--sarif-category=${language}`, `--output=${file}`])
      const sarif = withReasons(JSON.parse(readFileSync(file, 'utf8')), lines)
      writeFileSync(file, JSON.stringify(sarif, null, 1))
      if (openTo) writeFileSync(join(openTo, `codeql-${language}.sarif`), JSON.stringify(openOnly(sarif), null, 1))
      return { language, results: sarif.runs.flatMap((r) => r.results ?? []) }
    }))
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2)
  const i = args.indexOf('--open')
  try {
    const started = Date.now()
    for (const { language, results } of await analyse({ openTo: i >= 0 ? resolve(args[i + 1]) : undefined })) {
      const open = results.filter((r) => !r.suppressions?.length)
      console.log(`CodeQL ${CODEQL_VERSION}, ${language}: ${open.length} open finding${open.length === 1 ? '' : 's'}, ${results.length - open.length} accepted in the code.`)
      for (const r of open) { const { file, line } = locationOf(r); console.log(`  ${file}:${line}  ${r.ruleId}  ${r.message?.text?.split('\n')[0] ?? ''}`) }
    }
    console.log(`In ${Math.round((Date.now() - started) / 1000)} s. The limits are the model's: npm run check:architecture.`)
  } catch (error) {
    console.error(`codeql: ${error.message}`)
    process.exit(2)
  }
}
