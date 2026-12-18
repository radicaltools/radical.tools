#!/usr/bin/env node
// ESLint over the repository, for the fitness function "Lint findings held
// down" (ADR Static analysis on every pull request; rules in
// eslint.config.mjs). Writes reports/sarif/eslint.sarif, which the sensor
// eslint (radical sense sarif) measures, and prints the open findings.
//
// The findings the code had when the rules came are recorded by file and
// rule in eslint-suppressions.json: those are suppressed, any more are open.
// When a file loses one, ESLint asks to lower the record:
//   npm run lint -- --prune-suppressions
//
//   npm run lint                every file
//   npm run lint -- --fix       ESLint's own options
//
// Exits as ESLint does: 0 clean, 1 open findings, 2 it could not lint or the
// record is too high.

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = resolve(import.meta.dirname, '../..')
const require = createRequire(import.meta.url)

/** ESLint's JSON results as SARIF 2.1.0: a finding recorded in the
 *  suppressions file is suppressed externally, one disabled by a comment in
 *  the source, with the comment's reason. */
export function toSarif(results, { version, root = ROOT } = {}) {
  const rules = new Set()
  const found = results.flatMap((file) => [...file.messages, ...file.suppressedMessages ?? []].map((m) => {
    const ruleId = m.ruleId ?? (m.fatal ? 'parse-error' : 'eslint')
    rules.add(ruleId)
    return {
      ruleId,
      level: m.severity === 2 ? 'error' : 'warning',
      message: { text: m.message },
      locations: [{ physicalLocation: {
        artifactLocation: { uri: relative(root, file.filePath).split('\\').join('/'), uriBaseId: '%SRCROOT%' },
        region: { startLine: Math.max(1, m.line ?? 1), startColumn: Math.max(1, m.column ?? 1) },
      } }],
      ...(m.suppressions?.length ? { suppressions: m.suppressions.map((s) => ({ kind: s.kind === 'directive' ? 'inSource' : 'external', ...(s.justification ? { justification: s.justification } : {}) })) } : {}),
    }
  }))
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'ESLint', informationUri: 'https://eslint.org', ...(version ? { version } : {}), rules: [...rules].sort().map((id) => ({ id })) } },
      invocations: [{ executionSuccessful: true }],
      results: found,
    }],
  }
}

/** Runs ESLint in `root` with `args`: its exit status, what it said beside
 *  the results, and the results as SARIF (null when it wrote none). */
export function lint({ root = ROOT, args = [] } = {}) {
  const manifest = require.resolve('eslint/package.json')
  const work = mkdtempSync(join(tmpdir(), 'radical-eslint-'))
  try {
    const json = join(work, 'eslint.json')
    const run = spawnSync(process.execPath, [join(dirname(manifest), 'bin/eslint.js'), '.', '--format', 'json', '--output-file', json, ...args], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
    let results = null
    try { results = JSON.parse(readFileSync(json, 'utf8')) } catch { /* ESLint failed before it wrote any: its message says why */ }
    return { code: run.status ?? 2, said: `${run.stdout ?? ''}${run.stderr ?? ''}`.trim(), sarif: results && toSarif(results, { version: require(manifest).version, root }) }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = join(ROOT, 'reports', 'sarif', 'eslint.sarif')
  rmSync(out, { force: true })
  const { code, said, sarif } = lint({ args: process.argv.slice(2) })
  if (sarif) {
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, JSON.stringify(sarif, null, 1))
    const all = sarif.runs[0].results
    const open = all.filter((r) => !r.suppressions?.length)
    for (const r of open) { const at = r.locations[0].physicalLocation; console.log(`${at.artifactLocation.uri}:${at.region.startLine}:${at.region.startColumn}  ${r.ruleId}  ${r.message.text.split('\n')[0]}`) }
    console.log(`ESLint: ${open.length} open finding${open.length === 1 ? '' : 's'}, ${all.length - open.length} recorded or disabled.`)
  }
  if (said) console.error(said.replaceAll('--prune-suppressions`', '--prune-suppressions` (npm run lint -- --prune-suppressions)'))
  process.exit(code)
}
