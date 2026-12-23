import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { C4Node } from '@radical/common/c4'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { serveHub, type ServedHub } from '@radical/hub-catalogue/serve'
import { main } from './cli'

// One Hub address, read live (ADR): the project names its Hub, radical check
// reads it each time, says when it cannot, and reads another one than ours
// only once the person accepted it.

const dirs: string[] = []
const served: ServedHub[] = []
let home: string
const folder = async (name: string) => { const dir = await realpath(await mkdtemp(join(tmpdir(), `radical-${name}-`))); dirs.push(dir); return dir }
const serve = async (dir?: string, port?: number) => { const hub = await serveHub(dir, port); served.push(hub); return hub }
beforeEach(async () => { home = await folder('hub-home') })
afterEach(async () => {
  await Promise.all(served.splice(0).map((hub) => hub.close()))
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

const node = (id: string, type: string, label: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node

/** A repository with a shop's model, and what its radical.json and check.json say. */
async function repository(hub?: string, check: object = {}): Promise<string> {
  const root = await folder('hub-repo')
  const nodes = [node('shop', 'system', 'Shop'), node('api', 'container', 'Orders API', { parentId: 'shop' }), node('db', 'database', 'Orders', { parentId: 'shop' })]
  const relations = [{ id: 'a', relationType: 'interacts', sourceId: 'api', targetId: 'db', label: 'stores' }]
  const files = { ...serializeToMdFolder({ metamodel: builtInGovernanceMetamodel(), nodes, relations }, 'shop'), 'check.json': JSON.stringify(check) }
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, '.radical/model', path)), { recursive: true })
    await writeFile(join(root, '.radical/model', path), content)
  }
  await mkdir(join(root, '.git'))
  if (hub) await writeFile(join(root, '.radical/radical.json'), JSON.stringify({ hub, implements: [] }))
  return root
}

async function run(cwd: string, args: string[], env: Record<string, string> = {}) {
  let out = ''
  let err = ''
  const code = await main(args, { cwd, out: (t) => { out += t + '\n' }, err: (t) => { err += t + '\n' }, env: { RADICAL_HUB: process.env.RADICAL_HUB, XDG_CONFIG_HOME: home, ...env } })
  return { code, out, err }
}
const checked = async (root: string, env?: Record<string, string>, ...args: string[]) => JSON.parse((await run(root, ['check', '--format', 'json', '--model-only', ...args], env)).out)
const open = (result: { findings: Array<{ rule: string; code?: string }> }) => result.findings.filter((f) => f.rule === 'concern-unaddressed').map((f) => f.code)
const notRead = (result: { findings: Array<{ rule: string; severity: string; message: string }> }) => result.findings.filter((f) => f.rule === 'hub-not-read')

/** A company's Hub: one pack of ours copied, made its own. */
async function companyHub(): Promise<string> {
  const dir = await folder('hub-company')
  expect((await run(dir, ['hub', 'copy', '.', '--from', process.env.RADICAL_HUB!])).code).toBe(0)
  const packs = join(dir, 'hub/v2/concern')
  const own = JSON.parse(await readFile(join(packs, 'concern-backup-recovery.radical'), 'utf8').catch(() => '{}'))
  if (!own.hub) throw new Error('the catalogue has no backup pack to start from')
  own.hub.id = 'acme-backup'
  own.hub.name = 'Backup at Acme'
  await rm(packs, { recursive: true })
  await mkdir(packs)
  await writeFile(join(packs, 'acme-backup.radical'), JSON.stringify(own))
  return dir
}

describe('radical hub', () => {
  it('copies the packs of a Hub, builds a folder into one, and names a pack with a mistake', async () => {
    const dir = await companyHub()
    const built = await run(dir, ['hub', 'build', '.'])
    expect(built).toMatchObject({ code: 0, err: '' })
    expect(built.out).toContain('. is a Hub of 1 pack: Backup at Acme.')
    const index = readFileSync(join(dir, 'hub/v2/index.json'), 'utf8')
    const root = await repository((await serve(dir)).address)
    expect(open(await checked(root, { CI: 'true' }))).toEqual(['acme-backup'])

    const file = join(dir, 'hub/v2/concern/acme-wrong.radical')
    const doc = JSON.parse(await readFile(join(dir, 'hub/v2/concern/acme-backup.radical'), 'utf8'))
    await writeFile(file, JSON.stringify({ ...doc, hub: { ...doc.hub, id: 'acme-wrong', concern: { ...doc.hub.concern, trigger: 'EVERYTHING' } } }))
    await writeFile(join(dir, 'hub/v2/concern/broken.radical'), '{')
    const wrong = await run(dir, ['hub', 'build', '.'])
    expect(wrong.code).toBe(1)
    expect(wrong.err).toContain('✖ concern/acme-wrong.radical: ')
    expect(wrong.err).toContain('✖ concern/broken.radical: does not parse')
    expect(wrong.err).toContain('Nothing written')
    expect(readFileSync(join(dir, 'hub/v2/index.json'), 'utf8')).toBe(index)
    expect((await run(await folder('hub-empty'), ['hub', 'build', '.'])).err).toContain('no .radical file under hub/v2/')
  })

  it('leaves a pack changed in the folder as it is, unless forced', async () => {
    const dir = await folder('hub-copy')
    const copy = (...more: string[]) => run(dir, ['hub', 'copy', '.', '--from', process.env.RADICAL_HUB!, ...more])
    await copy()
    const file = join(dir, 'hub/v2/concern/concern-backup-recovery.radical')
    const ours = readFileSync(file, 'utf8')
    await writeFile(file, ours.replace('"tags"', ' "tags"'))
    expect((await copy()).out).toContain('Copied 0 of the')
    expect((await copy()).out).toContain('left as they are (--force replaces them): concern/concern-backup-recovery.radical')
    await copy('--force')
    expect(readFileSync(file, 'utf8')).toBe(ours)
  })

  it('writes the address into radical.json, accepts it, and refuses one that is no Hub\'s', async () => {
    const root = await repository()
    const dir = await companyHub()
    await run(dir, ['hub', 'build', '.'])
    const { address } = await serve(dir)
    const used = await run(root, ['hub', 'use', `${address}/`])
    expect(used).toMatchObject({ code: 0, err: '' })
    expect(used.out).toContain(`.radical/radical.json names ${address}. Commit it`)
    expect(used.out).toContain(`The Hub is ${address}: 1 pack.`)
    expect(JSON.parse(readFileSync(join(root, '.radical/radical.json'), 'utf8')).hub).toBe(address)
    expect(open(await checked(root))).toEqual(['acme-backup'])
    expect((await run(root, ['hub', 'use', 'http://hub.acme.example'])).err).toContain('http://hub.acme.example is no Hub\'s address: it has to be an https address')
    await run(root, ['hub', 'use', 'default'])
    expect(JSON.parse(readFileSync(join(root, '.radical/radical.json'), 'utf8')).hub).toBeUndefined()
    // By hand, it is an error of the file.
    await writeFile(join(root, '.radical/radical.json'), '{"hub":"file:///etc","implements":[]}')
    const refused = await run(root, ['check'])
    expect(refused.code).toBe(2)
    expect(refused.err).toContain('radical.json: "hub" is the address of a Hub: an https address')
  })
})

