// The model a GitHub repository keeps: where its folder is, and its files, read in the browser. With a
// token the files are asked many in one request; without one, each from raw.githubusercontent.com,
// which costs none of the limit of requests.
import type { GitHub } from './github'

/** The repository, or what was asked of it, is not there (or is private, and no token opens it). */
export class NotFound extends Error {}

export interface RepositoryModel {
  repo: string
  /** The branch the model was read from. */
  branch: string
  /** The folder of the model in the repository (.radical/model). */
  folder: string
  /** The version of that folder: it changes when any file of the model does. */
  version: string
  private: boolean
  /** The files of the model, by their paths in its folder. */
  files: Record<string, string>
  /** What else the repository keeps under .radical, beside the model: its paths (radical.json, reviews.json). */
  beside: string[]
  /** The version of each file read, by its path in the folder: a file whose version is the same need not be read again. */
  shas: Record<string, string>
  /** How many files were asked of GitHub for this reading. */
  asked: number
}

/** What was read of a model before: a file whose version has not changed is taken from here. */
export interface ReadBefore { shas: Record<string, string>; files: Record<string, string> }

interface Entry { path: string; type: string; sha: string; size?: number }

/** Where a repository may keep its model, the first that holds a manifest. */
const FOLDERS = ['.radical/model', 'architecture']
const MANIFEST = 'radical.md'
// What Studio keeps beside the model on a person's machine is not the model.
const LEFT_OUT = /^(\.state|\.cache|\.radical)\//
const AT_ONCE = 60
const BYTES_AT_ONCE = 1_200_000
const SINGLY = 150_000
const TOGETHER = 6
// Without a token every file is a request of its own to raw.githubusercontent.com: more of them at a time.
const TOGETHER_UNSIGNED = 12

/** How far a reading of a model's files is: how many of them were read. */
export type Progress = (read: number, of: number) => void

