// A model read from a GitHub repository (ADR Studio reads a model from GitHub in the browser): its files,
// and what the Inspector reads beside a model, taken from the repository and from the artifacts of its CI
// runs. Read-only: nothing here writes, and the token is the person's own, kept in this browser as an AI
// key is and sent to GitHub only.
import { create } from 'zustand'
import { parseCheckConfig, type Measurement } from '@radical/common/check'
import { parseRepositoryFile } from '@radical/common/repositoryMapping'
import { type CiRuns, LimitReached, NotFound, TokenNeeded, ciResultFiles, ciRunsKey, createGitHub, findCiRuns, readCiResults, readLatestMeasurements, readRepositoryModel, type GitHub } from '@radical/ci-reader'

export const GITHUB_TOKEN_KEY = 'radical-github-token'

type MinimalStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const browserStorage = (): MinimalStorage | null => { try { return window.localStorage } catch { return null } }

/** The token the person gave for GitHub. Null when none is kept. */
export function githubToken(storage: MinimalStorage | null = browserStorage()): string | null {
  try { return storage?.getItem(GITHUB_TOKEN_KEY)?.trim() || null } catch { return null }
}

/** Keeps the token in this browser, or with nothing forgets it. */
export function keepGithubToken(token: string | null, storage: MinimalStorage | null = browserStorage()): void {
  try {
    if (token?.trim()) storage?.setItem(GITHUB_TOKEN_KEY, token.trim())
    else storage?.removeItem(GITHUB_TOKEN_KEY)
  } catch { /* Storage refused: the token lasts until the page closes. */ }
  client = null
}

// One reader for a token: it keeps GitHub's answers, so a question asked again costs nothing.
let client: { token: string | null; gh: GitHub } | null = null
function reader(): GitHub {
  const token = githubToken()
  if (!client || client.token !== token) client = { token, gh: createGitHub({ token: token ?? undefined }) }
  return client.gh
}

/** Why GitHub did not give what was asked, as a person reads it. */
export function githubProblem(error: unknown): string {
  if (error instanceof LimitReached) return `GitHub's limit of requests is used up until ${new Date(error.resetAt).toLocaleTimeString()}. A token lifts it.`
  if (error instanceof NotFound) return error.message
  if (error instanceof TokenNeeded) return githubToken() ? 'GitHub refused the token: it may have expired, or may not reach this repository.' : 'GitHub asks for a token to read this.'
  return error instanceof Error ? error.message : String(error)
}

interface Read { branch: string; folder: string; config: string | null; reviews: string | null; beside: string[]; version: string; shas: Record<string, string>; files: Record<string, string> }
/** What was last read of each repository's model, for the files beside it. */
const models = new Map<string, Read>()
const keyOf = (repo: string, ref?: string): string => (ref ? `${repo}@${ref}` : repo)
const recent = new Map<string, { at: number; files: Record<string, string> }>()
const JUST_READ_MS = 30_000

/** The files of the model a repository keeps (paths in its folder). Throws when the repository is not
 *  there or keeps no model, saying which. */
/** A model being read from GitHub now: how many of its files are read. `inForm` when the Open step that
 *  asked for it shows the progress itself. */
export const useGithubReading = create<{ reading: { repo: string; read: number; of: number; inForm: boolean } | null }>(() => ({ reading: null }))

export async function readGithubModel(repo: string, ref?: string, { inForm = false, again = false }: { inForm?: boolean; again?: boolean } = {}): Promise<Record<string, string>> {
  // Read a moment ago (to see that it is there, before it was listed): not asked twice.
  const just = recent.get(keyOf(repo, ref))
  recent.delete(keyOf(repo, ref))
  if (just && Date.now() - just.at < JUST_READ_MS) return just.files
  // Read again: what was read before, in this page, is asked for only where it changed, and nothing is
  // shown of a reading that asks for no file.
  const before = again ? models.get(keyOf(repo, ref)) : undefined
  if (!before) useGithubReading.setState({ reading: { repo, read: 0, of: 0, inForm } })
  let shownAt = 0
  let model: Awaited<ReturnType<typeof readRepositoryModel>>
  try {
    model = await readRepositoryModel(reader(), repo, ref, (read, of) => {
      // Said a few times a second: a large model is hundreds of files.
      if (of === 0 || (read < of && Date.now() - shownAt < 120)) return
      shownAt = Date.now()
      useGithubReading.setState({ reading: { repo, read, of, inForm } })
    }, before)
  } finally {
    useGithubReading.setState({ reading: null })
  }
  if (!model) throw new NotFound(`The repository ${repo} keeps no Radical model (no .radical/model folder).`)
  models.set(keyOf(repo, ref), { branch: model.branch, folder: model.folder, config: model.files['check.json'] ?? null, reviews: model.files['reviews.json'] ?? null, beside: model.beside, version: model.version, shas: model.shas, files: model.files })
  recent.set(keyOf(repo, ref), { at: Date.now(), files: model.files })
  return model.files
}

export interface CheckFiles { results: string | null; measurements: string | null; ciFetch: string | null; config: string | null; reviews: string | null; repository: string | null }

