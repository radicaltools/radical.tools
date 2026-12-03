// A GitHub that answers from a table, and remembers what it was asked.
import { API, RAW } from '../src/github'

export interface Answer { status?: number; json?: unknown; text?: string; bytes?: Uint8Array; headers?: Record<string, string> }
export interface Call { url: string; headers: Record<string, string>; body: string | null }
type Route = Answer | ((call: Call) => Answer)

/** Routes are `api:<path>` and `raw:<repo>/<ref>/<path>`; anything else is not there (404). */
export function fakeGitHub(routes: Record<string, Route>) {
  const calls: Call[] = []
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]))
    const call = { url, headers, body: typeof init?.body === 'string' ? init.body : null }
    calls.push(call)
    const key = url.startsWith(`${API}/`) ? `api:${url.slice(API.length + 1)}` : url.startsWith(`${RAW}/`) ? `raw:${url.slice(RAW.length + 1)}` : url
    const route = routes[key]
    const { status = 200, json, text, bytes, headers: answered = {} } = route === undefined ? { status: 404, json: { message: 'Not Found' } } : typeof route === 'function' ? route(call) : route
    const body = status === 304 ? null : bytes ? (bytes as BodyInit) : text ?? JSON.stringify(json ?? null)
    return new Response(body, { status, headers: { 'x-ratelimit-limit': '60', 'x-ratelimit-remaining': '59', ...answered } })
  }) as typeof globalThis.fetch
  return { fetch, calls, routes }
}
