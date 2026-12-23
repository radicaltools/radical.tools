import { afterEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import type { C4Node } from '@radical/common/c4'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { CATALOGUE_DIR, buildIndex, type CatalogueEntry } from '@radical/hub-catalogue'
import { serveHub, type ServedHub } from '@radical/hub-catalogue/serve'
import { hubEnv } from '@radical/hub-catalogue/testHub'

// The MCP server and the Hub the repository names (ADR One Hub address, read
// live), against the built server and Hubs served on this computer.

const dirs: string[] = []
const served: ServedHub[] = []
const clients: Client[] = []
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()))
  await Promise.all(served.splice(0).map((hub) => hub.close()))
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})
const temp = async () => { const dir = await mkdtemp(join(tmpdir(), 'radical-mcp-hub-')); dirs.push(dir); return dir }

/** A company's Hub of one pack of its own. */
async function companyHub(): Promise<ServedHub> {
  const doc = JSON.parse(await readFile(join(CATALOGUE_DIR, 'concern/concern-backup-recovery.radical'), 'utf8')) as CatalogueEntry['doc']
  doc.hub = { ...doc.hub, id: 'acme-backup', name: 'Backup at Acme' }
  const dir = await temp()
  const file = 'concern/acme-backup.radical'
  await mkdir(join(dir, 'hub/v2/concern'), { recursive: true })
  await writeFile(join(dir, 'hub/v2', file), JSON.stringify(doc))
  await writeFile(join(dir, 'hub/v2/index.json'), JSON.stringify(buildIndex([{ file, doc }])))
  const hub = await serveHub(dir)
  served.push(hub)
  return hub
}

async function connect(hub: string, env: Record<string, string> = {}) {
  const root = await temp()
  const node = (id: string, type: string, label: string): C4Node => ({ id, type, label, x: 0, y: 0, width: 200, height: 100, collapsed: false }) as C4Node
  const folder = join(root, '.radical/model')
  for (const [path, content] of Object.entries(serializeToMdFolder({ metamodel: builtInGovernanceMetamodel(), nodes: [node('shop', 'system', 'Shop'), node('db', 'database', 'Orders')], relations: [] }, 'shop'))) {
    await mkdir(dirname(join(folder, path)), { recursive: true })
    await writeFile(join(folder, path), content)
  }
  await mkdir(join(root, '.git'))
  await writeFile(join(root, '.radical/radical.json'), JSON.stringify({ hub, implements: [] }))
  const start = async () => {
    const client = new Client({ name: 'radical-test', version: '1.0.0' })
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(import.meta.dirname, '../dist/index.js'), '--folder', folder], env: { ...hubEnv(), ...env } }))
    clients.push(client)
    return async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args })
      return { error: result.isError === true, text: (result.content as Array<{ text: string }>).map((c) => c.text).join('') }
    }
  }
  return { start, folder }
}

describe('the MCP server and the project\'s Hub', () => {
  it('names the company\'s pack and none of ours, brings it in, and uses what it kept when the Hub is away', async () => {
    const hub = await companyHub()
    const { start } = await connect(hub.address, { CI: 'true' })
    const call = await start()
    const issues = (await call('get_issues')).text
    expect(issues).toContain('Backup at Acme (conceptId acme-backup)')
    expect(issues).not.toContain('conceptId concern-')
    expect(await call('forge_import_hub_concept', { conceptId: 'concern-secrets' })).toMatchObject({ error: true, text: expect.stringContaining('no Hub concern pack "concern-secrets"') })
    await hub.close()
    const later = await start()
    const away = (await later('get_issues')).text
    expect(away).toContain('Backup at Acme (conceptId acme-backup)')
    expect(away).toMatch(/The Hub .* was not read: it does not answer \(ECONNREFUSED\)\. Its packs are used as they were on 20/)
    const brought = await later('forge_import_hub_concept', { conceptId: 'acme-backup', bindTo: ['db'] })
    expect(brought).toMatchObject({ error: false })
    expect((await later('get_issues')).text).not.toContain('acme-backup')
  })

  it('says open decisions were not checked when the Hub was never read, and Forge goes on', async () => {
    const hub = await companyHub()
    await hub.close()
    const { start } = await connect(hub.address, { CI: 'true' })
    const call = await start()
    expect((await call('get_issues')).text).toContain('Open decisions were not checked: the Hub')
    expect(await call('set_project_profile', { answers: { SIZE: 'team' } })).toMatchObject({ error: true, text: expect.stringContaining('the profile\'s questions come from the Hub') })
    expect((await call('forge_import_hub_concept', { conceptId: 'acme-backup' })).text).toContain('Open decisions were not checked')
  })

  it('reads a Hub nobody accepted on this computer only once it is accepted', async () => {
    const hub = await companyHub()
    const config = await temp()
    const { start } = await connect(hub.address, { XDG_CONFIG_HOME: config, CI: '' })
    const call = await start()
    const text = (await call('get_issues')).text
    expect(text).toContain('nobody has accepted on this computer')
    expect(text).toContain('radical hub trust')
    expect(text).not.toContain('acme-backup')
    await mkdir(join(config, 'radical'))
    await writeFile(join(config, 'radical/hubs.json'), JSON.stringify({ accepted: [hub.address] }))
    expect((await call('get_issues')).text).toContain('conceptId acme-backup')
  })
})
