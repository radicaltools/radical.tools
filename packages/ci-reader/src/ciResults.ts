// The test results of CI for a branch of a GitHub repository, as radical check --from-ci finds them: the
// test reports and measurement files a run kept as artifacts, for the head of the branch or the nearest
// commit before it that CI ran. A pull request's run tests its head, so a commit merged from a pull
// request (a squash merge has no run of its own) stands for that head.
import { METRICS_FORMAT, mergeMeasurements, parseMetricsFile, parseTestReport, serializeMeasurementStore, serializeTestResults, type CiRun, type CiSource, type Measurement, type TestCase } from '@radical/common/check'
import type { GitHub } from './github'
import { unzip } from './zip'

const HISTORY = 50
const PR_LOOKUPS = 20
/** An artifact larger than this is passed over: a browser is no place to unpack it. */
const LARGEST = 40_000_000

interface Artifact { id: number; name: string; expired: boolean; size_in_bytes: number; workflow_run?: { id: number; head_sha: string } }
interface Run { id: number; status: string; html_url: string; updated_at: string; name: string; head_sha: string; pull_requests?: { number: number }[] }

/** The runs of CI that stand for the head of a branch, with where each artifact of theirs is. */
export interface CiRuns {
  source: CiSource
  /** The artifacts of the chosen runs: `<run>/<name>` → its id. */
  artifacts: Record<string, number>
}

/** The runs whose artifacts are still there, by the commit they tested, each with its artifacts (`names` only, when given). */
async function artifactsByCommit(gh: GitHub, repo: string, names: string[] | undefined): Promise<Map<string, Map<number, Artifact[]>>> {
  const found: Artifact[] = []
  for (const name of names?.length ? names : [undefined]) {
    // Every artifact of the latest runs: a few pages, newest first.
    for (let page = 1; page <= (name ? 1 : 3); page++) {
      const artifacts = (await gh.api<{ artifacts: Artifact[] }>(`repos/${repo}/actions/artifacts?per_page=100${name ? `&name=${encodeURIComponent(name)}` : ''}&page=${page}`))?.artifacts ?? []
      found.push(...artifacts)
      if (artifacts.length < 100) break
    }
  }
  const byCommit = new Map<string, Map<number, Artifact[]>>()
  for (const a of found) {
    if (a.expired || !a.workflow_run || a.size_in_bytes > LARGEST) continue
    const runs = byCommit.get(a.workflow_run.head_sha) ?? new Map<number, Artifact[]>()
    // A run kept again under one name: the newest listed first is taken.
    if (!runs.get(a.workflow_run.id)?.some((x) => x.name === a.name)) runs.set(a.workflow_run.id, [...(runs.get(a.workflow_run.id) ?? []), a])
    byCommit.set(a.workflow_run.head_sha, runs)
  }
  return byCommit
}

/** The runs whose reports stand for the head of `branch`: those of the nearest commit in its history that a
 *  completed run tested, or whose pull request's head one did. For each artifact, the latest completed run
 *  that kept it. Null when no run of the last commits kept an artifact. */
export async function findCiRuns(gh: GitHub, repo: string, branch: string, names?: string[]): Promise<CiRuns | null> {
  const history = ((await gh.api<{ sha: string }[]>(`repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=${HISTORY}`)) ?? []).map((c) => c.sha)
  const byCommit = await artifactsByCommit(gh, repo, names)
  if (!byCommit.size) return null
  let lookups = 0
  for (const [behind, commit] of history.entries()) {
    const candidates: { sha: string; pr?: number }[] = byCommit.has(commit) ? [{ sha: commit }] : []
    if (lookups++ < PR_LOOKUPS) {
      const pulls = (await gh.api<{ number: number; merge_commit_sha: string | null; head: { sha: string } }[]>(`repos/${repo}/commits/${commit}/pulls`).catch(() => null)) ?? []
      for (const pr of pulls) if (pr.merge_commit_sha === commit && byCommit.has(pr.head.sha)) candidates.push({ sha: pr.head.sha, pr: pr.number })
    }
    const runs: (CiRun & { kept: Artifact[] })[] = []
    for (const { sha, pr } of candidates) {
      for (const [id, kept] of byCommit.get(sha)!) {
        const run = await gh.api<Run>(`repos/${repo}/actions/runs/${id}`)
        if (!run || run.status !== 'completed') continue
        const number = pr ?? run.pull_requests?.[0]?.number
        runs.push({ id, url: run.html_url, sha, ranAt: run.updated_at, workflow: run.name, ...(number ? { pr: number } : {}), artifacts: kept.map((a) => a.name).sort(), kept })
      }
    }
    if (!runs.length) continue
    // Each artifact from the latest run that kept it.
    runs.sort((a, b) => Date.parse(b.ranAt) - Date.parse(a.ranAt))
    const taken = new Set<string>()
    const chosen: CiRun[] = []
    const artifacts: Record<string, number> = {}
    for (const { kept, ...run } of runs) {
      const mine = run.artifacts.filter((name) => !taken.has(name))
      if (!mine.length) continue
      for (const name of mine) { taken.add(name); artifacts[`${run.id}/${name}`] = kept.find((a) => a.name === name)!.id }
      chosen.push({ ...run, artifacts: mine })
    }
    return { source: { provider: 'github', commit, behind, runs: chosen.sort((a, b) => a.id - b.id) }, artifacts }
  }
  return null
}

