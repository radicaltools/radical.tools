// Where Radical keeps its files in a repository (ADR Radical in one .radical
// folder): one .radical/ at the repository's root holds the model
// (.radical/model), the repository's sensors (.radical/sensors/) and
// Radical Crucible (.radical/crucible/): its plan, findings and rounds.
// The old layout is still read: a model folder at the root (architecture/),
// radical.sensors.json and crucible.json there.

import { readFile, readdir, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { trimEndOf } from '@radical/common/text'
import { MD_MANIFEST_FILE } from '@radical/common/formats/mdFolder'
import { MODEL_FOLDER, OLD_MODEL_FOLDER, RADICAL_DIR, modelFolderCandidates, startsEmpty } from '@radical/common/modelFolders'
import { REPOSITORY_FILE, elementPaths, parseRepositoryFile, type MappedElement, type RepositoryFile } from '@radical/common/repositoryMapping'

/** The folder of everything Radical keeps in a repository, the model
 *  folder in it, and the model folder of the old layout. */
export { RADICAL_DIR, MODEL_FOLDER, OLD_MODEL_FOLDER }
/** The repository's sensors (their scripts beside them), and where the old
 *  layout had them. */
export const SENSORS_FILE = `${RADICAL_DIR}/sensors/sensors.json`
export const OLD_SENSORS_FILE = 'radical.sensors.json'
/** Crucible's plan, and where the old layout had it. */
export const CRUCIBLE_FILE = `${RADICAL_DIR}/crucible/crucible.json`
export const OLD_CRUCIBLE_FILE = 'crucible.json'
/** Crucible's findings (in git) and rounds (out of git), by layout. */
export const CRUCIBLE_FINDINGS = `${RADICAL_DIR}/crucible/findings`
export const CRUCIBLE_ROUNDS = `${RADICAL_DIR}/crucible/rounds`
export const OLD_CRUCIBLE_FINDINGS = 'crucible/findings'
export const OLD_CRUCIBLE_ROUNDS = '.crucible/rounds'
/** The reviews of manual fitness functions (in git), from the repository's
 *  root; the model folder's reviews.json is where they were before. */
export const REVIEWS_FILE = `${RADICAL_DIR}/reviews.json`
export const OLD_REVIEWS_FILE = `${MODEL_FOLDER}/reviews.json`

/** The model's state out of git, and where the old layout had it. */
export const MODEL_STATE = `${MODEL_FOLDER}/.state`
export const OLD_MODEL_STATE = `${OLD_MODEL_FOLDER}/.radical`

const isFile = (path: string): Promise<boolean> => stat(path).then((s) => s.isFile(), () => false)
const exists = (path: string): Promise<boolean> => stat(path).then(() => true, () => false)
const isModel = (folder: string): Promise<boolean> => isFile(join(folder, MD_MANIFEST_FILE))

/** The folders from `from` up to the repository's root (the nearest with a
 *  .git), or up to the file system's root outside a repository. A model
 *  checked out at .radical/model has a .git of its own and belongs to the
 *  repository around it (ADR One system model across repositories). */
async function upwards(from: string): Promise<string[]> {
  const dirs: string[] = []
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    dirs.push(dir)
    const checkout = basename(dir) === 'model' && basename(dirname(dir)) === RADICAL_DIR
    if ((!checkout && await exists(join(dir, '.git'))) || dirname(dir) === dir) return dirs
  }
}

/** The repository's root above `from`, or null outside a repository. */
export async function repositoryRoot(from: string): Promise<string | null> {
  const top = (await upwards(from)).at(-1)!
  return await exists(join(top, '.git')) ? top : null
}

/** The model folder to use when none is named: the working directory when
 *  it is one; else .radical/model, found from it up to the
 *  repository's root; else architecture/ there (the old layout). Null when
 *  there is none. */
export async function findModelFolder(cwd: string): Promise<string | null> {
  if (await isModel(cwd)) return resolve(cwd)
  const dirs = await upwards(cwd)
  for (const dir of dirs) if (await isModel(join(dir, MODEL_FOLDER))) return join(dir, MODEL_FOLDER)
  const old = join(dirs.at(-1)!, OLD_MODEL_FOLDER)
  return await isModel(old) ? old : null
}

/** The model a folder picked to open holds (modelFolderCandidates): the
 *  folder itself when it is one, else the .radical/model of a repository
 *  picked (an open dialog hides .radical/) or of the .radical/ folder
 *  itself, else its architecture/ (the old layout); the folder itself when
 *  it is empty, for a new model. Null for a folder of other files: no
 *  model is started beside a repository's code. */
export async function repositoryModel(picked: string): Promise<string | null> {
  for (const candidate of modelFolderCandidates(basename(resolve(picked)))) {
    const folder = candidate ? join(picked, candidate) : picked
    if (await isModel(folder)) return folder
  }
  return startsEmpty(await readdir(picked).catch(() => [])) ? picked : null
}

/** A file of the repository in .radical/ (`file`) or where the old layout
 *  had it (`oldFile`), found from `from` up to the repository's root; null
 *  when neither is there. */
export async function findRepositoryFile(from: string, file: string, oldFile: string): Promise<{ path: string; root: string; old: boolean } | null> {
  for (const dir of await upwards(from)) {
    if (await isFile(join(dir, file))) return { path: join(dir, file), root: dir, old: false }
    if (await isFile(join(dir, oldFile))) return { path: join(dir, oldFile), root: dir, old: true }
  }
  return null
}

/** The folder a repository file's paths are relative to: the repository's
 *  root (the folder .radical/ is in) for one under .radical/, else the
 *  file's own folder. */
