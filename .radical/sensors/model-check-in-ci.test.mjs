// The sensor model-check-in-ci (fitness function Model in step with code,
// ADRs Repo keeps its own model and Model checked in CI): the repository as
// it is, and the same facts with each thing the decisions ask for taken away.
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MODEL, facts, measure } from './model-check-in-ci.mjs'

const ROOT = join(import.meta.dirname, '../..')
const SENSOR = '.radical/sensors/model-check-in-ci.mjs'

/** The repository's facts with a change made to a copy of them. */
function broken(change) {
  const copy = structuredClone(facts())
  change(copy, copy.ci.jobs.architecture)
  return measure(copy)
}
const checkStep = (job) => job.steps.find((s) => s.run?.startsWith('npm run check:architecture'))

describe('sensor model-check-in-ci', () => {
  it('as the sensor, passes the repository: its model is in git and ci.yml runs radical check on it against the run\'s reports, gated', () => {
    const metricsOut = join(mkdtempSync(join(tmpdir(), 'model-check-in-ci-')), 'out.json')
    const context = JSON.stringify({ element: { id: 'sys', label: 'radical.tools', type: 'system', paths: ['.'] }, metricsOut })
    const run = spawnSync(process.execPath, [SENSOR, '--context', context], { cwd: ROOT, encoding: 'utf8' })
    expect([run.status, run.stderr]).toEqual([0, ''])
    expect(run.stdout).toMatch(/^Model checked in CI: \d+ model files in git, 1 step of the job Architecture model runs radical check, 2 of 2 report artifacts read before it, the gate needs the job\.$/m)
    const metrics = JSON.parse(readFileSync(metricsOut, 'utf8'))
    expect(metrics).toMatchObject({ format: 'radical-metrics', version: 1, source: 'model-check-in-ci' })
    const values = Object.fromEntries(metrics.measurements.map((m) => [m.metric, m.value]))
    expect(values).toMatchObject({ 'ci.model-check.steps': 1, 'ci.model-check.reports': 2, 'ci.model-check.gated': 1, 'ci.model-check.problems': 0 })
    expect(values['ci.model-check.model.files']).toBeGreaterThan(100)
  })

  it('Repo keeps its own model: finds a model that is not in git, a .state/ that is, and an MCP server on another folder', () => {
    expect(measure(facts()).problems).toEqual([])
    expect(broken((f) => { f.tracked = [] }).problems).toEqual([`the model in ${MODEL} is not in git`])
    expect(broken((f) => { f.modelIgnored = true }).problems).toEqual([`git ignores the elements of ${MODEL}`])
    expect(broken((f) => { f.tracked.push(`${MODEL}/.state/test-results.json`) }).problems).toEqual([`${MODEL}/.state/ is not kept out of git`])
    expect(broken((f) => { f.stateIgnored = false }).problems).toEqual([`${MODEL}/.state/ is not kept out of git`])
    expect(broken((f) => { f.manifest = '# Notes\n' }).problems).toEqual([`${MODEL}/radical.md is no Markdown-folder manifest`])
    expect(broken((f) => { f.checkConfig = undefined }).problems).toEqual([`${MODEL}/check.json holds no rules`])
    expect(broken((f) => { f.mcp.mcpServers['radical-architecture'].args = ['apps/mcp/dist/index.js', '--folder', 'architecture'] }).problems).toEqual([`.mcp.json registers no MCP server radical-architecture on ${MODEL}`])
    expect(broken((f) => { f.mcp = undefined }).problems).toHaveLength(1)
  })

  it('Model checked in CI: finds a workflow without the job or its check, and a script that checks something else', () => {
    const none = broken((f) => { delete f.ci.jobs.architecture })
    expect(none).toMatchObject({ steps: 0, reports: 0, gated: 1 })
    expect(none.problems).toContain('ci.yml has no job architecture named "Architecture model"')
    expect(none.problems).toContain('the job Architecture model has no step that runs npm run check:architecture')
    expect(broken((f, job) => { checkStep(job).run = 'echo checked' })).toMatchObject({ steps: 0, problems: expect.arrayContaining(['the job Architecture model has no step that runs npm run check:architecture']) })
    expect(broken((f) => { delete f.ci.on.pull_request }).problems).toEqual(['ci.yml does not run on pull requests'])
    expect(broken((f) => { f.scripts['check:architecture'] = 'node apps/cli/dist/index.js check --report reports' }).problems).toEqual(['npm run check:architecture does not build the CLI of this tree first'])
    expect(broken((f) => { f.scripts['check:architecture'] = 'npm run build -w @radicaltools/cli && node apps/cli/dist/index.js check samples/model --report reports' }).problems).toEqual(['npm run check:architecture does not run radical check on the repository\'s own model'])
    expect(broken((f) => { f.scripts['check:architecture'] = 'npm run build -w @radicaltools/cli && node apps/cli/dist/index.js check --trigger pull-request' }).problems).toEqual(['npm run check:architecture does not read the test reports (--report reports)'])
  })

  it('finds a check that does not read the reports of the same run', () => {
    const artifact = (job, name) => job.steps.find((s) => s.with?.name === name)
    expect(broken((f, job) => { job.needs = ['test'] }).problems).toEqual(['the job Architecture model does not wait for the jobs test and e2e'])
    expect(broken((f, job) => { job.steps.splice(job.steps.indexOf(artifact(job, 'test-reports')), 1) })).toMatchObject({ reports: 1, problems: ['the job Architecture model does not read the artifact test-reports into reports before the check'] })
    expect(broken((f, job) => { artifact(job, 'e2e-report').if = "${{ needs.e2e.result == 'success' }}" })).toMatchObject({ reports: 1, problems: ['the job Architecture model does not read the e2e report whenever the suite ran'] })
    expect(broken((f, job) => { job.steps.push(job.steps.splice(job.steps.indexOf(artifact(job, 'test-reports')), 1)[0]) }).problems).toEqual(['the job Architecture model does not read the artifact test-reports into reports before the check'])
    expect(broken((f) => { f.ci.jobs.test.steps = f.ci.jobs.test.steps.filter((s) => s.with?.name !== 'test-reports') }).problems).toEqual(['the job test does not keep reports/ as the artifact test-reports'])
    expect(broken((f, job) => { checkStep(job).run = 'npm run check:architecture -- --format github' }).problems).toEqual(['the check does not read what the sensors measured (--metrics reports/metrics)'])
  })

  it('finds an error that would not fail the pull request', () => {
    const lets = ['the job Architecture model lets a failed check pass']
    expect(broken((f, job) => { job['continue-on-error'] = true }).problems).toEqual(lets)
    expect(broken((f, job) => { checkStep(job)['continue-on-error'] = true }).problems).toEqual(lets)
    expect(broken((f, job) => { checkStep(job).run += ' || true' }).problems).toEqual(lets)
    expect(broken((f) => { f.scripts['check:architecture'] += ' || true' }).problems).toEqual(['npm run check:architecture lets the check\'s exit code pass'])
    expect(broken((f, job) => { job.if = "${{ needs.e2e.result == 'success' }}" }).problems).toEqual(['the job Architecture model does not run whenever the tests passed'])
    const gate = ['the gate job ci does not need the job Architecture model, or lets it skip']
    expect(broken((f) => { f.ci.jobs.ci.needs = f.ci.jobs.ci.needs.filter((id) => id !== 'architecture') })).toMatchObject({ gated: 0, problems: gate })
    expect(broken((f) => { f.ci.jobs.ci.steps.find((s) => s.env?.MAY_SKIP).env.MAY_SKIP = 'e2e,architecture' })).toMatchObject({ gated: 0, problems: gate })
  })

  it('exits 2 for an element the repository gives no paths', () => {
    const run = spawnSync(process.execPath, [SENSOR, '--context', JSON.stringify({ element: { id: 'nowhere', label: 'Billing API', type: 'container', paths: [] } })], { cwd: ROOT, encoding: 'utf8' })
    expect([run.status, run.stderr.trim()]).toEqual([2, 'no paths for container "Billing API" (nowhere) in .radical/radical.json'])
  })
})