/** The files of `folder` in `tree`, by their paths in the folder. */
export async function readFolderFiles(gh: GitHub, repo: string, ref: string, folder: string, tree: Entry[], onProgress?: Progress, before?: ReadBefore): Promise<{ files: Record<string, string>; shas: Record<string, string>; asked: number }> {
  const prefix = `${folder}/`
  const listed = tree.filter((e) => e.type === 'blob' && e.path.startsWith(prefix) && !LEFT_OUT.test(e.path.slice(prefix.length)))
  const files: Record<string, string> = {}
  // What was read before, and has not changed since, is not asked for again.
  const same = (e: Entry): boolean => { const path = e.path.slice(prefix.length); return !!before && before.shas[path] === e.sha && path in before.files }
  for (const e of listed.filter(same)) files[e.path.slice(prefix.length)] = before!.files[e.path.slice(prefix.length)]
  const wanted = listed.filter((e) => !same(e))
  let read = 0
  const done = (count: number): void => { read += count; onProgress?.(read, wanted.length) }
  onProgress?.(0, wanted.length)
  const one = async (entry: Entry, counted = true) => { const text = await gh.file(repo, ref, entry.path); if (text !== null) files[entry.path.slice(prefix.length)] = text; if (counted) done(1) }
  let work: (() => Promise<void>)[]
  if (!gh.hasToken) work = wanted.map((entry) => () => one(entry))
  else {
    const [owner, name] = repo.split('/')
    const small = wanted.filter((e) => (e.size ?? 0) <= SINGLY && /^[0-9a-f]{40,64}$/.test(e.sha))
    const batches: Entry[][] = []
    let bytes = 0
    for (const entry of small) {
      const last = batches[batches.length - 1]
      if (!last || last.length >= AT_ONCE || bytes + (entry.size ?? 0) > BYTES_AT_ONCE) { batches.push([entry]); bytes = entry.size ?? 0 } else { last.push(entry); bytes += entry.size ?? 0 }
    }
    const many = async (batch: Entry[]) => {
      const query = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${batch.map((e, n) => `f${n}:object(oid:"${e.sha}"){... on Blob{text isTruncated}}`).join(' ')}}}`
      const { repository } = await gh.graphql<{ repository: Record<string, { text?: string | null; isTruncated?: boolean } | null> }>(query, { owner, name })
      await Promise.all(batch.map(async (entry, n) => {
        const blob = repository[`f${n}`]
        // Cut short, or not given as text: asked for on its own.
        if (typeof blob?.text === 'string' && !blob.isTruncated) files[entry.path.slice(prefix.length)] = blob.text
        else await one(entry, false)
      }))
      done(batch.length)
    }
    work = [...batches.map((batch) => () => many(batch)), ...wanted.filter((e) => !small.includes(e)).map((entry) => () => one(entry))]
  }
  const together = gh.hasToken ? TOGETHER : TOGETHER_UNSIGNED
  for (let i = 0; i < work.length; i += together) await Promise.all(work.slice(i, i + together).map((run) => run()))
  return { files, shas: Object.fromEntries(listed.map((e) => [e.path.slice(prefix.length), e.sha])), asked: wanted.length }
}

/** What a repository is called, and the files GitHub lists on a branch of it. */
export async function readRepositoryTree(gh: GitHub, repo: string, ref?: string): Promise<{ branch: string; private: boolean; tree: Entry[]; folder: string | null; version: string | null }> {
  const info = await gh.api<{ default_branch: string; private: boolean }>(`repos/${repo}`)
  if (!info) throw new NotFound(`GitHub has no repository ${repo}, or it is private and needs a token.`)
  const branch = ref ?? info.default_branch
  const listed = await gh.api<{ tree: Entry[]; truncated?: boolean }>(`repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`)
  if (!listed) throw new NotFound(`The repository ${repo} has no branch ${branch}.`)
  if (listed.truncated) {
    // A very large repository: GitHub cuts the list short, so each place a model may be in is listed on its own.
    const under = async (path: string, deep: boolean): Promise<{ sha: string; tree: Entry[]; truncated?: boolean } | null> => {
      const part = await gh.api<{ sha: string; tree: Entry[]; truncated?: boolean }>(`repos/${repo}/git/trees/${encodeURIComponent(`${branch}:${path}`)}${deep ? '?recursive=1' : ''}`)
      return part && { ...part, tree: part.tree.map((e) => ({ ...e, path: `${path}/${e.path}` })) }
    }
    for (const folder of FOLDERS) {
      const model = await under(folder, true)
      if (!model?.tree.some((e) => e.type === 'blob' && e.path === `${folder}/${MANIFEST}`)) continue
      if (model.truncated) throw new Error(`The model of ${repo} has more files than GitHub lists at once.`)
      const beside = folder.startsWith('.radical/') ? (await under('.radical', false))?.tree.filter((e) => e.type === 'blob') ?? [] : []
      return { branch, private: info.private, tree: [...model.tree, ...beside], folder, version: model.sha }
    }
    return { branch, private: info.private, tree: [], folder: null, version: null }
  }
  const folder = FOLDERS.find((f) => listed.tree.some((e) => e.type === 'blob' && e.path === `${f}/${MANIFEST}`)) ?? null
  return { branch, private: info.private, tree: listed.tree, folder, version: folder ? listed.tree.find((e) => e.type === 'tree' && e.path === folder)?.sha ?? null : null }
}

/** The model of a repository, as it is on `ref` (its default branch when none is named). Null when the
 *  repository keeps no model. */
export async function readRepositoryModel(gh: GitHub, repo: string, ref?: string, onProgress?: Progress, before?: ReadBefore): Promise<RepositoryModel | null> {
  const { branch, private: closed, tree, folder, version } = await readRepositoryTree(gh, repo, ref)
  if (!folder) return null
  const beside = tree.filter((e) => e.type === 'blob' && e.path.startsWith('.radical/') && !e.path.startsWith(`${folder}/`) && !/^\.radical\/[^/]+\//.test(e.path)).map((e) => e.path)
  return { repo, branch, folder, version: version ?? '', private: closed, ...(await readFolderFiles(gh, repo, branch, folder, tree, onProgress, before)), beside }
}

/** `owner/name` out of what a person types or pastes: that, or an address on GitHub. Null for anything else. */
export function repoOfInput(text: string): string | null {
  const found = text.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '').replace(/\.git$/i, '').match(/^([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9._-]+)(?:[/?#].*)?$/)
  return found && found[2] !== '.' && found[2] !== '..' ? `${found[1]}/${found[2]}` : null
}
