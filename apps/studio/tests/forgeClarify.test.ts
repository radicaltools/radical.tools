/**
 * Radical Forge's clarify call in Studio: one cheap, tool-less provider call
 * whose answer is parsed by @radical/common/ai/forge (tested there).
 */
import { describe, it, expect, vi } from 'vitest'

describe('askClarifyingQuestions', () => {
  it('returns both the parsed questions and the usage from the underlying chat call — this is real spend even though it never touches the diagram', async () => {
    vi.resetModules()
    vi.doMock('../src/renderer/src/ai/registry', () => ({
      getAdapter: () => ({
        id: 'anthropic',
        label: 'Claude',
        defaultModel: 'claude-x',
        chat: vi.fn(async () => ({
          content: [{ type: 'text', text: '[{"id":"auth","question":"Which auth?","kind":"text"}]' }],
          stopReason: 'end_turn',
          usage: { inputTokens: 300, outputTokens: 20 },
        })),
      }),
    }))
    const { askClarifyingQuestions } = await import('../src/renderer/src/ai/forgeClarify')
    const settings = { enabled: true, active: 'anthropic', providers: { anthropic: { apiKey: 'x' }, ollama: {}, openai: {}, gemini: {} } } as any

    const result = await askClarifyingQuestions('Requirements', 'desc', settings)

    expect(result.questions).toEqual([{ id: 'auth', question: 'Which auth?', kind: 'text' }])
    expect(result.usage).toEqual({ inputTokens: 300, outputTokens: 20 })
    vi.doUnmock('../src/renderer/src/ai/registry')
  })

  it('asks no concern pack: the clarify prompt is the stage\'s own, and the Hub check before and after C4 brings the packs in (Hub check before and after C4)', async () => {
    vi.resetModules()
    const chat = vi.fn(async () => ({ content: [{ type: 'text', text: '[]' }], stopReason: 'end_turn' }))
    vi.doMock('../src/renderer/src/ai/registry', () => ({ getAdapter: () => ({ id: 'anthropic', label: 'Claude', defaultModel: 'claude-x', chat }) }))
    const { askClarifyingQuestions } = await import('../src/renderer/src/ai/forgeClarify')
    const settings = { enabled: true, active: 'anthropic', providers: { anthropic: { apiKey: 'x' }, ollama: {}, openai: {}, gemini: {} } } as any
    const result = await askClarifyingQuestions('Requirements', 'Ticket sales', settings)
    vi.doUnmock('../src/renderer/src/ai/registry')
    const prompt = (chat.mock.calls[0] as any)[0].messages[0].content as string
    expect(result.questions).toEqual([])
    expect(prompt).not.toContain('concern pack')
    expect(prompt).not.toContain('System profile')
  })

  it('the Hub check\'s call reads the AI\'s scope answers, proposed packs and pack answers, drops an answer that quotes no words of the description, and proposes nothing from an answer it cannot read', async () => {
    const packs = [
      { id: 'concern-authentication', name: 'Authentication', description: 'Who is calling.', concern: { id: 'authentication', trigger: 'LIST NODES', why: 'w', group: 'security' }, templateParams: [] },
    ] as any[]
    const settings = { enabled: true, active: 'anthropic', providers: { anthropic: { apiKey: 'x' }, ollama: {}, openai: {}, gemini: {} } } as any
    const ask = async (text: string) => {
      vi.resetModules()
      const chat = vi.fn(async () => ({ content: [{ type: 'text', text }], stopReason: 'end_turn', usage: { inputTokens: 50, outputTokens: 5 } }))
      vi.doMock('../src/renderer/src/ai/registry', () => ({ getAdapter: () => ({ id: 'anthropic', label: 'Claude', defaultModel: 'claude-x', chat }) }))
      const { askHubCheck } = await import('../src/renderer/src/ai/forgeClarify')
      const result = await askHubCheck('Check what the model needs from the Hub', packs, 'Readers reserve a book online and sign in with their card.', settings)
      vi.doUnmock('../src/renderer/src/ai/registry')
      return { result, call: (chat.mock.calls[0] as any)[0] }
    }
    const { result, call } = await ask(JSON.stringify({
      scope: [{ group: 'security', key: 'EXPOSURE', answer: 'known', because: 'Readers reserve' }, { group: 'security', key: 'DATA', answer: 'special', because: 'the model holds 112 elements' }],
      packs: [{ id: 'concern-authentication', because: 'readers reserve online' }, { id: 'concern-nope', because: 'x' }],
      answers: [{ pack: 'concern-authentication', key: 'IDENTITY', answer: 'idp', because: 'sign in' }],
    }))
    expect(call.model).toBe('claude-x')
    expect(call.messages[0].content).toBe('Check what the model needs from the Hub')
    expect(result.proposal.scope).toEqual([{ group: 'security', key: 'EXPOSURE', answer: 'known', because: 'Readers reserve' }])
    expect(result.proposal.packs).toEqual([{ id: 'concern-authentication', because: 'readers reserve online' }])
    expect(result.proposal.answers).toHaveLength(1)
    expect(result.usage).toEqual({ inputTokens: 50, outputTokens: 5 })
    expect((await ask('I would rather not.')).result.proposal).toEqual({ scope: [], packs: [], answers: [] })
  })
})
