// ─── Live Forge tests ────────────────────────────────────────────────────────
// npm run forge:live -w @radical/bench [-- --model haiku|sonnet|opus]
//   [--briefs id,id] [--only studio|agent] [--record]
// Runs Radical Forge with a real model on each test brief (briefs/*.json) in
// Studio and through an agent (Claude Code over the MCP server), judges each
// run and writes runs/forge-live/<time>/report.md; exits 1 when a brief
// fails. Needs ANTHROPIC_API_KEY, the `claude` CLI, and the web builds of
// Studio and the Hub with the CLI and the MCP server built. ADR Live Forge
// tests by hand, recordings in every PR.

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import type { DiagramData } from '@radical/common/c4'
import { CATALOGUE_DIR, concernPacksOf, readCatalogue } from '@radical/hub-catalogue'
import { compareRuns, judge, missingExpectations, runProblems, summarize, type ForgeBrief, type Judgement, type Problem, type RunSummary } from './evaluate'
import { runAgent } from './agent'

const MODELS: Record<string, string> = { haiku: 'claude-haiku-4-5', sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' }
const here = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(here, '../../..')
const args = process.argv.slice(2)
const arg = (name: string, fallback = ''): string => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback }
const flag = (name: string): boolean => args.includes(`--${name}`)

const modelName = arg('model', process.env.FORGE_LIVE_MODEL ?? 'haiku')
const model = MODELS[modelName] ?? modelName
const only = arg('only')
const record = flag('record')
// Studio and the judging model use the API with this key, as Studio's users
// do; the agent (and the product owner) run on the Claude Code login of
// whoever runs the tests, a subscription: the key is taken out of what they
// inherit, or Claude Code would bill it to the API.
const key = process.env.ANTHROPIC_API_KEY ?? ''
if (!key) { console.error('ANTHROPIC_API_KEY is not set: Studio and the judging model run on the API.'); process.exit(2) }
delete process.env.ANTHROPIC_API_KEY
delete process.env.ANTHROPIC_AUTH_TOKEN

// What the judging model reads the packs' rules from.
const catalogue = concernPacksOf(readCatalogue(CATALOGUE_DIR))

const briefIds = arg('briefs')
const briefs = fs.readdirSync(path.join(here, 'briefs')).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(fs.readFileSync(path.join(here, 'briefs', f), 'utf8')) as ForgeBrief)
  .filter((b) => !briefIds || briefIds.split(',').includes(b.id))
const RUN = path.join(REPO, 'apps/bench/runs/forge-live', new Date().toISOString().replace(/[:.]/g, '-'))
fs.mkdirSync(RUN, { recursive: true })

const withMetamodel = (data: DiagramData): DiagramData => ({ ...data, metamodel: data.metamodel?.nodeTypes && Object.keys(data.metamodel.nodeTypes).length ? data.metamodel : builtInGovernanceMetamodel() })

function studioRun(brief: ForgeBrief, out: string): { data: DiagramData; summary: RunSummary } | { failed: string } {
  const recording = record ? path.join(REPO, `apps/e2e/fixtures/forge-recordings/${brief.id}.json`) : ''
  const r = spawnSync('npx', ['playwright', 'test', '-c', 'playwright.live.config.ts'], {
    cwd: path.join(REPO, 'apps/e2e'), stdio: 'inherit',
    env: { ...process.env, ANTHROPIC_API_KEY: key, FORGE_LIVE_BRIEF: path.join(here, 'briefs', `${brief.id}.json`), FORGE_LIVE_OUT: out, FORGE_LIVE_MODEL: model, FORGE_LIVE_RECORD: recording },
  })
  if (r.status !== 0 || !fs.existsSync(path.join(out, 'model.json'))) return { failed: `the Studio run did not finish (playwright exited ${r.status})` }
  const data = withMetamodel(JSON.parse(fs.readFileSync(path.join(out, 'model.json'), 'utf8')) as DiagramData)
  const run = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8')) as { stopped: string[]; errors: string[]; tokens: string | null; minutes: number }
  return { data, summary: summarize('studio', data, null, { stopped: run.stopped, errors: run.errors, usage: { minutes: run.minutes, ...(run.tokens ? { tokens: Number.parseFloat(run.tokens) * (/K/.test(run.tokens) ? 1000 : /M/.test(run.tokens) ? 1_000_000 : 1) } : {}) } }, brief.brief) }
}

interface BriefResult { brief: ForgeBrief; studio?: RunSummary; agent?: RunSummary; agentAuth?: string | null; judgements: Partial<Record<RunSummary['side'], Judgement>>; problems: Problem[] }
const results: BriefResult[] = []

