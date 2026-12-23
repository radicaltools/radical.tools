import { afterEach, describe, expect, it } from 'vitest'
import { hubEnv } from '@radical/hub-catalogue/testHub'
import { mkdir, mkdtemp, readdir, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { projectDirectory } from './startModel'

const SERVER = join(import.meta.dirname, '../dist/index.js')

const folders: string[] = []
afterEach(async () => { await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true }))) })

async function directory(): Promise<string> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'radical-mcp-start-')))
  folders.push(dir)
  return dir
}

async function repository(): Promise<string> {
  const dir = await directory()
  await mkdir(join(dir, '.git'))
  return dir
}

async function connected(cwd: string, env: Record<string, string>, run: (client: Client) => Promise<void>): Promise<void> {
  const client = new Client({ name: 'radical-test', version: '1.0.0' })
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], cwd, env: { ...hubEnv(), PATH: process.env.PATH ?? '', ...env } }))
  try { await run(client) } finally { await client.close() }
}

const names = async (client: Client): Promise<string[]> => (await client.listTools()).tools.map((tool) => tool.name)

describe('the server without a model', () => {
  it('offers start_model alone and writes nothing until it is called', async () => {
    const dir = await repository()
    await connected(dir, {}, async (client) => {
      expect(await names(client)).toEqual(['start_model'])
      expect(client.getInstructions()).toContain('This project has no Radical model yet')
      expect(await readdir(dir)).toEqual(['.git'])

      // Two calls at once start one model.
      const started = await Promise.all([1, 2].map(() => client.callTool({ name: 'start_model', arguments: {} })))
      expect(started.map((result) => result.isError ?? false)).toEqual([false, false])
      expect((await stat(join(dir, '.radical/model/radical.md'))).isFile()).toBe(true)
      const listed = await names(client)
      expect(listed).not.toContain('start_model')
      expect(listed).toContain('add_node')
      expect((await client.callTool({ name: 'get_model_summary', arguments: {} })).isError).toBeFalsy()
    })
    // The next start finds the model.
    await connected(dir, {}, async (client) => { expect(await names(client)).not.toContain('start_model') })
  }, 60_000)

  it('starts the model in the project the client names, not in the working directory', async () => {
    const [dir, elsewhere] = [await repository(), await directory()]
    await connected(elsewhere, { CLAUDE_PROJECT_DIR: dir }, async (client) => {
      expect((await client.callTool({ name: 'start_model', arguments: {} })).isError).toBeFalsy()
    })
    expect(await readdir(elsewhere)).toEqual([])
    expect((await stat(join(dir, '.radical/model/radical.md'))).isFile()).toBe(true)
    expect(projectDirectory({ CLAUDE_PROJECT_DIR: '${CLAUDE_PROJECT_DIR}' }, '/work')).toBe('/work')
  }, 60_000)

  it('asks for a folder in the home folder, and takes the one named', async () => {
    const home = await directory()
    await connected(home, { HOME: home, USERPROFILE: home }, async (client) => {
      const refused = await client.callTool({ name: 'start_model', arguments: {} })
      expect(refused.isError).toBe(true)
      expect(await readdir(home)).toEqual([])
      expect((await client.callTool({ name: 'start_model', arguments: { folder: 'model' } })).isError).toBe(true)
      expect((await client.callTool({ name: 'start_model', arguments: { folder: join(home, 'model') } })).isError).toBeFalsy()
      expect((await stat(join(home, 'model/radical.md'))).isFile()).toBe(true)
    })
  }, 60_000)
})

describe('tool annotations', () => {
  it('give every tool a title and say what it may do', async () => {
    const dir = await repository()
    await mkdir(join(dir, '.radical/model'), { recursive: true })
    await connected(dir, {}, async (client) => {
      const hints = async () => new Map((await client.listTools()).tools.map((tool) => [tool.name, { title: tool.title, ...tool.annotations }]))
      expect((await hints()).get('start_model')).toMatchObject({ title: 'Start model', readOnlyHint: false, destructiveHint: false, openWorldHint: false })
      await client.callTool({ name: 'start_model', arguments: {} })
      const tools = await hints()
      for (const [name, tool] of tools) {
        expect(tool.title, name).toBeTruthy()
        for (const hint of ['readOnlyHint', 'destructiveHint', 'openWorldHint'] as const) expect(typeof tool[hint], `${name} ${hint}`).toBe('boolean')
        if (name.startsWith('delete_')) expect(tool.destructiveHint, name).toBe(true)
        // What a client shows in front of the name: mcp__plugin_radical-tools_radical__.
        expect(`mcp__plugin_radical-tools_radical__${name}`.length, name).toBeLessThanOrEqual(128)
      }
      expect(tools.get('add_node')).toMatchObject({ readOnlyHint: false, destructiveHint: false })
      expect(tools.get('update_node')).toMatchObject({ readOnlyHint: false, destructiveHint: true })
      expect(tools.get('get_model_summary')).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false })
      expect(tools.get('assay_start')).toMatchObject({ title: 'Radical Assay: start', openWorldHint: true })
    })
  }, 60_000)
})
