// The repository keeps the architecture of radical.tools as a Radical
// Markdown model in .radical/model, and coding agents reach it through MCP:
// .mcp.json starts the repository's own MCP server (radical-architecture)
// on that folder. Read here through the server's tools as an agent reads
// it, and edited through them on a copy (the model itself is left alone).
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { FolderModel } from '../apps/mcp/src/folderModel'

const ROOT = resolve(import.meta.dirname, '..')

interface McpServer { type: string; command: string; args: string[] }
const server = (JSON.parse(readFileSync(join(ROOT, '.mcp.json'), 'utf8')) as { mcpServers: Record<string, McpServer> }).mcpServers['radical-architecture']
/** The folder the project's MCP server is started on. */
const folder = (): string => server.args[server.args.indexOf('--folder') + 1]

const tmp = mkdtempSync(join(tmpdir(), 'radical-architecture-'))
afterAll(() => rmSync(tmp, { recursive: true, force: true }))

/** A copy of the model, without what Studio and the check keep beside it. */
let copied = ''
function copy(): string {
  if (copied) return copied
  copied = join(tmp, 'model')
  cpSync(join(ROOT, folder()), copied, { recursive: true, filter: (src) => !src.includes('/.state') })
  return copied
}

interface Rows { total: number; rows: Array<{ id: string; type: string; label: string }> }
const rows = async (model: FolderModel, query: string): Promise<Rows> => {
  const found = await model.call('search_model', { query })
  expect(found.ok, found.text).toBe(true)
  return JSON.parse(found.text) as Rows
}

// Each reading opens the whole model (over 2,400 files): 2 s here, over 5 s on a CI runner.
describe('the architecture of radical.tools, kept in the repository as a model for agents', { timeout: 30_000 }, () => {
  it('is the folder the project MCP server radical-architecture is started on, by the repository\'s own MCP server', () => {
    expect(server).toMatchObject({ type: 'stdio', command: 'node' })
    // apps/mcp builds src/index.ts into dist/index.js.
    expect(server.args).toEqual(['apps/mcp/dist/index.js', '--folder', '.radical/model'])
    expect(existsSync(join(ROOT, 'apps/mcp/src/index.ts'))).toBe(true)
    expect(existsSync(join(ROOT, folder(), 'radical.md'))).toBe(true)
  })

  it('is read through the MCP tools: the containers of radical.tools, its decisions and its requirements', async () => {
    const model = await FolderModel.open(copy())
    const summary = await model.call('get_model_summary', {})
    expect(summary.ok, summary.text).toBe(true)
    const containers = await rows(model, 'LIST CONTAINERS')
    expect(containers.rows.map((c) => c.label)).toEqual(expect.arrayContaining(['CLI', 'MCP server', 'Desktop app']))
    expect((await rows(model, 'LIST ADRS LIMIT 1')).total).toBeGreaterThan(0)
    expect((await rows(model, 'LIST REQUIREMENTS LIMIT 1')).total).toBeGreaterThan(0)
    expect((await rows(model, 'LIST FITNESS-FNS LIMIT 1')).total).toBeGreaterThan(0)
    // An element whole, with what it relates to: the MCP server the agents come through.
    const mcp = containers.rows.find((c) => c.label === 'MCP server')!
    const whole = await model.call('search_model', { query: `GET NODE ${mcp.id}` })
    expect(whole.ok, whole.text).toBe(true)
    expect(whole.text).toContain('apps/mcp')
  })

  it('is edited through the MCP tools: an element an agent adds is in the folder\'s files', async () => {
    const at = copy()
    const model = await FolderModel.open(at)
    const label = 'Probe: an agent edits the model'
    expect((await rows(model, `LIST NEEDS WHERE label = "${label}"`)).total).toBe(0)
    const added = await model.call('add_node', { tempId: 'probe', type: 'need', label, description: 'Written by tools/architecture-model.test.ts on a copy.' })
    expect(added.ok, added.text).toBe(true)
    // Read again from the files, as the next agent (or Studio) does.
    const again = await rows(await FolderModel.open(at), `LIST NEEDS WHERE label = "${label}"`)
    expect(again.rows.map((n) => [n.type, n.label])).toEqual([['need', label]])
  })
})
