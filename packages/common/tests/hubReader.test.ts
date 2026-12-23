import { describe, expect, it } from 'vitest'
import { DEFAULT_HUB, HUB_FRESH_MS, HubReader, hubAddress, hubNote, checkedHub, type HubAnswer, type HubReaderHost } from '../src/hubReader'
import { parseRepositoryFile, serializeRepositoryFile } from '../src/repositoryMapping'

const HUB = 'https://hub.acme.example'
const summary = (id: string, more: Record<string, unknown> = {}) => ({
  id, category: 'concern', name: `Pack ${id}`, description: 'Says it.', tags: [], file: `concern/${id}.radical`,
  nodeCount: 1, relationCount: 0, rootTypes: ['adr'], preview: {},
  concern: { id, trigger: 'LIST NODES TYPE system', why: 'It has to be decided.', group: 'Operations' }, ...more,
})
const pack = (id: string, label = id) => ({ hub: { id }, nodes: [{ id: 'a', type: 'adr', label }] })

/** A Hub of `files` and a host that counts what it is asked. */
function hub(files: Record<string, unknown>, more: Partial<HubReaderHost> = {}) {
  const asked: string[] = []
  let kept: string | null = null
  const state = { files, down: false, clock: Date.parse('2026-12-22T10:00:00Z'), asked, answer: null as HubAnswer | null }
  const host: HubReaderHost = {
    get: async (url) => {
      asked.push(url)
      if (state.down) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })
      if (state.answer) return state.answer
      const file = state.files[url.replace(`${HUB}/hub/v2/`, '')]
      return file === undefined ? { status: 404, type: 'text/plain', body: '' } : { status: 200, type: 'application/json', body: JSON.stringify(file) }
    },
    accepted: () => true,
    kept: async () => kept,
    keep: async (text) => { kept = text },
    now: () => state.clock,
    ...more,
  }
  return { state, host, reader: new HubReader(host) }
}

describe('the address of a Hub', () => {
  it('is https, or http on this computer, without the slash at its end', () => {
    expect(hubAddress(' https://hub.acme.example/ ')).toBe('https://hub.acme.example')
    expect(hubAddress('https://acme.example/radical/')).toBe('https://acme.example/radical')
    expect(hubAddress('http://localhost:8080')).toBe('http://localhost:8080')
    for (const no of ['http://hub.acme.example', 'file:///etc', 'hub.acme.example', '', 7, 'https://me:secret@hub.acme.example', 'https://hub.acme.example/?a=1', 'https://hub.acme.example/#x']) expect(hubAddress(no)).toBeNull()
  })

  it('of radical.json is refused when it is no Hub\'s, naming the file, and written back as it was', () => {
    const parse = (hub: unknown) => parseRepositoryFile(JSON.stringify({ hub, implements: [] }), 'repo/.radical/radical.json')
    for (const no of ['http://hub.acme.example', 'file:///etc/hub', 'acme']) expect(() => parse(no)).toThrow('repo/.radical/radical.json: "hub" is the address of a Hub: an https address (http only on this computer)')
    const file = parse('https://hub.acme.example/')
    expect(file.hub).toBe(HUB)
    expect(parseRepositoryFile(serializeRepositoryFile(file))).toEqual(file)
    expect(parseRepositoryFile('{"implements":[]}').hub).toBeUndefined()
  })
})

