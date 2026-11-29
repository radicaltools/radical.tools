// ─── Live Forge tests: the agent's run ──────────────────────────────────────
// Radical Forge run by an agent, as people run it: Claude Code headless
// (claude -p) with this repository's MCP server on a new model folder, and
// a product owner simulated by a model (harness/po.mjs) answering what Forge
// tells the agent to ask the person.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { deserializeFromMdFolder } from '@radical/common/formats/mdFolder'
import type { DiagramData } from '@radical/common/c4'
import type { CheckConfig } from '@radical/common/check'
// @ts-expect-error a module of the benchmark's harness, plain JavaScript
import { startPO, cleanEnv } from '../harness/po.mjs'
import type { ForgeBrief } from './evaluate'

export interface AgentRun {
  data: DiagramData
  config: CheckConfig | null
  errors: string[]
  usage: Record<string, number>
  /** How Claude Code authenticated (its apiKeySource): "none" for its own login. */
  auth: string | null
  work: string
}

const OWNER = (brief: ForgeBrief): string => `You are the person who asked for this system, answering a developer's questions. Answer from what is written below and from nothing else, briefly and concretely. When it does not settle the matter, answer: "Not decided, your choice." You are not technical: how it is built is the developer's choice.

What you asked for:
${brief.brief}

What you know beyond it:
${brief.owner}`

const PROMPT = (brief: ForgeBrief): string => `Run Radical Forge on the description below, which the person gave you. The person is not here: whenever Forge tells you to ask the user something, ask the product owner with ask_product_owner instead, and when they leave it to you, decide. Talk and write the model in English. Go through every stage Forge offers and end with forge_finish; fix what forge_finish says is left.

${brief.brief}`

/** Every file of a model folder, by its path in the folder. */
function readFolder(dir: string): Record<string, string> {
  const files: Record<string, string> = {}
  const walk = (rel: string): void => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const child = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(child)
      else files[child] = fs.readFileSync(path.join(dir, child), 'utf8')
    }
  }
  walk('')
  return files
}

export async function runAgent(opts: { repo: string; brief: ForgeBrief; model: string; out: string; timeoutMs?: number }): Promise<AgentRun> {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `forge-live-${opts.brief.id}-`))
  spawnSync('git', ['init', '-q'], { cwd: work })
  const cli = path.join(opts.repo, 'apps/cli/dist/index.js')
  const setup = spawnSync('node', [cli, 'setup', '--yes', '--client', 'claude-code', '--no-hooks', '--no-check'], { cwd: work, encoding: 'utf8' })
  if (setup.status !== 0) throw new Error(`radical setup failed: ${setup.stdout}${setup.stderr}`)
  fs.mkdirSync(opts.out, { recursive: true })
  const po = await startPO({ logFile: path.join(opts.out, 'po.jsonl'), owner: { system: OWNER(opts.brief), model: opts.model } })
  const mcp = {
    mcpServers: {
      'product-owner': { type: 'http', url: po.url, timeout: 30 * 60_000 },
      'radical-architecture': { type: 'stdio', command: 'node', args: [path.join(opts.repo, 'apps/mcp/dist/index.js'), '--folder', '.radical/model'] },
    },
  }
  const transcript = path.join(opts.out, 'transcript.jsonl')
  const result = await new Promise<{ result: Record<string, unknown> | null; errors: string[]; auth: string | null }>((resolve) => {
    const out = fs.createWriteStream(transcript)
    const child = spawn('claude', ['-p', PROMPT(opts.brief), '--model', opts.model, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'auto',
      '--strict-mcp-config', '--mcp-config', JSON.stringify(mcp), '--setting-sources', 'project', '--no-session-persistence',
      // Headless, nobody grants a tool: the two servers' tools are allowed up front.
      '--allowedTools', 'mcp__radical-architecture', 'mcp__product-owner',
      // Forge runs through the two servers alone: a haiku agent that did not see the MCP tools behind
      // ToolSearch tried to start Forge through Bash and subagents and ran no stage.
      '--disallowedTools', 'Bash', 'Agent', 'Task', 'Write', 'Edit', 'NotebookEdit', 'WebFetch', 'WebSearch'],
    // The MCP tools loaded up front, not deferred behind ToolSearch.
    { cwd: work, env: { ...cleanEnv(), ENABLE_TOOL_SEARCH: 'false' }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let buffer = ''
    let final: Record<string, unknown> | null = null
    let auth: string | null = null
    const errors: string[] = []
    child.stdout.on('data', (chunk: Buffer) => {
      out.write(chunk)
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        try {
          const event = JSON.parse(line) as { type?: string; subtype?: string; apiKeySource?: string; message?: { content?: Array<{ type?: string; is_error?: boolean; content?: unknown }> } }
          if (event.type === 'result') final = event as Record<string, unknown>
          if (event.type === 'system' && event.subtype === 'init') auth = event.apiKeySource ?? null
          for (const c of event.message?.content ?? []) {
            if (c.type === 'tool_result' && c.is_error) errors.push(JSON.stringify(c.content).slice(0, 200))
          }
        } catch { /* a partial line */ }
      }
    })
    const timer = setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL') } catch { /* gone */ } }, opts.timeoutMs ?? 90 * 60_000)
    child.on('close', () => { clearTimeout(timer); out.end(); resolve({ result: final, errors, auth }) })
  })
  po.close()
  const folder = path.join(work, '.radical/model')
  const files = readFolder(folder)
  const { data } = deserializeFromMdFolder(files)
  let config: CheckConfig | null = null
  try { config = JSON.parse(fs.readFileSync(path.join(folder, 'check.json'), 'utf8')) as CheckConfig } catch { /* none: the strict gate */ }
  fs.writeFileSync(path.join(opts.out, 'model.json'), JSON.stringify(data, null, 2))
  const r = result.result ?? {}
  return {
    data,
    config,
    errors: result.errors,
    // apiKeySource "none": Claude Code's own login (a subscription); its cost is Claude Code's estimate.
    usage: { estimatedCostUsd: Number(r.total_cost_usd ?? 0), turns: Number(r.num_turns ?? 0), poQuestions: po.asked },
    auth: result.auth,
    work,
  }
}
