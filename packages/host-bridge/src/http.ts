// ─── HTTP requests for the page, made by its host ───────────────────────────
// The desktop app's page is loaded from a file: its own fetch to an AI
// provider is a cross-origin request from "null", which a provider that sends
// no CORS headers refuses ("Failed to fetch", #398); VS Code's page may fetch
// nothing at all. The main process, or the extension, makes it instead, as a
// server would, for http(s) addresses only.

import type { HttpRequest, HttpResponse } from './index'

type FetchLike = (url: string, init: { method: string; headers?: Record<string, string>; body?: string }) => Promise<Response>

/** Makes `req` with `fetchImpl` (Electron's net.fetch in the app). */
export async function httpRequest(req: HttpRequest, fetchImpl: FetchLike = fetch): Promise<HttpResponse> {
  let url: URL
  try { url = new URL(req.url) } catch { throw new Error(`Not an address: ${String(req.url)}`) }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`Only http and https addresses are fetched, not ${url.protocol}`)
  if (req.method !== 'GET' && req.method !== 'POST') throw new Error(`Only GET and POST are made, not ${String(req.method)}`)
  const res = await fetchImpl(url.toString(), { method: req.method, headers: req.headers, ...(req.method === 'POST' ? { body: req.body } : {}) })
  const headers: Record<string, string> = {}
  res.headers.forEach((value, key) => { headers[key] = value })
  return { status: res.status, statusText: res.statusText, headers, body: await res.text() }
}