describe('radical check and the Hub', () => {
  it('reads a Hub nobody accepted only after radical hub trust, and in CI at once', async () => {
    const dir = await companyHub()
    await run(dir, ['hub', 'build', '.'])
    const asked: string[] = []
    const server = createServer((req, res) => { asked.push(req.url!); res.setHeader('content-type', 'application/json'); res.end(readFileSync(join(dir, req.url!))) })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    try {
      const root = await repository(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
      const before = await checked(root)
      expect(open(before)).toEqual([])
      expect(notRead(before)).toMatchObject([{ severity: 'warning', message: expect.stringContaining('nobody has accepted on this computer') }])
      expect(notRead(before)[0].message).toContain('radical hub trust')
      expect(asked).toEqual([])
      expect(open(await checked(root, { CI: 'true' }))).toEqual(['acme-backup'])
      expect((await run(root, ['hub', 'trust'])).out).toContain('Accepted on this computer: http://127.0.0.1')
      expect(open(await checked(root))).toEqual(['acme-backup'])
    } finally {
      server.close()
    }
  })

  it('finds a pack added to the Hub the next time it runs', async () => {
    const dir = await companyHub()
    await run(dir, ['hub', 'build', '.'])
    const root = await repository((await serve(dir)).address)
    expect(open(await checked(root, { CI: '1' }))).toEqual(['acme-backup'])
    const doc = JSON.parse(await readFile(join(dir, 'hub/v2/concern/acme-backup.radical'), 'utf8'))
    await writeFile(join(dir, 'hub/v2/concern/acme-second.radical'), JSON.stringify({ ...doc, hub: { ...doc.hub, id: 'acme-second', name: 'Second at Acme', concern: { ...doc.hub.concern, id: 'second' } }, nodes: doc.nodes.map((n: { concern?: string }) => n.concern ? { ...n, concern: 'second' } : n) }))
    expect((await run(dir, ['hub', 'build', '.'])).err).toBe('')
    expect(open(await checked(root, { CI: '1' }))).toEqual(['acme-backup', 'acme-second'])
  })

  it('uses the packs it read last when the Hub is away, and says from when', async () => {
    const hub = await serve()
    const root = await repository(hub.address)
    const before = open(await checked(root, { CI: '1' }))
    expect(before.length).toBeGreaterThan(5)
    expect(existsSync(join(root, '.radical/model/.state/hub.json'))).toBe(true)
    await hub.close()
    const away = await checked(root, { CI: '1' })
    expect(open(away)).toEqual(before)
    expect(away.hub).toMatchObject({ hub: hub.address, state: 'kept', readAt: expect.stringMatching(/^20\d\d-/) })
    expect((await run(root, ['check', '--model-only'], { CI: '1' })).out).toMatch(/was not read: it does not answer \(ECONNREFUSED\)\. Its packs are used as they were on 20\d\d-\d\d-\d\d \d\d:\d\d UTC\./)
  })

  it('says open decisions were not checked with nothing kept: an error where they are one, and no baseline lowered', async () => {
    const hub = await serve()
    await hub.close()
    const strict = { rules: { 'concern-unaddressed': { severity: 'error', max: 40 } } }
    const root = await repository(hub.address, strict)
    const result = await checked(root, { CI: '1' }, '--ratchet')
    expect(notRead(result)).toMatchObject([{ severity: 'error', message: expect.stringContaining('Open decisions were not checked') }])
    expect(result.ok).toBe(false)
    expect(JSON.parse(readFileSync(join(root, '.radical/model/check.json'), 'utf8'))).toEqual(strict)
    const text = (await run(root, ['check', '--model-only'], { CI: '1' })).out
    expect(text).toContain('– concern-unaddressed  not run: the Hub was not read (max 40)')
    expect(text).toContain('not checked: open decisions')
    // A warning where open decisions are one, and nothing where nobody asks for them.
    expect(notRead(await checked(await repository(hub.address), { CI: '1' }))).toMatchObject([{ severity: 'warning' }])
    const off = { rules: { 'concern-unaddressed': 'off', 'concern-unbound': 'off', 'project-profile': 'off' } }
    expect(notRead(await checked(await repository(hub.address, off), { CI: '1' }))).toEqual([])
  })
})