/** The same runs and artifacts: what was read of them need not be read again. */
export const ciRunsKey = (runs: CiRuns | null): string => (runs ? `${runs.source.commit} ${runs.source.runs.map((r) => `${r.id}:${r.artifacts.join(',')}`).join(' ')}` : '')

/** The measurements of a radical-metrics/1 file, or null for another file. */
function metricsIn(text: string, file: string): Measurement[] | null {
  if (!text.includes(METRICS_FORMAT)) return null
  try {
    return (JSON.parse(text) as { format?: unknown })?.format === METRICS_FORMAT ? parseMetricsFile(text, file) : null
  } catch {
    return null
  }
}

export interface CiResults {
  cases: TestCase[]
  /** The report files the cases were read from. */
  reports: string[]
  measurements: Measurement[]
}

/** The test reports and the radical-metrics/1 files in the artifacts of `runs`, each measurement with the
 *  run and the commit in its context; a file that is neither is passed over. It needs a token. */
export async function readCiResults(gh: GitHub, repo: string, runs: CiRuns): Promise<CiResults> {
  const cases: TestCase[] = []
  const reports: string[] = []
  const measurements: Measurement[] = []
  for (const run of runs.source.runs) {
    for (const artifact of run.artifacts) {
      const files = await unzip(await gh.bytes(`repos/${repo}/actions/artifacts/${runs.artifacts[`${run.id}/${artifact}`]}/zip`), (name) => /\.(json|xml)$/i.test(name))
      for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
        const measured = metricsIn(file.text, file.name)
        if (measured) {
          measurements.push(...measured.map((m) => ({ ...m, context: { ...m.context, 'ci.run': String(run.id), 'ci.commit': runs.source.commit } })))
          continue
        }
        let read: TestCase[]
        try { read = parseTestReport(file.text, file.name) } catch { continue }
        if (!read.length) continue
        cases.push(...read)
        reports.push(`run ${run.id} ${artifact}/${file.name}`)
      }
    }
  }
  return { cases, reports, measurements }
}

/** The measurements of the latest completed run on a commit of `branch` that kept the artifacts `names`
 *  (a night's run, whatever commit the test results are of). It needs a token. */
export async function readLatestMeasurements(gh: GitHub, repo: string, branch: string, names: string[]): Promise<Measurement[]> {
  if (!names.length) return []
  const history = new Set(((await gh.api<{ sha: string }[]>(`repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=${HISTORY}`)) ?? []).map((c) => c.sha))
  const measurements: Measurement[] = []
  for (const name of names) {
    for (const a of (await gh.api<{ artifacts: Artifact[] }>(`repos/${repo}/actions/artifacts?per_page=20&name=${encodeURIComponent(name)}&page=1`))?.artifacts ?? []) {
      if (a.name !== name || a.expired || a.size_in_bytes > LARGEST || !a.workflow_run || !history.has(a.workflow_run.head_sha)) continue
      const { id, head_sha } = a.workflow_run
      if ((await gh.api<Run>(`repos/${repo}/actions/runs/${id}`))?.status !== 'completed') continue
      for (const file of await unzip(await gh.bytes(`repos/${repo}/actions/artifacts/${a.id}/zip`), (n) => /\.json$/i.test(n))) {
        measurements.push(...(metricsIn(file.text, file.name) ?? []).map((m) => ({ ...m, context: { ...m.context, 'ci.run': String(id), 'ci.commit': head_sha } })))
      }
      break
    }
  }
  return measurements
}

/** What the Inspector reads beside a model, written as radical check --from-ci writes it: the test results
 *  (.state/test-results.json) and the measurements (.state/measurements.json). Null for what the runs did not hold. */
export function ciResultFiles(runs: CiRuns, read: CiResults, readAt = new Date(), latest: { measurements: Measurement[]; baseline: Measurement[] } = { measurements: [], baseline: [] }): { results: string | null; measurements: string | null } {
  return {
    results: read.reports.length ? serializeTestResults(read.cases, read.reports, readAt, { commit: runs.source.commit, ci: { ...runs.source, measurements: read.measurements.length } }) : null,
    measurements: read.measurements.length || latest.measurements.length ? serializeMeasurementStore(mergeMeasurements(read.measurements, latest.measurements), latest.baseline) : null,
  }
}
