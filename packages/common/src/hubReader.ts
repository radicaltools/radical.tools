// ─── The reader of a Hub ─────────────────────────────────────────────────────
//
// A Hub is an address (ADR One Hub address, read live): static files, the list
// of the packs at <address>/hub/v2/index.json and each pack beside it. The
// project names it in .radical/radical.json ("hub"); hub.radical.tools is the
// Hub of one that names none. Studio, the CLI and the MCP server all read it
// here: each only says how it fetches, where it keeps what was read last, and
// which Hubs the person has accepted. No other module names the catalogue's
// address (tools/ci/oneHub.test.mjs).
//
// No Node and no browser imports: the renderer and the Node programs share it.

import { concernPacks, type ConcernPack } from './concerns'
import { HUB_DIR, HUB_INDEX_FILE, docToConcept, type HubConcept, type HubConceptSummary, type HubRadicalDoc } from './hubFormat'

/** The Hub of a project that names none. */
export const DEFAULT_HUB = 'https://hub.radical.tools'

/** The environment variable that names the Hub of a project that names none,
 *  for development and tests. */
export const HUB_ENV = 'RADICAL_HUB'

/** What was read last, beside the model (its .state/, out of version control). */
export const KEPT_HUB_FILE = '.state/hub.json'

/** How long a running program uses what it read. */
export const HUB_FRESH_MS = 5 * 60 * 1000
/** How long one that got no answer waits before it asks again. */
const HUB_RETRY_MS = 30 * 1000
/** How long a Hub may take to answer. */
export const HUB_TIMEOUT_MS = 8000
/** The largest answer read: ours is under 100 KB. */
const HUB_MAX_CHARS = 8_000_000

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** What a Hub's address has to be, for the messages. */
export const HUB_ADDRESS_RULE = 'an https address (http only on this computer), such as https://hub.example.com'

/** `text` as a Hub's address, without the slash at its end; null when it is
 *  none: https, or http on this computer, with no sign-in, query or fragment. */
export function hubAddress(text: unknown): string | null {
  if (typeof text !== 'string') return null
  let url: URL
  try { url = new URL(text.trim()) } catch { return null }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))) return null
  if (url.username || url.password || url.search || url.hash) return null
  return (url.origin + url.pathname).replace(/\/+$/, '')
}

