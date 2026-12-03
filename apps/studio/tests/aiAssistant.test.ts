/**
 * The AI assistant's promises that hold below the UI:
 *
 *   - Cancel aborts the request under way and keeps what the run already made
 *   - the whole model is erased only by reset_diagram, which the assistant is
 *     told to call only when the user asks for it
 *   - an Ollama server the page cannot reach is reported with the
 *     OLLAMA_ORIGINS setting that lets this page in
 *   - the settings, API keys included, are kept in localStorage alone
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runAIPrompt } from '../src/renderer/src/ai/runner'
import { AI_SETTINGS_KEY, defaultAISettings, loadAISettings, saveAISettings } from '../src/renderer/src/ai/settings'
import { ollamaAdapter } from '../src/renderer/src/ai/providers/ollama'
import type { DiagramFacade } from '@radical/common/ai/diagramFacade'
import type { C4Node, C4Relation } from '@radical/common/c4'

type Facade = DiagramFacade & { _nodes: Record<string, C4Node>; _rels: Record<string, C4Relation> }

function makeFacade(extra: Partial<DiagramFacade> = {}): Facade {
  const nodes: Record<string, C4Node> = {}
  const rels: Record<string, C4Relation> = {}
  let seq = 0
  return {
    _nodes: nodes,
    _rels: rels,
    getNodes: () => nodes,
    getRelations: () => rels,
    addNode: (n) => { const id = `n${++seq}`; nodes[id] = { id, ...n }; return id },
    updateNode: (id, u) => { if (nodes[id]) Object.assign(nodes[id], u) },
    removeNode: (id) => { delete nodes[id] },
    addRelation: (r) => { const id = `r${++seq}`; rels[id] = { id, ...r } },
    updateRelation: (id, u) => { if (rels[id]) Object.assign(rels[id], u) },
    removeRelation: (id) => { delete rels[id] },
    ...extra,
  }
}

const labels = (facade: Facade): string[] => Object.values(facade._nodes).map((n) => n.label).sort()

function anthropicSettings() {
  const s = defaultAISettings()
  s.active = 'anthropic'
  s.providers.anthropic.apiKey = 'test-key'
  return s
}

const toolUse = (id: string, name: string, input: unknown) => ({ type: 'tool_use', id, name, input })
const text = (t: string) => ({ type: 'text', text: t })
const answer = (content: unknown[], stop: string): Response => new Response(
  JSON.stringify({ model: 'claude-haiku-4-5', content, stop_reason: stop }),
  { status: 200, headers: { 'content-type': 'application/json' } },
)

afterEach(() => {
  vi.unstubAllGlobals()
  delete (globalThis as { fetch?: unknown }).fetch
})

describe('Cancel while the assistant works', () => {
  it('aborts the request the provider is answering, sends no other, and keeps what the run already added', async () => {
    const facade = makeFacade()
    const cancel = new AbortController()
    let requests = 0
    let secondUnderWay: () => void = () => {}
    const waiting = new Promise<void>((resolve) => { secondUnderWay = resolve })
    ;(globalThis as { fetch?: unknown }).fetch = vi.fn((_url: string, init: RequestInit) => {
      requests++
      // The first round adds an element.
      if (requests === 1) return Promise.resolve(answer([toolUse('c1', 'add_node', { tempId: 't1', type: 'system', label: 'Web App' })], 'tool_use'))
      // The second is never answered: it ends when its signal is aborted, as fetch ends it.
      return new Promise<Response>((_, reject) => {
        init.signal!.addEventListener('abort', () => reject(new DOMException('The user aborted a request.', 'AbortError')), { once: true })
        secondUnderWay()
      })
    })

    const run = runAIPrompt({ prompt: 'Add a web app and a database', settings: anthropicSettings(), diagram: facade, signal: cancel.signal })
    const outcome = run.then(() => 'finished', (err: Error) => err)
    await waiting
    expect(labels(facade)).toEqual(['Web App'])
    // Cancel (Quick Search) and Stop this stage (Radical Forge) abort the run's signal.
    cancel.abort()

    const err = await outcome
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).name).toBe('AbortError')
    expect(requests).toBe(2)
    expect(labels(facade)).toEqual(['Web App'])
  })

  it('pressed while a round\'s changes are applied, it ends the run before the next request', async () => {
    const facade = makeFacade()
    const cancel = new AbortController()
    const fetched = vi.fn(async () => answer([
      toolUse('c1', 'add_node', { tempId: 't1', type: 'system', label: 'Web App' }),
      toolUse('c2', 'add_node', { tempId: 't2', type: 'database', label: 'Orders DB' }),
    ], 'tool_use'))
    ;(globalThis as { fetch?: unknown }).fetch = fetched

    await expect(runAIPrompt({
      prompt: 'Add a web app and a database',
      settings: anthropicSettings(),
      diagram: facade,
      signal: cancel.signal,
      // A Forge step shows each change as it is made: Cancel comes after the first.
      onProgress: (e) => { if (e.type === 'action') cancel.abort() },
    })).rejects.toThrow('Aborted')
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(labels(facade)).toEqual(['Orders DB', 'Web App'])
  })
})

describe('reset_diagram, only on request', () => {
  const shop = (facade: Facade): void => {
    facade.addNode({ type: 'system', label: 'Shop', x: 0, y: 0, width: 240, height: 140, collapsed: false } as Omit<C4Node, 'id'>)
    facade.addNode({ type: 'database', label: 'Orders DB', x: 300, y: 0, width: 240, height: 140, collapsed: false } as Omit<C4Node, 'id'>)
  }
  function script(rounds: Array<{ content: unknown[]; stop: string }>): { bodies: Array<{ system?: unknown; tools?: Array<{ name: string; description: string }> }> } {
    const bodies: Array<{ system?: unknown; tools?: Array<{ name: string; description: string }> }> = []
    let call = 0
    ;(globalThis as { fetch?: unknown }).fetch = vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(init.body as string))
      const round = rounds[Math.min(call++, rounds.length - 1)]
      return answer(round.content, round.stop)
    })
    return { bodies }
  }

  it('tells the model, in the prompt and on the tool, to erase only when the user asks to start from scratch, and a run that does not call it erases nothing', async () => {
    const cleared = vi.fn()
    const facade = makeFacade({ clearDiagram: cleared })
    shop(facade)
    const { bodies } = script([
      { content: [toolUse('c1', 'add_node', { tempId: 't1', type: 'system', label: 'Payments' })], stop: 'tool_use' },
      { content: [text('Added Payments.')], stop: 'end_turn' },
    ])

    const result = await runAIPrompt({ prompt: 'Add a payments system', settings: anthropicSettings(), diagram: facade })

    expect(result.report.errors).toEqual([])
    // What the provider was sent: the rule among the instructions, and on the tool itself.
    expect(JSON.stringify(bodies[0].system)).toContain('reset_diagram erases EVERYTHING. Use ONLY when explicitly asked to start from scratch or replace the whole model')
    const tool = bodies[0].tools!.find((t) => t.name === 'reset_diagram')!
    expect(tool.description).toContain('Use ONLY when the user explicitly asks to start from scratch or replace the whole model')
    // Nothing but that tool erases: the run only added to what was there.
    expect(cleared).not.toHaveBeenCalled()
    expect(labels(facade)).toEqual(['Orders DB', 'Payments', 'Shop'])
  })

  it('erases the model when the model calls reset_diagram, before what the same task adds', async () => {
    const facade = makeFacade()
    const cleared = vi.fn(() => { for (const id of Object.keys(facade._nodes)) delete facade._nodes[id] })
    facade.clearDiagram = cleared
    shop(facade)
    script([
      { content: [toolUse('c1', 'reset_diagram', {}), toolUse('c2', 'add_node', { tempId: 't1', type: 'system', label: 'Library' })], stop: 'tool_use' },
      { content: [text('Started over with Library.')], stop: 'end_turn' },
    ])

    const result = await runAIPrompt({ prompt: 'Start from scratch: a library system', settings: anthropicSettings(), diagram: facade })

    expect(result.report.errors).toEqual([])
    expect(cleared).toHaveBeenCalledTimes(1)
    expect(labels(facade)).toEqual(['Library'])
  })
})

describe('an Ollama server the page cannot reach', () => {
  beforeEach(() => {
    // The page's origin, as the browser gives it.
    vi.stubGlobal('location', { origin: 'https://studio.radical.tools' })
    // A server that is down and one that refuses the origin (CORS) look the same to the page.
    ;(globalThis as { fetch?: unknown }).fetch = vi.fn(async () => { throw new TypeError('Failed to fetch') })
  })

  it('is reported as not reachable, with the OLLAMA_ORIGINS setting that allows this page\'s origin', async () => {
    const err = await ollamaAdapter.chat({ model: 'llama3.1', messages: [{ role: 'user', content: 'ping' }] }, {}).then(() => null, (e: Error) => e)
    expect(err).toBeInstanceOf(Error)
    expect(err!.message).toContain('Cannot reach Ollama at http://localhost:11434.')
    expect(err!.message).toContain('launchctl setenv OLLAMA_ORIGINS "https://studio.radical.tools"')
    expect(err!.message).toContain('Underlying error: Failed to fetch')
  })

  it('names the server set in the settings, and a chat request ends with the same report', async () => {
    const settings = defaultAISettings()
    settings.active = 'ollama'
    settings.providers.ollama.baseUrl = 'http://gpu-box:11434/'
    const facade = makeFacade()
    const err = await runAIPrompt({ prompt: 'Summarize the architecture', settings, diagram: facade }).then(() => null, (e: Error) => e)
    expect(err!.message).toContain('Cannot reach Ollama at http://gpu-box:11434.')
    expect(err!.message).toContain('OLLAMA_ORIGINS "https://studio.radical.tools"')
  })
})

describe('the AI settings are kept in this browser', () => {
  function recordingStorage(): { data: Record<string, string>; getItem(k: string): string | null; setItem(k: string, v: string): void } {
    const data: Record<string, string> = {}
    return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v } }
  }

  it('saves them, API keys included, under one key of localStorage and nowhere else', () => {
    const local = recordingStorage()
    const session = recordingStorage()
    const fetched = vi.fn()
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', session)
    ;(globalThis as { fetch?: unknown }).fetch = fetched

    const settings = defaultAISettings()
    settings.enabled = true
    settings.active = 'openai'
    settings.providers.openai.apiKey = 'sk-secret-123'
    settings.providers.anthropic.apiKey = 'sk-ant-secret-456'
    saveAISettings(settings)

    expect(Object.keys(local.data)).toEqual([AI_SETTINGS_KEY])
    expect(AI_SETTINGS_KEY).toBe('radical-ai-settings')
    const stored = JSON.parse(local.data[AI_SETTINGS_KEY])
    expect(stored.providers.openai.apiKey).toBe('sk-secret-123')
    expect(stored.providers.anthropic.apiKey).toBe('sk-ant-secret-456')
    // No other store, no request.
    expect(session.data).toEqual({})
    expect(fetched).not.toHaveBeenCalled()
    // Read back from the same place.
    expect(loadAISettings()).toEqual(settings)
    expect(fetched).not.toHaveBeenCalled()
  })

  it('has no settings where the browser gives no localStorage', () => {
    vi.stubGlobal('localStorage', undefined)
    const settings = defaultAISettings()
    settings.providers.openai.apiKey = 'sk-secret-123'
    saveAISettings(settings)
    expect(loadAISettings().providers.openai.apiKey).toBe('')
  })
})
