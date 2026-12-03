import { describe, expect, it } from 'vitest'
import { parseMeasurementStore, parseTestResults } from '@radical/common/check'
import { ciResultFiles, ciRunsKey, findCiRuns, readCiResults, readLatestMeasurements } from '../src/ciResults'
import { createGitHub } from '../src/github'
import { fakeGitHub } from './fake'
import { zip } from './zip'

const artifact = (id: number, name: string, run: number, sha: string, more: Record<string, unknown> = {}) => ({ id, name, expired: false, size_in_bytes: 1000, workflow_run: { id: run, head_sha: sha }, ...more })
const run = (id: number, sha: string, updated: string, more: Record<string, unknown> = {}) => ({ id, status: 'completed', html_url: `https://github.com/acme/shop/actions/runs/${id}`, updated_at: updated, name: 'CI', head_sha: sha, ...more })
const VITEST = JSON.stringify({ testResults: [{ name: '/work/shop/tests/pay.test.ts', assertionResults: [
  { ancestorTitles: ['paying'], title: 'pays by card', fullName: 'paying pays by card', status: 'passed' },
  { ancestorTitles: ['paying'], title: 'refuses an expired card', fullName: 'paying refuses an expired card', status: 'failed', failureMessages: ['expected 402'] },
] }] })
const METRICS = JSON.stringify({ format: 'radical-metrics', version: 1, source: 'json', at: '2026-12-02T09:13:19.408Z', measurements: [{ metric: 'tests.failed', value: 1 }] })

describe('the test results of CI for a branch', () => {
  // The head was merged from pull request 7: its own run (a deploy) kept nothing, the pull request's did.
  const routes = {
    'api:repos/acme/shop/commits?sha=main&per_page=50': { json: [{ sha: 'merge' }, { sha: 'older' }] },
    'api:repos/acme/shop/actions/artifacts?per_page=100&name=test-reports&page=1': { json: { artifacts: [artifact(31, 'test-reports', 5, 'pr-head'), artifact(30, 'test-reports', 4, 'older'), artifact(29, 'test-reports', 3, 'pr-head', { expired: true })] } },
    'api:repos/acme/shop/commits/merge/pulls': { json: [{ number: 7, merge_commit_sha: 'merge', head: { sha: 'pr-head' } }] },
    'api:repos/acme/shop/actions/runs/5': { json: run(5, 'pr-head', '2026-12-02T09:13:46Z') },
    'api:repos/acme/shop/actions/artifacts/31/zip': { bytes: zip([{ name: 'vitest.json', text: VITEST }, { name: 'metrics/1.json', text: METRICS }, { name: 'notes.json', text: '{"hello":1}' }]) },
  }

  it('finds the runs that stand for the head of the branch', async () => {
    const { fetch } = fakeGitHub(routes)
    const runs = await findCiRuns(createGitHub({ fetch, token: 'example-token' }), 'acme/shop', 'main', ['test-reports'])
    expect(runs?.source).toEqual({ provider: 'github', commit: 'merge', behind: 0, runs: [{ id: 5, url: 'https://github.com/acme/shop/actions/runs/5', sha: 'pr-head', ranAt: '2026-12-02T09:13:46Z', workflow: 'CI', pr: 7, artifacts: ['test-reports'] }] })
    expect(runs?.artifacts).toEqual({ '5/test-reports': 31 })
    expect(ciRunsKey(runs)).toBe('merge 5:test-reports')
  })

  it('goes back to the nearest commit CI ran, and finds none where no run kept an artifact', async () => {
    const { fetch } = fakeGitHub({
      ...routes,
      'api:repos/acme/shop/commits/merge/pulls': { json: [] },
      'api:repos/acme/shop/actions/runs/4': { json: run(4, 'older', '2026-12-01T10:00:00Z') },
      'api:repos/acme/quiet/commits?sha=main&per_page=50': { json: [{ sha: 'a' }] },
      'api:repos/acme/quiet/actions/artifacts?per_page=100&page=1': { json: { artifacts: [] } },
    })
    const gh = createGitHub({ fetch, token: 'example-token' })
    expect((await findCiRuns(gh, 'acme/shop', 'main', ['test-reports']))?.source).toMatchObject({ commit: 'older', behind: 1, runs: [{ id: 4 }] })
    expect(await findCiRuns(gh, 'acme/quiet', 'main')).toBe(null)
  })

  it('reads the test results and the measurements out of the artifacts', async () => {
    const { fetch } = fakeGitHub(routes)
    const gh = createGitHub({ fetch, token: 'example-token' })
    const runs = (await findCiRuns(gh, 'acme/shop', 'main', ['test-reports']))!
    const read = await readCiResults(gh, 'acme/shop', runs)
    expect(read.reports).toEqual(['run 5 test-reports/vitest.json'])
    expect(read.cases.map((c) => c.status)).toEqual(['passed', 'failed'])
    expect(read.measurements).toHaveLength(1)
    expect(read.measurements[0]).toMatchObject({ metric: 'tests.failed', value: 1, context: { 'ci.run': '5', 'ci.commit': 'merge' } })
    // As radical check --from-ci writes them beside a model, for the Inspector to read.
    const files = ciResultFiles(runs, read, new Date('2026-12-03T10:00:00Z'))
    const results = parseTestResults(files.results!)!
    expect(results).toMatchObject({ readAt: '2026-12-03T10:00:00.000Z', commit: 'merge', ci: { provider: 'github', commit: 'merge', behind: 0, measurements: 1, runs: [{ id: 5, pr: 7 }] } })
    expect(results.cases).toHaveLength(2)
    expect(parseMeasurementStore(files.measurements!)).toHaveLength(1)
    expect(ciResultFiles(runs, { cases: [], reports: [], measurements: [] })).toEqual({ results: null, measurements: null })
  })

  it('reads the last night\'s measurements and their history', async () => {
    const night = 'api:repos/acme/shop/actions/artifacts?per_page=20&name=nightly-reports&page=1'
    const { fetch } = fakeGitHub({
      ...routes,
      [night]: { json: { artifacts: [artifact(50, 'nightly-reports', 9, 'elsewhere'), artifact(49, 'nightly-reports', 8, 'older')] } },
      'api:repos/acme/shop/actions/runs/8': { json: run(8, 'older', '2026-12-03T00:00:00Z') },
      'api:repos/acme/shop/actions/artifacts/49/zip': { bytes: zip([{ name: 'metrics/open.json', text: METRICS }, { name: 'e2e.json', text: VITEST }]) },
    })
    const gh = createGitHub({ fetch, token: 'example-token' })
    const measured = await readLatestMeasurements(gh, 'acme/shop', 'main', ['nightly-reports'])
    expect(measured).toEqual([expect.objectContaining({ metric: 'tests.failed', value: 1, context: { 'ci.run': '8', 'ci.commit': 'older' } })])
    expect(await readLatestMeasurements(gh, 'acme/shop', 'main', [])).toEqual([])
    const runs = (await findCiRuns(gh, 'acme/shop', 'main', ['test-reports']))!
    const files = ciResultFiles(runs, { cases: [], reports: [], measurements: [] }, new Date(), { measurements: measured, baseline: measured })
    expect(JSON.parse(files.measurements!)).toMatchObject({ measurements: [{ value: 1 }], baseline: [{ value: 1 }] })
    expect(files.results).toBe(null)
  })
})