/** A Hub's address as people read it: without https://. */
export const hubName = (hub: string): string => hub.replace(/^https:\/\//, '')

/** What a program keeps of a Hub: the list, and the packs it opened. */
export interface KeptHub {
  hub: string
  /** When the list was read (ISO). */
  readAt: string
  concepts: HubConceptSummary[]
  packs: Record<string, HubRadicalDoc>
}

/** What a tool answers of a Hub.
 *  `read`: from the Hub, now or minutes ago. `kept`: it did not answer, so
 *  what was read last. `none`: it did not answer and nothing is kept.
 *  `not-accepted`: nothing was fetched, the person has not accepted it.
 *  `no-address`: which Hub the project uses could not be told (Studio, which
 *  goes on where the CLI stops); `hub` is then ''. */
export interface HubReading {
  hub: string
  state: 'read' | 'kept' | 'none' | 'not-accepted' | 'no-address'
  concepts: HubConceptSummary[]
  /** When the list was read (ISO); with `read` and `kept`. */
  readAt?: string
  /** Why it is not `read`, as a clause; the entries left out with `read`. */
  problem?: string
}

/** What a program answers to a request, however it makes it. */
export interface HubAnswer { status: number; type: string; body: string }

export interface HubReaderHost {
  /** GETs `url`; rejects when there is no answer. */
  get(url: string, signal: AbortSignal): Promise<HubAnswer>
  /** Whether the person accepted `hub`; not asked of a Hub in `ours`. */
  accepted(hub: string): boolean | Promise<boolean>
  /** Hubs that need no accepting; DEFAULT_HUB when left out. */
  ours?: string[]
  /** What was kept last of `hub`, as text; null when nothing was. A copy of
   *  another Hub counts as none, and so does a failure. */
  kept?(hub: string): Promise<string | null>
  keep?(text: string, hub: string): Promise<void>
  now?(): number
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown): v is string => typeof v === 'string'
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every(text)
const objects = (v: unknown): v is Array<Record<string, unknown>> => Array.isArray(v) && v.every(isObject)

const hasTexts = (v: unknown, ...keys: string[]): boolean => isObject(v) && keys.every((k) => text(v[k]))

/** The path of a pack in its Hub: one folder and a file, nothing that leads
 *  out of the catalogue. */
const PACK_FILE = /^[\w-]+\/[\w-][\w.-]*\.radical$/

/** Whether an entry of a Hub's list is one the tools can show and search. */
function isSummary(v: unknown): v is HubConceptSummary {
  if (!isObject(v) || !hasTexts(v, 'id', 'name', 'description', 'category', 'file') || !texts(v.tags)) return false
  if (!/^[\w-]+$/.test(v.id as string) || !PACK_FILE.test(v.file as string) || !isObject(v.preview) || !texts(v.rootTypes)) return false
  if (v.templateParams !== undefined && !(objects(v.templateParams) && v.templateParams.every((p) => hasTexts(p, 'key', 'label')))) return false
  return v.concern === undefined ? v.category !== 'concern' : hasTexts(v.concern, 'id', 'trigger', 'why', 'group')
}

/** Whether a pack's file is a document whose elements can be brought in. */
const isPack = (v: unknown, id: string): v is HubRadicalDoc =>
  isObject(v) && isObject(v.hub) && v.hub.id === id && objects(v.nodes) && v.nodes.every((n) => text(n.id) && text(n.type)) &&
  (v.relations === undefined || objects(v.relations))

/** What was kept, when it is of `hub`; null for anything else. */
function parseKept(content: string | null, hub: string): KeptHub | null {
  if (!content) return null
  let raw: unknown
  try { raw = JSON.parse(content) } catch { return null }
  if (!isObject(raw) || raw.hub !== hub || !text(raw.readAt) || Number.isNaN(Date.parse(raw.readAt)) || !Array.isArray(raw.concepts)) return null
  const packs = isObject(raw.packs) ? Object.fromEntries(Object.entries(raw.packs).filter(([id, doc]) => isPack(doc, id))) as Record<string, HubRadicalDoc> : {}
  return { hub, readAt: raw.readAt, concepts: raw.concepts.filter(isSummary), packs }
}

/** Reads Hubs for one program (or one model of it). */
export class HubReader {
  private memory: { kept: KeptHub; at: number; leftOut?: string } | null = null
  private failure: { hub: string; reading: HubReading; at: number } | null = null
  private reading: { hub: string; promise: Promise<HubReading> } | null = null
  /** Packs fetched since the list was read. */
  private fetched = new Set<string>()

  constructor(private readonly host: HubReaderHost) {}

  private now(): number { return this.host.now?.() ?? Date.now() }

  private async accepted(hub: string): Promise<boolean> {
    return hub === DEFAULT_HUB || !!this.host.ours?.includes(hub) || await this.host.accepted(hub)
  }

  /** The list of `hub`'s packs. `again`: ask it even when it was read, or
   *  did not answer, a moment ago. Never rejects. */
  async read(hub: string, again = false): Promise<HubReading> {
    if (!(await this.accepted(hub))) return { hub, state: 'not-accepted', concepts: [], problem: 'nobody has accepted it on this computer' }
    if (!again && this.memory?.kept.hub === hub && this.now() - this.memory.at < HUB_FRESH_MS) return this.fromMemory()
    if (!again && this.failure?.hub === hub && this.now() - this.failure.at < HUB_RETRY_MS) return this.failure.reading
    if (this.reading?.hub === hub) return this.reading.promise
    const promise = this.readNow(hub).finally(() => { if (this.reading?.promise === promise) this.reading = null })
    this.reading = { hub, promise }
    return promise
  }

  private fromMemory(): HubReading {
    const { kept, leftOut } = this.memory!
    return { hub: kept.hub, state: 'read', concepts: kept.concepts, readAt: kept.readAt, ...(leftOut ? { problem: leftOut } : {}) }
  }

  private async readNow(hub: string): Promise<HubReading> {
    const before = this.memory?.kept.hub === hub ? this.memory.kept : await this.keptOf(hub)
    try {
      const raw = await this.json(hub, HUB_INDEX_FILE)
      if (!Array.isArray(raw)) throw new Error('its list of packs is no list')
      const concepts = raw.filter(isSummary)
      const left = raw.length - concepts.length
      if (left && !concepts.length) throw new Error('no entry of its list is a pack this version reads')
      this.memory = {
        kept: { hub, readAt: new Date(this.now()).toISOString(), concepts, packs: before?.packs ?? {} }, at: this.now(),
        ...(left ? { leftOut: `${left} of its ${raw.length} entries ${left === 1 ? 'is' : 'are'} no pack this version reads and ${left === 1 ? 'was' : 'were'} left out` } : {}),
      }
      this.failure = null
      this.fetched.clear()
      await this.save()
      return this.fromMemory()
    } catch (error) {
      const problem = (error as Error).message
      const reading: HubReading = before
        ? { hub, state: 'kept', concepts: before.concepts, readAt: before.readAt, problem }
        : { hub, state: 'none', concepts: [], problem }
      this.failure = { hub, reading, at: this.now() }
      return reading
    }
  }

  /** The document of one pack of `hub`, from the Hub or as kept. Rejects
   *  with why when there is neither. */
  async pack(hub: string, id: string): Promise<HubRadicalDoc> {
    const { concepts, state, problem } = await this.read(hub)
    const summary = concepts.find((c) => c.id === id)
    if (!summary) throw new Error(state === 'read' || state === 'kept' ? `The Hub ${hubName(hub)} has no pack "${id}"` : `The Hub ${hubName(hub)} was not read: ${problem}`)
    const kept = (this.memory?.kept.hub === hub ? this.memory.kept : await this.keptOf(hub))?.packs[id]
    if (kept && (state === 'kept' || this.fetched.has(id))) return kept
    try {
      const raw = await this.json(hub, summary.file)
      if (!isPack(raw, id)) throw new Error(`${summary.file} is no pack this version reads`)
      if (this.memory?.kept.hub === hub) {
        this.memory.kept.packs[id] = raw
        this.fetched.add(id)
        await this.save()
      }
      return raw
    } catch (error) {
      if (kept) return kept
      throw because(error, `The pack "${id}" was not read from ${hubName(hub)}: ${(error as Error).message}`)
    }
  }

  async concept(hub: string, id: string): Promise<HubConcept> {
    return docToConcept(await this.pack(hub, id))
  }

  private async keptOf(hub: string): Promise<KeptHub | null> {
    return parseKept(await this.host.kept?.(hub).catch(() => null) ?? null, hub)
  }

  /** Keeping is for a day without the Hub: a folder that cannot be written
   *  (a read-only checkout) never fails the reading. */
  private async save(): Promise<void> {
    if (this.memory) await this.host.keep?.(JSON.stringify(this.memory.kept), this.memory.kept.hub).catch(() => undefined)
  }

  private async json(hub: string, path: string): Promise<unknown> {
    const signal = AbortSignal.timeout(HUB_TIMEOUT_MS)
    let answer: HubAnswer
    try {
      answer = await Promise.race([
        this.host.get(`${hub}/${HUB_DIR}/${path}`, signal),
        // A host that cannot stop its request still gives up in time.
        new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })),
      ])
    } catch (error) {
      throw because(error, signal.aborted ? `it did not answer within ${HUB_TIMEOUT_MS / 1000} seconds` : `it does not answer (${reasonOf(error)})`)
    }
    if (answer.status === 404 || answer.status === 403) throw new Error(path === HUB_INDEX_FILE ? `it has no catalogue this version reads (/${HUB_DIR}/${HUB_INDEX_FILE}: HTTP ${answer.status})` : `it has no ${path} (HTTP ${answer.status})`)
    if (answer.status < 200 || answer.status > 299) throw new Error(`it answered HTTP ${answer.status}`)
    // A sign-in page, or a site that answers every address with its own page.
    if (/\bhtml\b/i.test(answer.type)) throw new Error('it answered with a web page, not a catalogue')
    if (answer.body.length > HUB_MAX_CHARS) throw new Error('its answer is too large')
    try { return JSON.parse(answer.body) } catch { throw new Error('its answer is no JSON') }
  }
}

