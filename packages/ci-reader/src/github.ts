/// <reference lib="dom" />
// Asks GitHub from where the reader runs, a browser or Node: api.github.com, and without a token
// raw.githubusercontent.com for files, which costs none of the limit of requests. Every answer of the API is
// kept with its ETag and asked again conditionally. A token goes to api.github.com only.

export const API = 'https://api.github.com'
export const RAW = 'https://raw.githubusercontent.com'

/** What GitHub says of the limit of requests. */
export interface Limit {
  limit: number | null
  remaining: number | null
  /** When the limit resets, ISO. */
  resetAt: string | null
}

/** GitHub refused because the limit of requests is used up. */
export class LimitReached extends Error {
  /** When the limit resets, ISO. */
  resetAt: string
  constructor(resetAt: string) {
    super(`GitHub's limit of requests is reached until ${resetAt}.`)
    this.resetAt = resetAt
  }
}

/** GitHub wants a token for this (a step's log, a private repository), or refused the one it got. */
export class TokenNeeded extends Error {}

export interface GitHubOptions {
  token?: string
  fetch?: typeof fetch
  now?: () => number
  /** Waits before asking again after a passing failure. */
  wait?: (ms: number) => Promise<void>
}

interface Kept { etag: string | null; data: unknown; at: number }

export interface GitHub {
  readonly hasToken: boolean
  readonly limit: Limit
  /** A GET of the API. Null when it is not there. `fresh` (ms) answers from what is kept when it is that new. */
  api<T = unknown>(path: string, options?: { fresh?: number }): Promise<T | null>
  /** A file of a repository as text. Null when it is not there. */
  file(repo: string, ref: string, path: string): Promise<string | null>
  /** A file GitHub gives as bytes (an artifact of a run, zipped). It needs a token. */
  bytes(path: string): Promise<Uint8Array>
  /** A question in GitHub's graph language, for many files at once. It needs a token. */
  graphql<T = unknown>(query: string, variables?: Record<string, unknown>): Promise<T>
}

export function createGitHub({ token, fetch: fetcher = fetch, now = Date.now, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }: GitHubOptions = {}): GitHub {
  const kept = new Map<string, Kept>()
  const limit: Limit = { limit: null, remaining: null, resetAt: null }
  let closedUntil = 0

  const headers = (extra: Record<string, string> = {}) => ({
    accept: 'application/vnd.github+json',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...extra,
  })

  async function ask(path: string, extra: Record<string, string> = {}): Promise<Response> {
    if (now() < closedUntil) throw new LimitReached(new Date(closedUntil).toISOString())
    // GitHub's own passing failures (502, 503, 504) are asked again, twice at most.
    let answer = await fetcher(`${API}/${path}`, { headers: headers(extra) })
    for (let again = 1; again <= 2 && answer.status >= 502 && answer.status <= 504; again++) {
      await wait(again * 400)
      answer = await fetcher(`${API}/${path}`, { headers: headers(extra) })
    }
    const number = (name: string) => (answer.headers.get(name) === null ? null : Number(answer.headers.get(name)))
    limit.limit = number('x-ratelimit-limit') ?? limit.limit
    limit.remaining = number('x-ratelimit-remaining') ?? limit.remaining
    const reset = number('x-ratelimit-reset')
    if (reset) limit.resetAt = new Date(reset * 1000).toISOString()
    if ((answer.status === 403 || answer.status === 429) && limit.remaining === 0 && reset) {
      closedUntil = reset * 1000
      throw new LimitReached(limit.resetAt!)
    }
    return answer
  }

  async function api<T>(path: string, { fresh = 0 }: { fresh?: number } = {}): Promise<T | null> {
    const have = kept.get(path)
    if (have && now() - have.at < fresh) return have.data as T
    const answer = await ask(path, have?.etag ? { 'if-none-match': have.etag } : {})
    if (answer.status === 304 && have) {
      have.at = now()
      return have.data as T
    }
    if (answer.status === 404) return null
    if (answer.status === 401 || answer.status === 403) throw new TokenNeeded(`GitHub answered ${answer.status} to ${path}`)
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to ${path}`)
    const data = (await answer.json()) as T
    kept.set(path, { etag: answer.headers.get('etag'), data, at: now() })
    return data
  }

  async function file(repo: string, ref: string, path: string): Promise<string | null> {
    if (!token) {
      const answer = await fetcher(`${RAW}/${repo}/${encodeURIComponent(ref)}/${path}`)
      if (answer.status === 404) return null
      if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to the file ${path}`)
      return answer.text()
    }
    const at = `repos/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`
    const have = kept.get(at)
    const answer = await ask(at, { accept: 'application/vnd.github.raw+json', ...(have?.etag ? { 'if-none-match': have.etag } : {}) })
    if (answer.status === 304 && have) return have.data as string
    if (answer.status === 404) return null
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to the file ${path}`)
    const text = await answer.text()
    kept.set(at, { etag: answer.headers.get('etag'), data: text, at: now() })
    return text
  }

  async function bytes(path: string): Promise<Uint8Array> {
    if (!token) throw new TokenNeeded('A file of a run needs a token.')
    const answer = await ask(path)
    if (!answer.ok) throw new TokenNeeded(`GitHub answered ${answer.status} to ${path}`)
    return new Uint8Array(await answer.arrayBuffer())
  }

  async function graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    if (!token) throw new TokenNeeded('GitHub answers this only to a signed-in reader.')
    if (now() < closedUntil) throw new LimitReached(new Date(closedUntil).toISOString())
    const answer = await fetcher(`${API}/graphql`, { method: 'POST', headers: { ...headers(), 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) })
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to a question about the repository`)
    const { data, errors } = (await answer.json()) as { data?: T; errors?: { message: string }[] }
    if (!data) throw new Error(errors?.[0]?.message ?? 'GitHub gave no answer')
    return data
  }

  return { hasToken: Boolean(token), limit, api, file, bytes, graphql }
}
