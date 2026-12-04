// ─── Crucible's findings, for Studio ─────────────────────────────────────────
//
// The findings of the repository a model folder is in, as radical fuzz,
// radical explore and radical harden write them: the folder its Crucible
// settings name (.radical/crucible/crucible.json, else the old crucible.json),
// one F-0001.md per finding. Studio's Crucible place reads them whole and
// writes one back, only over the text it read.

import { lstat, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { CRUCIBLE_SETTINGS, FINDING_FILE, findingsFolderOf } from '@radical/crucible/format'
import { findRepositoryFile } from './repositoryLayout'

/** The findings folder of the repository the model folder `root` is in:
 *  where it is and its path from the repository's root; null without
 *  Crucible settings, or for a folder named outside the repository. */
export async function findingsFolder(root: string): Promise<{ dir: string; path: string } | null> {
  const found = await findRepositoryFile(root, CRUCIBLE_SETTINGS[0], CRUCIBLE_SETTINGS[1])
  if (!found) return null
  const text = await readFile(found.path, 'utf-8').catch(() => null)
  const path = findingsFolderOf(text, found.old)
  const dir = resolve(found.root, path)
  const from = relative(found.root, dir)
  if (!from || from.startsWith('..') || from.startsWith(sep) || resolve(from) === from) return null
  return { dir, path: from.split(sep).join('/') }
}

/** The findings of the repository the model folder `root` is in, each
 *  file's text by its id; null without Crucible settings. */
export async function readFindingFiles(root: string): Promise<{ folder: string; files: Record<string, string> } | null> {
  const folder = await findingsFolder(root)
  if (!folder) return null
  const names = await readdir(folder.dir).catch(() => [] as string[])
  const files: Record<string, string> = {}
  for (const name of names.filter((n) => FINDING_FILE.test(n)).sort()) {
    const file = join(folder.dir, name)
    // A symlink could show a file from anywhere.
    if (await lstat(file).then((s) => !s.isFile(), () => true)) continue
    const text = await readFile(file, 'utf-8').catch(() => null)
    if (text !== null) files[name.slice(0, -3)] = text
  }
  return { folder: folder.path, files }
}

/** Writes finding `id`'s file with `content`, only while it holds
 *  `expected` (the text Studio read): else nothing is written and the
 *  text it holds now is returned. */
export async function writeFindingFile(root: string, id: string, content: string, expected: string): Promise<{ written: true } | { written: false; current: string | null }> {
  if (!FINDING_FILE.test(`${id}.md`)) throw new Error(`Not a finding id: ${id}`)
  const folder = await findingsFolder(root)
  if (!folder) throw new Error('The repository keeps no Crucible settings.')
  const file = join(folder.dir, `${id}.md`)
  if (await lstat(file).then((s) => s.isSymbolicLink(), () => false)) throw new Error(`symlink: ${folder.path}/${id}.md`)
  const current = await readFile(file, 'utf-8').catch(() => null)
  if (current !== expected) return { written: false, current }
  await writeFile(file, content, 'utf-8')
  return { written: true }
}
