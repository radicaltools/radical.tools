// #398: in the desktop app the AI providers are reached through the host
// (its main process), not the page's fetch, which a provider without CORS
// headers refuses from a page loaded from a file ("Failed to fetch").
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HttpRequest, HttpResponse } from '@radical/host-bridge'
import { getAdapter } from '../src/renderer/src/ai/registry'
import { httpRequest } from '@radical/host-bridge/http'
import { DESKTOP_CSP } from '../src/main/csp'

const g = globalThis as unknown as { electronAPI?: { httpRequest?: (req: HttpRequest) => Promise<HttpResponse> } }
afterEach(() => { delete g.electronAPI; vi.restoreAllMocks() })

const cfg = { apiKey: 'sk-test', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }
const okBody = JSON.stringify({ model: 'deepseek-chat', choices: [{ message: { content: 'Hello.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 2 } })

describe('AI providers in the desktop app (#398)', () => {
  it('an OpenAI-compatible provider is called through the host, not the page\'s fetch', async () => {
    const pageFetch = vi.spyOn(globalThis, 'fetch')
    const hostRequest = vi.fn(async (): Promise<HttpResponse> => ({ status: 200, statusText: 'OK', headers: { 'content-type': 'application/json' }, body: okBody }))
    g.electronAPI = { httpRequest: hostRequest }
    const res = await getAdapter('openai').chat({ model: 'deepseek-chat', messages: [{ role: 'user', content: 'Hi' }] }, cfg)
    expect(res.content).toEqual([{ type: 'text', text: 'Hello.' }])
    expect(pageFetch).not.toHaveBeenCalled()
    const req = hostRequest.mock.calls[0][0] as HttpRequest
    expect(req).toMatchObject({ url: 'https://api.deepseek.com/v1/chat/completions', method: 'POST' })
    expect(req.headers).toMatchObject({ Authorization: 'Bearer sk-test', 'Content-Type': 'application/json' })
    expect(JSON.parse(req.body!)).toMatchObject({ model: 'deepseek-chat' })
  })

  it('a provider\'s error answers as from fetch, and Cancel stops waiting at once', async () => {
    g.electronAPI = { httpRequest: async () => ({ status: 401, statusText: 'Unauthorized', headers: {}, body: '{"error":{"message":"bad key"}}' }) }
    await expect(getAdapter('openai').chat({ model: 'm', messages: [{ role: 'user', content: 'Hi' }] }, cfg)).rejects.toThrow('OpenAI HTTP 401: {"error":{"message":"bad key"}}')
    g.electronAPI = { httpRequest: () => new Promise(() => {}) }
    const ctl = new AbortController()
    const run = getAdapter('openai').chat({ model: 'm', messages: [{ role: 'user', content: 'Hi' }], signal: ctl.signal }, cfg)
    ctl.abort()
    await expect(run).rejects.toThrow('cancelled')
  })

  it('without the host (a browser, VS Code) the page fetches, as before', async () => {
    const pageFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(okBody, { status: 200 }))
    await getAdapter('openai').chat({ model: 'm', messages: [{ role: 'user', content: 'Hi' }] }, cfg)
    expect(pageFetch).toHaveBeenCalledOnce()
  })

  it('the main process makes the request: http(s), GET or POST, the answer whole', async () => {
    const server = http.createServer((req, res) => {
      let body = ''
      req.on('data', (c) => { body += c })
      req.on('end', () => { res.writeHead(201, { 'content-type': 'application/json', 'x-echo': req.headers['x-key'] as string }); res.end(JSON.stringify({ method: req.method, body })) })
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/chat`
      const answer = await httpRequest({ url, method: 'POST', headers: { 'x-key': 'k1' }, body: '{"a":1}' })
      expect(answer).toMatchObject({ status: 201, headers: expect.objectContaining({ 'x-echo': 'k1' }) })
      expect(JSON.parse(answer.body)).toEqual({ method: 'POST', body: '{"a":1}' })
      await expect(httpRequest({ url: 'file:///etc/passwd', method: 'GET' })).rejects.toThrow('Only http and https addresses')
      await expect(httpRequest({ url, method: 'PUT' as 'POST' })).rejects.toThrow('Only GET and POST')
    } finally {
      server.close()
    }
  })

  it('the desktop page may connect out: its CSP has connect-src', () => {
    expect(DESKTOP_CSP).toContain("connect-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:*")
    expect(DESKTOP_CSP).toContain("default-src 'self'")
  })
})
