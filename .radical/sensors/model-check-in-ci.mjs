#!/usr/bin/env node
// Sensor model-check-in-ci (.radical/sensors/sensors.json), for the fitness
// function Model in step with code (ADRs Repo keeps its own model and Model
// checked in CI): the repository keeps its architecture as a Markdown-folder
// model in .radical/model, committed with the code but for its .state/ and
// registered as the project MCP server radical-architecture; and the job
// Architecture model of ci.yml runs radical check on it on every pull
// request, against the test reports of the same run, so that an error fails
// the job and the gate job ci with it. It reads the workflow, package.json,
// .mcp.json and git, and writes ci.model-check.steps (steps of the job that
// run radical check), .reports (the run's report artifacts read before the
// check), .gated (1 when the gate job needs the job and never lets it skip),
// .model.files (model files in git) and .problems as radical-metrics/1 to
// the context's metricsOut. Exits 1 on a problem.
// By hand: node .radical/sensors/model-check-in-ci.mjs
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import yaml from 'js-yaml'
import { measuredElement, sensorContext } from './context.mjs'

const ROOT = join(import.meta.dirname, '../..')
export const MODEL = '.radical/model'
const SCRIPT = 'check:architecture'

/** What the sensor reads of a repository. */
export function facts(root = ROOT) {
  const text = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : undefined)
  const json = (path) => { try { return JSON.parse(text(path)) } catch { return undefined } }
  const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' })
  const ci = text('.github/workflows/ci.yml')
  return {
    ci: ci ? yaml.load(ci) : undefined,
    scripts: json('package.json')?.scripts ?? {},
    mcp: json('.mcp.json'),
    manifest: text(`${MODEL}/radical.md`),
    checkConfig: json(`${MODEL}/check.json`),
    tracked: git('ls-files', MODEL).stdout.split('\n').filter(Boolean),
    // git check-ignore: 0 ignored, 1 not.
    modelIgnored: git('check-ignore', '-q', `${MODEL}/nodes/a-new-element.md`).status === 0,
    stateIgnored: git('check-ignore', '-q', `${MODEL}/.state/test-results.json`).status === 0,
  }
}

