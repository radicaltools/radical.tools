// ─── How the provider adapters reach their API ──────────────────────────────
// In the desktop app the host makes the request from its main process
// (host().httpRequest): the page is a file, and a provider that sends no CORS
// headers refused its fetch as "Failed to fetch" (#398). In a browser and in
// VS Code the page fetches, as before.

import { host } from '../../platform/host'

/** fetch for an AI provider's API: through the host when it makes requests. */
export async function providerFetch(url: string, init: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string; signal?: AbortSignal }): Promise<Response> {
  const request = host().httpRequest
  if (!request) return fetch(url, init)
  if (init.signal?.aborted) throw new DOMException('The request was cancelled.', 'AbortError')
  const answer = request({ url, method: init.method, headers: init.headers, body: init.body })
  // Cancel answers at once; the main process's request runs out on its own.
  const cancelled = new Promise<never>((_, reject) => {
    init.signal?.addEventListener('abort', () => reject(new DOMException('The request was cancelled.', 'AbortError')), { once: true })
  })
  const res = await Promise.race([answer, cancelled])
  // A status with no body (204, 304) takes none.
  const body = res.status === 204 || res.status === 304 ? null : res.body
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers })
}
