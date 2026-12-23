import { afterEach, describe, expect, it } from 'vitest'
import { hubEnv } from '@radical/hub-catalogue/testHub'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { name, version } from '../package.json'

const SERVER = join(import.meta.dirname, '../dist/index.js')
const PLUGIN = join(import.meta.dirname, '../../claude-plugin')

const folders: string[] = []
afterEach(async () => { await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true }))) })

/** The server as the plugin starts it, this build in place of the package npx would download. */
async function pluginServer(): Promise<{ command: string; args: string[]; env: Record<string, string> }> {
  const { mcpServers } = JSON.parse(await readFile(join(PLUGIN, '.mcp.json'), 'utf8')) as {
    mcpServers: Record<string, { command: string; args: string[]; env?: Record<string, string> }>
  }
  expect(Object.keys(mcpServers)).toEqual(['radical'])
  const { command, args, env = {} } = mcpServers.radical
  expect([command, ...args.slice(0, 2)]).toEqual(['npx', '-y', `${name}@${version}`])
  return { command: process.execPath, args: [SERVER, ...args.slice(2)], env }
}

/** A session of a client in `project`, as Claude Code starts one. */
async function session(project: string, run: (client: Client) => Promise<void>): Promise<void> {
  const { command, args, env } = await pluginServer()
  const client = new Client({ name: 'claude-code', version: '1.0.0' })
  await client.connect(new StdioClientTransport({ command, args, cwd: project, env: { ...hubEnv(), PATH: process.env.PATH ?? '', CLAUDE_PROJECT_DIR: project, ...env } }))
  try { await run(client) } finally { await client.close() }
}

const toolNames = async (client: Client): Promise<string[]> => (await client.listTools()).tools.map((tool) => tool.name)

async function call(client: Client, tool: string, input: Record<string, unknown> = {}): Promise<string> {
  const result = await client.callTool({ name: tool, arguments: input })
  const text = (result.content as Array<{ text: string }>).map((c) => c.text).join('')
  expect(result.isError ?? false, `${tool}: ${text}`).toBe(false)
  return text
}

describe('the Claude plugin', () => {
  it('starts a model in an empty project and finds it after a restart', async () => {
    const project = await realpath(await mkdtemp(join(tmpdir(), 'radical-claude-plugin-')))
    folders.push(project)
    await mkdir(join(project, '.git'))

    await session(project, async (client) => {
      expect(await toolNames(client)).toEqual(['start_model'])
      expect(await readdir(project)).toEqual(['.git'])

      await call(client, 'start_model')
      await call(client, 'add_node', { tempId: 'shop', type: 'system', label: 'Shop' })
      expect((await stat(join(project, '.radical/model/radical.md'))).isFile()).toBe(true)
    })

    await session(project, async (client) => {
      const tools = await toolNames(client)
      expect(tools).not.toContain('start_model')
      expect(tools).toContain('add_node')
      expect(await call(client, 'search_model', { query: 'LIST NODES WHERE type = "system"' })).toContain('"Shop"')
    })
  }, 60_000)
})