for (const brief of briefs) {
  console.log(`\n=== ${brief.id} (${model}) ===`)
  const result: BriefResult = { brief, judgements: {}, problems: [] }
  const models: Partial<Record<RunSummary['side'], DiagramData>> = {}
  if (only !== 'agent') {
    const s = studioRun(brief, path.join(RUN, brief.id, 'studio'))
    if ('failed' in s) result.problems.push({ check: 'stages', side: 'studio', message: s.failed })
    else { result.studio = s.summary; models.studio = s.data }
  }
  if (only !== 'studio') {
    try {
      const a = await runAgent({ repo: REPO, brief, model, out: path.join(RUN, brief.id, 'agent') })
      const data = withMetamodel(a.data)
      result.agent = summarize('agent', data, a.config, { stopped: [], errors: a.errors, usage: a.usage }, brief.brief)
      result.agentAuth = a.auth
      models.agent = data
    } catch (e) {
      result.problems.push({ check: 'stages', side: 'agent', message: `the agent's run failed: ${(e as Error).message}` })
    }
  }
  for (const side of ['studio', 'agent'] as const) {
    const summary = result[side]
    const data = models[side]
    if (!summary || !data) continue
    result.problems.push(...runProblems(summary))
    for (const m of missingExpectations(data, brief.expectations)) result.problems.push({ check: 'expectation', side, message: `missing ${m}` })
    try {
      const verdict = await judge(brief, data, key, model, catalogue)
      result.judgements[side] = verdict
      if (verdict.score < brief.threshold) result.problems.push({ check: 'judge', side, message: `scored ${verdict.score}/10, under ${brief.threshold}: ${verdict.reasons}` })
      if (verdict.hub && verdict.hub.score < brief.threshold) result.problems.push({ check: 'judge', side, message: `the Hub's packs scored ${verdict.hub.score}/10, under ${brief.threshold}: ${verdict.hub.reasons}` })
    } catch (e) {
      result.problems.push({ check: 'judge', side, message: (e as Error).message })
    }
  }
  if (result.studio && result.agent) for (const m of compareRuns(result.studio, result.agent, brief)) result.problems.push({ check: 'compare', message: m })
  fs.writeFileSync(path.join(RUN, brief.id, 'result.json'), JSON.stringify(result, null, 2))
  results.push(result)
}

const lines = [`# Live Forge tests — ${model}`, '', `${new Date().toISOString()}${record ? ', Studio runs recorded' : ''}`, '']
for (const r of results) {
  lines.push(`## ${r.brief.title} (${r.brief.id}): ${r.problems.length ? `FAILS on ${r.problems.length}` : 'passes'}`, '')
  lines.push('| | Studio | Agent |', '|---|---|---|')
  const types = [...new Set([...Object.keys(r.studio?.counts ?? {}), ...Object.keys(r.agent?.counts ?? {})])].sort()
  for (const t of types) lines.push(`| ${t} | ${r.studio?.counts[t] ?? '–'} | ${r.agent?.counts[t] ?? '–'} |`)
  lines.push(`| check | ${r.studio ? (r.studio.check.passes ? 'passes' : `fails (${r.studio.check.toFix.length})`) : '–'} | ${r.agent ? (r.agent.check.passes ? 'passes' : `fails (${r.agent.check.toFix.length})`) : '–'} |`)
  const w = (side: 'studio' | 'agent', f: (x: NonNullable<RunSummary['weight']>) => string | number): string | number => (r[side]?.weight ? f(r[side]!.weight!) : '–')
  lines.push(`| requirements from the brief | ${w('studio', (x) => x.fromBrief)} | ${w('agent', (x) => x.fromBrief)} |`)
  lines.push(`| other requirements | ${w('studio', (x) => x.otherRequirements)} | ${w('agent', (x) => x.otherRequirements)} |`)
  lines.push(`| Hub packs | ${w('studio', (x) => x.packs.length)} | ${w('agent', (x) => x.packs.length)} |`)
  lines.push(`| elements of the packs | ${w('studio', (x) => x.packElements.length)} | ${w('agent', (x) => x.packElements.length)} |`)
  lines.push(`| judged: the brief | ${r.judgements.studio?.score ?? '–'}/10 | ${r.judgements.agent?.score ?? '–'}/10 |`)
  lines.push(`| judged: the packs | ${r.judgements.studio?.hub?.score ?? '–'}/10 | ${r.judgements.agent?.hub?.score ?? '–'}/10 |`)
  lines.push(`| usage | API: ${JSON.stringify(r.studio?.usage ?? {})} | ${r.agentAuth === 'none' ? 'Claude Code login' : `Claude Code (${r.agentAuth ?? '?'})`}: ${JSON.stringify(r.agent?.usage ?? {})} |`, '')
  for (const side of ['studio', 'agent'] as const) if (r.judgements[side]) lines.push(`- ${side} judged: ${r.judgements[side]!.reasons}`)
  for (const side of ['studio', 'agent'] as const) if (r.judgements[side]?.hub) lines.push(`- ${side}'s packs judged: ${r.judgements[side]!.hub!.reasons}`)
  for (const side of ['studio', 'agent'] as const) if (r[side]?.weight?.packs.length) lines.push(`- ${side}'s packs: ${r[side]!.weight!.packs.join(', ')}`)
  if (r.problems.length) lines.push('', ...r.problems.map((p) => `- **${p.check}**${p.side ? ` (${p.side})` : ''}: ${p.message}`))
  lines.push('')
}
fs.writeFileSync(path.join(RUN, 'report.md'), lines.join('\n'))
console.log(`\n${lines.join('\n')}\nReport: ${path.join(RUN, 'report.md')}`)
process.exit(results.some((r) => r.problems.length) ? 1 : 0)