export function repositoryFileRoot(file: string): string {
  for (let dir = dirname(resolve(file)); dirname(dir) !== dir; dir = dirname(dir)) {
    if (basename(dir) === RADICAL_DIR) return dirname(dir)
  }
  return dirname(resolve(file))
}

/** The parts of the old layout a repository still has, from its root: what
 *  radical setup moves into .radical/. */
export async function oldLayout(root: string): Promise<string[]> {
  const found: string[] = []
  if (!(await isModel(join(root, MODEL_FOLDER))) && await isModel(join(root, OLD_MODEL_FOLDER))) found.push(OLD_MODEL_FOLDER)
  for (const [file, newer] of [[OLD_SENSORS_FILE, SENSORS_FILE], [OLD_CRUCIBLE_FILE, CRUCIBLE_FILE]]) {
    if (await isFile(join(root, file)) && !(await exists(join(root, newer)))) found.push(file)
  }
  if (await exists(join(root, OLD_CRUCIBLE_FINDINGS)) && !(await exists(join(root, CRUCIBLE_FINDINGS)))) found.push(OLD_CRUCIBLE_FINDINGS)
  // Out of git, so left behind when a pull moved the rest: Crucible's rounds
  // (their numbers go on) and the model's state.
  if (await exists(join(root, OLD_CRUCIBLE_ROUNDS)) && !(await exists(join(root, CRUCIBLE_ROUNDS)))) found.push(OLD_CRUCIBLE_ROUNDS)
  if (await isFile(join(root, OLD_REVIEWS_FILE)) && !(await exists(join(root, REVIEWS_FILE)))) found.push(OLD_REVIEWS_FILE)
  if (!found.includes(OLD_MODEL_FOLDER) && await exists(join(root, OLD_MODEL_STATE)) && !(await isModel(join(root, OLD_MODEL_FOLDER)))
    && await isModel(join(root, MODEL_FOLDER)) && !(await exists(join(root, MODEL_STATE)))) found.push(OLD_MODEL_STATE)
  return found
}

/** The repository's mapping of the model's elements to its code (ADR The
 *  repository maps the model to its code). */
export { REPOSITORY_FILE, elementPaths, type MappedElement }

/** The root whose .radical/radical.json maps the model in `folder`: the
 *  repository's, else the folder .radical/ is in (for .radical/model),
 *  else the model folder's parent. */
export async function mappingRoot(folder: string): Promise<string> {
  const at = resolve(folder)
  return await repositoryRoot(at) ?? (basename(dirname(at)) === RADICAL_DIR ? dirname(dirname(at)) : dirname(at))
}

/** The repository's .radical/radical.json for the model in `folder`: the
 *  one its readers find (from the folder up to the repository's root), else
 *  where a new one goes (in mappingRoot's .radical/); with the root its paths
 *  are from. Every writer of the file, the CLI's, the MCP server's and
 *  Studio's, writes this one. */
export async function repositoryFileOf(folder: string): Promise<{ file: string; root: string }> {
  const found = await findRepositoryFile(folder, REPOSITORY_FILE, REPOSITORY_FILE)
  if (found) return { file: found.path, root: repositoryFileRoot(found.path) }
  const root = await mappingRoot(folder)
  return { file: join(root, REPOSITORY_FILE), root }
}

/** The repository's .radical/radical.json, found from `from` up to the
 *  repository's root: the file, the root its paths are from, what it maps
 *  and the tests it binds; null without one. Throws, naming the file, when it does not read. */
export async function readRepositoryMapping(from: string): Promise<({ file: string; root: string } & RepositoryFile) | null> {
  const found = await findRepositoryFile(from, REPOSITORY_FILE, REPOSITORY_FILE)
  if (!found) return null
  return { file: found.path, root: repositoryFileRoot(found.path), ...parseRepositoryFile(await readFile(found.path, 'utf8'), found.path) }
}

/** A path from the repository's root in a text: segments joined by "/", at
 *  least one, no URL, no ~, no glob or placeholder. */
const CODE_PATH = /(?<![\w.\/~:@<{*-])(\.?[\w@-][\w.@-]*(?:\/[\w.@-]+)+)\/?/g

/** Folders of what a build or a run makes, not of the repository's code. */
const MADE = new Set(['out', 'dist', 'node_modules', 'coverage', '.state'])

/** By element, the paths from the repository's root its description names
 *  that the repository does not have: a path counts when its first folder is
 *  one the repository has at its root (apps/…, packages/…), so a path from
 *  elsewhere (.state/…, dist/…) is left alone, as are a placeholder
 *  (F-NNNN.md), what a build makes (out/, dist/) and a need, which keeps
 *  what was said as it was said. */
export async function missingCodePaths(root: string, nodes: Array<{ id: string; type?: string; description?: unknown }>): Promise<Record<string, string[]>> {
  const top = new Set((await readdir(root, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && e.name !== 'node_modules').map((e) => e.name))
  const missing: Record<string, string[]> = {}
  for (const node of nodes) {
    if (typeof node.description !== 'string' || node.type === 'need') continue
    const gone = new Set<string>()
    for (const match of node.description.matchAll(CODE_PATH)) {
      const path = trimEndOf(match[1], /\./)
      const parts = path.split('/')
      if (!top.has(parts[0]) || parts.some((p) => MADE.has(p) || /N{3,}|X{3,}/.test(p)) || await exists(join(root, path))) continue
      gone.add(path)
    }
    if (gone.size) missing[node.id] = [...gone]
  }
  return missing
}