interface Beside { at: number; files: CheckFiles; runs: string; reading: Promise<CheckFiles> | null }
const beside = new Map<string, Beside>()
/** How long what is beside a model is taken as read: the Inspector asks every few seconds. */
const AGAIN_MS = 60_000
const AGAIN_UNSIGNED_MS = 10 * 60_000

/** What radical check keeps beside a folder's model, for a model on GitHub: check.json and reviews.json of
 *  the model, the repository's .radical/radical.json and, with a token, the test results and measurements
 *  in the artifacts of the CI runs that stand for the head of the branch. Null until the model was read. */
export async function readGithubCheckFiles(repo: string, ref?: string): Promise<CheckFiles | null> {
  const key = keyOf(repo, ref)
  const model = models.get(key)
  if (!model) return null
  const gh = reader()
  const had = beside.get(key)
  if (had?.reading) return had.reading
  if (had && Date.now() - had.at < (gh.hasToken ? AGAIN_MS : AGAIN_UNSIGNED_MS)) return had.files
  const earlier: CheckFiles = had?.files ?? { results: null, measurements: null, ciFetch: null, config: model.config, reviews: model.reviews, repository: null }
  const reading = (async (): Promise<CheckFiles> => {
    let files: CheckFiles = { ...earlier, config: model.config }
    let runsKey = had?.runs ?? ''
    try {
      // Only what the repository lists is asked for: a file that is not there is not looked for.
      const kept = (path: string): Promise<string | null> => (model.beside.includes(path) ? gh.file(repo, model.branch, path) : Promise.resolve(null))
      const [repository, reviews] = await Promise.all([kept('.radical/radical.json'), kept('.radical/reviews.json')])
      files = { ...files, repository, reviews: reviews ?? model.reviews }
      // The artifacts of a run are given to a signed-in reader only.
      if (gh.hasToken) {
        const runs: CiRuns | null = await findCiRuns(gh, repo, model.branch, artifactNames(repository, model.config))
        if (!runs) files = { ...files, results: null, measurements: null }
        else if (ciRunsKey(runs) !== runsKey) {
          files = { ...files, ...ciResultFiles(runs, await readCiResults(gh, repo, runs), new Date(), await latestMeasurements(gh, repo, model.branch, repository)) }
          runsKey = ciRunsKey(runs)
        }
      }
    } catch (error) {
      // What was read before stays; the next reading tries again.
      console.warn('[github] the files beside the model could not be read:', githubProblem(error))
    }
    beside.set(key, { at: Date.now(), files, runs: runsKey, reading: null })
    return files
  })()
  beside.set(key, { at: had?.at ?? 0, files: earlier, runs: had?.runs ?? '', reading })
  return reading
}

/** What a night measured and its history, as radical.json names their artifacts; none when they cannot be read. */
async function latestMeasurements(gh: GitHub, repo: string, branch: string, repository: string | null): Promise<{ measurements: Measurement[]; baseline: Measurement[] }> {
  try {
    const ci = repository ? parseRepositoryFile(repository).ci : undefined
    const [measurements, baseline] = await Promise.all([readLatestMeasurements(gh, repo, branch, ci?.measurements ?? []), readLatestMeasurements(gh, repo, branch, ci?.baseline ?? [])])
    return { measurements, baseline }
  } catch (error) {
    console.warn('[github] the latest measurements could not be read:', githubProblem(error))
    return { measurements: [], baseline: [] }
  }
}

/** The artifacts that hold the repository's test reports, as radical.json or check.json name them. */
function artifactNames(repository: string | null, config: string | null): string[] | undefined {
  try { const named = repository ? parseRepositoryFile(repository).ci?.artifacts : undefined; if (named?.length) return named } catch { /* Not a mapping: check.json may say. */ }
  try { return config ? parseCheckConfig(config).ci?.artifacts : undefined } catch { return undefined }
}

/** Reads a model again from GitHub, asking only for the files that changed since this page read them.
 *  Says whether the model is another now, and how many files were asked for; the reading that follows
 *  (the document's load) takes what was read here. */
export async function refreshGithubModel(repo: string, ref?: string): Promise<{ changed: boolean; files: number }> {
  const key = keyOf(repo, ref)
  const before = models.get(key)
  recent.delete(key)
  await readGithubModel(repo, ref, { again: true })
  const now = models.get(key)!
  const changed = !before || before.version !== now.version
  const files = before ? Object.keys(now.shas).filter((path) => before.shas[path] !== now.shas[path]).length + Object.keys(before.shas).filter((path) => !(path in now.shas)).length : Object.keys(now.shas).length
  // The files beside the model are of the new version too: read at the Inspector's next look.
  const had = beside.get(key)
  if (changed && had) beside.set(key, { ...had, at: 0 })
  if (!changed) recent.delete(key)
  return { changed, files }
}

/** What was read of a repository is forgotten: the next reading asks GitHub again. */
export function forgetGithubRepository(repo: string, ref?: string): void {
  models.delete(keyOf(repo, ref))
  recent.delete(keyOf(repo, ref))
  beside.delete(keyOf(repo, ref))
}