/** An error that says `message` and keeps the one it comes from. */
const because = (cause: unknown, message: string): Error => Object.assign(new Error(message), { cause })

/** The system's reason of a failed request, which fetch hides in `cause`. */
function reasonOf(error: unknown): string {
  const cause = (error as { cause?: { code?: string; message?: string } })?.cause
  return cause?.code ?? cause?.message ?? (error as Error)?.message ?? String(error)
}

/** A fetch as the reader's `get`. */
export const hubGet = (fetchImpl: typeof fetch = fetch): HubReaderHost['get'] => async (url, signal) => {
  const res = await fetchImpl(url, { signal, headers: { accept: 'application/json' }, cache: 'no-cache' } as RequestInit)
  return { status: res.status, type: res.headers.get('content-type') ?? '', body: await res.text() }
}

/** What radical check needs to know of the Hub (CheckOptions). */
export interface CheckedHub { hub: string; state: HubReading['state']; readAt?: string; problem?: string }

/** A reading as radical check takes it: the packs, and the Hub they are of. */
export const checkedHub = ({ hub, state, readAt, problem, concepts }: HubReading): { concerns: ConcernPack[]; hub: CheckedHub } =>
  ({ concerns: concernPacks(concepts), hub: { hub, state, ...(readAt ? { readAt } : {}), ...(problem ? { problem } : {}) } })

/** Whether the packs of the Hub are known, so an empty list of findings means there are none. */
export const hubKnown = (hub: Pick<CheckedHub, 'state'> | undefined): boolean => !hub || hub.state === 'read' || hub.state === 'kept'

const when = (iso: string): string => iso.slice(0, 16).replace('T', ' ') + ' UTC'

/** A sentence about the Hub for a person or an agent; '' when it was read
 *  whole, which needs none. */
export function hubNote({ hub, state, readAt, problem }: CheckedHub): string {
  const name = hubName(hub)
  switch (state) {
    case 'read': return problem ? `The Hub ${name}: ${problem}.` : ''
    case 'kept': return `The Hub ${name} was not read: ${problem}. Its packs are used as they were on ${when(readAt!)}.`
    case 'none': return `Open decisions were not checked: the Hub ${name} was not read: ${problem}.`
    case 'no-address': return `Open decisions were not checked: ${problem}.`
    case 'not-accepted': return `Open decisions were not checked: this project names the Hub ${name}, which nobody has accepted on this computer. The texts of its packs go into the model and to your AI agent. Accept it with radical hub trust (for the CLI and the MCP server), or in Studio for Studio.`
  }
}
