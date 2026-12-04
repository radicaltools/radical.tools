/// <reference types="node" />
// ─── Crucible: the findings folder ───────────────────────────────────────────

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { findingFromMarkdown, findingToMarkdown, type Finding } from './findings'

export * from './findings'

/** The findings in `dir`, by id; none when it does not exist. */
export function readFindings(dir: string): Finding[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /^F-\d+\.md$/.test(f))
    .sort()
    .map((f) => findingFromMarkdown(readFileSync(join(dir, f), 'utf8')))
}

/** Writes the finding as `<dir>/<id>.md`; returns the file's path. */
export function writeFinding(dir: string, finding: Finding): string {
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${finding.id}.md`)
  writeFileSync(file, findingToMarkdown(finding))
  return file
}

/** The settings file Crucible reads, from the repository's root, and the one
 *  of the old layout. */
const SETTINGS = ['.radical/crucible/crucible.json', 'crucible.json']

/** The findings of the project the tests run in: the findings folder of the
 *  first Crucible settings found from `from` up (its "findings", else the
 *  layout's own folder); none when there are no settings. */
export function projectFindings(from: string = process.cwd()): Finding[] {
  let dir = resolve(from)
  for (;;) {
    for (const settings of SETTINGS) {
      const file = join(dir, settings)
      if (!existsSync(file)) continue
      let named: unknown
      try { named = (JSON.parse(readFileSync(file, 'utf8')) as { findings?: unknown }).findings } catch { named = undefined }
      const folder = typeof named === 'string' ? named : settings === SETTINGS[0] ? '.radical/crucible/findings' : 'crucible/findings'
      return readFindings(resolve(dir, folder))
    }
    const up = dirname(dir)
    if (up === dir) return []
    dir = up
  }
}