/** What the two decisions say of those facts. */
export function measure(f) {
  const problems = []
  const want = (holds, problem) => { if (!holds) problems.push(problem) }

  // Repo keeps its own model.
  want(/^radicalFormat:\s*"?md-folder"?\s*$/m.test(f.manifest ?? ''), `${MODEL}/radical.md is no Markdown-folder manifest`)
  want(f.checkConfig && typeof f.checkConfig.rules === 'object', `${MODEL}/check.json holds no rules`)
  const files = f.tracked.filter((path) => !path.startsWith(`${MODEL}/.state/`))
  want(['radical.md', 'check.json', 'relations.json'].every((name) => files.includes(`${MODEL}/${name}`)) && files.some((path) => path.startsWith(`${MODEL}/nodes/`) && path.endsWith('.md')), `the model in ${MODEL} is not in git`)
  want(!f.modelIgnored, `git ignores the elements of ${MODEL}`)
  want(f.stateIgnored && files.length === f.tracked.length, `${MODEL}/.state/ is not kept out of git`)
  const server = f.mcp?.mcpServers?.['radical-architecture']
  const folderAt = server?.args?.indexOf('--folder') ?? -1
  want(folderAt >= 0 && server.args[folderAt + 1] === MODEL, `.mcp.json registers no MCP server radical-architecture on ${MODEL}`)

  // Model checked in CI.
  const jobs = f.ci?.jobs ?? {}
  const job = jobs.architecture
  const steps = job?.steps ?? []
  const isCheck = (s) => new RegExp(`^npm run ${SCRIPT}\\b`).test(s.run ?? '')
  const checks = steps.filter(isCheck)
  const checkAt = steps.findIndex(isCheck)
  want(f.ci?.on && Object.hasOwn(f.ci.on, 'pull_request'), 'ci.yml does not run on pull requests')
  want(job?.name === 'Architecture model', 'ci.yml has no job architecture named "Architecture model"')
  want(checks.length >= 1, `the job Architecture model has no step that runs npm run ${SCRIPT}`)
  // The script: the CLI built from this tree, on the model found from the root, with the run's reports.
  const script = f.scripts[SCRIPT] ?? ''
  const commands = script.split(' && ')
  // Against the packs of this tree: tools/with-hub.mjs serves them and exits as the check does.
  const check = commands.at(-1).replace(/^node tools\/with-hub\.mjs /, '').split(/\s+/)
  want(commands.length === 2 && commands[0] === 'npm run build -w @radicaltools/cli', `npm run ${SCRIPT} does not build the CLI of this tree first`)
  want(check.slice(0, 3).join(' ') === 'node apps/cli/dist/index.js check' && (check[3] ?? '--').startsWith('--'), `npm run ${SCRIPT} does not run radical check on the repository's own model`)
  want(script.includes(' --report reports'), `npm run ${SCRIPT} does not read the test reports (--report reports)`)
  want(!/\|\||;/.test(script), `npm run ${SCRIPT} lets the check's exit code pass`)

  // Against the test reports of the same run.
  const needs = [job?.needs ?? []].flat()
  want(needs.includes('test') && needs.includes('e2e'), 'the job Architecture model does not wait for the jobs test and e2e')
  const test = jobs.test?.steps ?? []
  const reportsAt = test.findIndex((s) => s.run === 'npm run test:reports')
  const uploadAt = test.findIndex((s) => /^actions\/upload-artifact@/.test(s.uses ?? '') && s.with?.name === 'test-reports')
  want(reportsAt >= 0 && uploadAt > reportsAt && /^reports\/?$/.test(test[uploadAt]?.with?.path ?? ''), 'the job test does not keep reports/ as the artifact test-reports')
  const downloadAt = (name) => steps.findIndex((s) => /^actions\/download-artifact@/.test(s.uses ?? '') && s.with?.name === name)
  const unit = downloadAt('test-reports'), e2e = downloadAt('e2e-report')
  const unitRead = unit >= 0 && unit < checkAt && steps[unit].with.path === 'reports' && steps[unit].if === undefined
  const e2eRead = e2e >= 0 && e2e < checkAt && /needs\.e2e\.result == 'success' \|\| needs\.e2e\.result == 'failure'/.test(String(steps[e2e].if ?? ''))
  want(unitRead, 'the job Architecture model does not read the artifact test-reports into reports before the check')
  want(e2eRead, 'the job Architecture model does not read the e2e report whenever the suite ran')
  want(checks.every((s) => / -- .*--metrics reports\/metrics\b/.test(s.run)), 'the check does not read what the sensors measured (--metrics reports/metrics)')

  // An error fails the pull request.
  want(job?.['continue-on-error'] === undefined && checks.every((s) => s['continue-on-error'] === undefined && s.if === undefined && !/\|\||;|\n/.test(s.run.trim())), 'the job Architecture model lets a failed check pass')
  want(/!cancelled\(\)/.test(String(job?.if ?? '')) && /needs\.test\.result == 'success'/.test(String(job?.if ?? '')), 'the job Architecture model does not run whenever the tests passed')
  const gate = jobs.ci
  const maySkip = (gate?.steps ?? []).map((s) => s.env?.MAY_SKIP).find((v) => v !== undefined) ?? ''
  const gated = [gate?.needs ?? []].flat().includes('architecture') && /always\(\)/.test(String(gate?.if ?? '')) && !maySkip.includes('architecture')
  want(gated, 'the gate job ci does not need the job Architecture model, or lets it skip')

  return { steps: checks.length, reports: (unitRead ? 1 : 0) + (e2eRead ? 1 : 0), gated: gated ? 1 : 0, files: files.length, problems }
}

function main(argv) {
  const context = sensorContext(argv)
  if (context) measuredElement(context)
  const found = measure(facts())
  if (context?.metricsOut) {
    writeFileSync(context.metricsOut, JSON.stringify({
      format: 'radical-metrics', version: 1, source: 'model-check-in-ci', at: new Date().toISOString(),
      measurements: [
        { metric: 'ci.model-check.steps', value: found.steps },
        { metric: 'ci.model-check.reports', value: found.reports },
        { metric: 'ci.model-check.gated', value: found.gated },
        { metric: 'ci.model-check.model.files', value: found.files },
        { metric: 'ci.model-check.problems', value: found.problems.length },
      ],
    }, null, 1))
  }
  console.log(`Model checked in CI: ${found.files} model files in git, ${found.steps} step of the job Architecture model runs radical check, ${found.reports} of 2 report artifacts read before it, the gate ${found.gated ? 'needs' : 'does not need'} the job.`)
  if (found.problems.length) {
    console.error(`${found.problems.length} against the ADRs Repo keeps its own model and Model checked in CI:\n${found.problems.map((p) => `  ${p}`).join('\n')}`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2))