describe('reading a Hub', () => {
  it('reads the list and its packs, and asks again after five minutes', async () => {
    const { state, reader } = hub({ 'index.json': [summary('one')], 'concern/one.radical': pack('one') })
    expect(await reader.read(HUB)).toMatchObject({ state: 'read', readAt: '2026-12-22T10:00:00.000Z', concepts: [{ id: 'one' }] })
    expect((await reader.concept(HUB, 'one')).nodes).toHaveLength(1)
    state.files = { 'index.json': [summary('one'), summary('two')], 'concern/one.radical': pack('one', 'corrected') }
    state.clock += HUB_FRESH_MS - 1
    expect((await reader.read(HUB)).concepts).toHaveLength(1)
    expect(state.asked).toHaveLength(2)
    state.clock += 1
    expect((await reader.read(HUB)).concepts.map((c) => c.id)).toEqual(['one', 'two'])
    expect((await reader.concept(HUB, 'one')).nodes[0].label).toBe('corrected')
  })

  it('asks once for two readings at a time, and at once when told to', async () => {
    const { state, reader } = hub({ 'index.json': [summary('one')] })
    await Promise.all([reader.read(HUB), reader.read(HUB)])
    expect(state.asked).toHaveLength(1)
    await reader.read(HUB, true)
    expect(state.asked).toHaveLength(2)
  })

  it('uses what was kept when the Hub is away, with its time, in another program too', async () => {
    const { state, host, reader } = hub({ 'index.json': [summary('one')], 'concern/one.radical': pack('one') })
    await reader.concept(HUB, 'one')
    state.down = true
    state.clock += 24 * 3600 * 1000
    const later = new HubReader(host)
    const reading = await later.read(HUB)
    expect(reading).toMatchObject({ state: 'kept', readAt: '2026-12-22T10:00:00.000Z', concepts: [{ id: 'one' }], problem: 'it does not answer (ENOTFOUND)' })
    expect((await later.concept(HUB, 'one')).nodes).toHaveLength(1)
    expect(hubNote(checkedHub(reading).hub)).toBe('The Hub hub.acme.example was not read: it does not answer (ENOTFOUND). Its packs are used as they were on 2026-12-22 10:00 UTC.')
    // What was kept of one Hub never answers for another.
    expect(await later.read('https://other.example')).toMatchObject({ state: 'none', concepts: [] })
  })

  it('says why with nothing kept, and asks a silent Hub again only after a while', async () => {
    const { state, reader } = hub({})
    expect(await reader.read(HUB)).toMatchObject({ state: 'none', concepts: [], problem: 'it has no catalogue this version reads (/hub/v2/index.json: HTTP 404)' })
    await reader.read(HUB)
    expect(state.asked).toHaveLength(1)
    await expect(reader.pack(HUB, 'one')).rejects.toThrow('The Hub hub.acme.example was not read')
    state.clock += 60_000
    state.files = { 'index.json': [summary('one')] }
    expect((await reader.read(HUB)).state).toBe('read')
  })

  it('takes a web page, a file that is no list and an entry it cannot read for what they are', async () => {
    const { state, reader } = hub({})
    state.answer = { status: 200, type: 'text/html; charset=utf-8', body: '<html>' }
    expect((await reader.read(HUB, true)).problem).toBe('it answered with a web page, not a catalogue')
    state.answer = { status: 200, type: '', body: '{"a":1}' }
    expect((await reader.read(HUB, true)).problem).toBe('its list of packs is no list')
    state.answer = { status: 200, type: '', body: JSON.stringify([summary('one'), summary('bad', { file: '../../secret.radical' }), summary('worse', { concern: undefined }), 7]) }
    expect(await reader.read(HUB, true)).toMatchObject({ state: 'read', concepts: [{ id: 'one' }], problem: '3 of its 4 entries are no pack this version reads and were left out' })
    state.answer = { status: 200, type: '', body: JSON.stringify(pack('another')) }
    await expect(reader.pack(HUB, 'one')).rejects.toThrow('concern/one.radical is no pack this version reads')
  })

  it('fetches nothing from a Hub nobody accepted, and never asks about ours', async () => {
    const accepted = new Set<string>()
    const { state, reader } = hub({ 'index.json': [summary('one')] }, { accepted: (h) => accepted.has(h) })
    const reading = await reader.read(HUB)
    expect(reading).toMatchObject({ state: 'not-accepted', concepts: [] })
    await expect(reader.pack(HUB, 'one')).rejects.toThrow('was not read')
    expect(state.asked).toEqual([])
    expect(hubNote(checkedHub(reading).hub)).toContain('nobody has accepted on this computer')
    await reader.read(DEFAULT_HUB)
    expect(state.asked).toEqual([`${DEFAULT_HUB}/hub/v2/index.json`])
    accepted.add(HUB)
    expect((await reader.read(HUB)).state).toBe('read')
  })

  it('reads on where nothing can be kept', async () => {
    const { reader } = hub({ 'index.json': [summary('one')] }, { kept: () => Promise.reject(new Error('no')), keep: () => Promise.reject(new Error('read-only')) })
    expect((await reader.read(HUB)).state).toBe('read')
  })
})
