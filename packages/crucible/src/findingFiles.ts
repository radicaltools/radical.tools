/// <reference types="node" />
// ─── Crucible: the findings folder ───────────────────────────────────────────

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { CRUCIBLE_SETTINGS, FINDING_FILE, findingFromMarkdown, findingToMarkdown, findingsFolderOf, type Finding } from './findings'
import { CRUCIBLE_SUITES } from './suiteSpec'

export * from './findings'

/** The findings in `dir`, by id; none when it does not exist. */
export function readFindings(dir: string): Finding[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => FINDING_FILE.test(f))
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

/** The findings of the project the tests run in: the findings folder of the
 *  first Crucible settings found from `from` up (its "findings", else the
 *  layout's own folder); none when there are no settings. */
export function projectFindings(from: string = process.cwd()): Finding[] {
  let dir = resolve(from)
  for (;;) {
    for (const settings of CRUCIBLE_SETTINGS) {
      const file = join(dir, settings)
      if (!existsSync(file)) continue
      let text: string | null
      try { text = readFileSync(file, 'utf8') } catch { text = null }
      return readFindings(resolve(dir, findingsFolderOf(text, settings !== CRUCIBLE_SETTINGS[0])))
    }
    const up = dirname(dir)
    if (up === dir) return []
    dir = up
  }
}

/** The text of suite `name`'s spec: .radical/crucible/suites/<name>.json of
 *  the first repository found from `from` up that has it; throws, saying
 *  where it looked, when none has. */
export function projectSuiteSpec(name: string, from: string = process.cwd()): string {
  let dir = resolve(from)
  for (;;) {
    const file = join(dir, CRUCIBLE_SUITES, `${name}.json`)
    if (existsSync(file)) return readFileSync(file, 'utf8')
    const up = dirname(dir)
    if (up === dir) throw new Error(`No ${CRUCIBLE_SUITES}/${name}.json from ${resolve(from)} up.`)
    dir = up
  }
}
