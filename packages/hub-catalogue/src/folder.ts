// ─── A Hub in a folder ───────────────────────────────────────────────────────
//
// A Hub is static files (ADR One Hub address, read live): a folder served at
// the Hub's address, with the packs and their list under hub/v2/ in it. This
// checks such a folder's packs as the build of our own catalogue does and
// writes the list, for radical hub build.

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { HUB_DIR, HUB_INDEX_FILE, type HubConceptSummary, type HubRadicalDoc } from '@radical/common/hubFormat'
import { buildIndex, validateCatalogue, type CatalogueEntry } from './catalogue'
import { NOTHING_TRIGGERED, boundImportProblems } from './packCheck'

export interface HubFolderCheck {
  entries: CatalogueEntry[]
  /** What keeps the folder from being a Hub, each with its file. */
  problems: string[]
  /** What the owner may want to know, each with its file. */
  notes: string[]
}

/** Where the packs of the Hub in `folder` are. */
export const packsOf = (folder: string): string => join(folder, ...HUB_DIR.split('/'))

function packFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) => e.isDirectory() ? packFiles(join(dir, e.name)) : e.isFile() && e.name.endsWith('.radical') ? [join(dir, e.name)] : [])
}

/** Reads and checks the packs of the Hub in `folder`. */
export function checkHubFolder(folder: string): HubFolderCheck {
  const dir = packsOf(folder)
  const entries: CatalogueEntry[] = []
  const problems: string[] = []
  const notes: string[] = []
  for (const path of existsSync(dir) ? packFiles(dir) : []) {
    const file = relative(dir, path).split('\\').join('/')
    try {
      const doc = JSON.parse(readFileSync(path, 'utf8')) as HubRadicalDoc
      const wrong = validateCatalogue([{ file, doc }]).filter((p) => !p.includes('hubRefs → unknown'))
      problems.push(...wrong)
      if (!wrong.length && doc.hub.category === 'concern') {
        // A pack for a system no shop is like may still be right.
        for (const p of boundImportProblems(doc)) (p === NOTHING_TRIGGERED ? notes : problems).push(`${file}: ${p}`)
      }
      entries.push({ file, doc })
    } catch (error) {
      problems.push(`${file}: ${error instanceof SyntaxError ? 'does not parse' : 'is no pack'}: ${(error as Error).message}`)
    }
  }
  // Between the packs: one id twice, a reference to none of them.
  if (!problems.length) problems.push(...validateCatalogue(entries))
  if (!entries.length && !problems.length) problems.push(`no .radical file under ${HUB_DIR}/`)
  return { entries, problems, notes }
}

/** Writes the list of `entries`, which makes the folder a Hub. */
export function writeHubIndex(folder: string, entries: CatalogueEntry[]): HubConceptSummary[] {
  const index = buildIndex(entries)
  writeFileSync(join(packsOf(folder), HUB_INDEX_FILE), JSON.stringify(index) + '\n')
  return index
}
