import { describe, expect, it } from 'vitest'
import { LimitReached, createGitHub } from '../src/github'
import { fakeGitHub } from './fake'

describe('createGitHub', () => {
  it('reads a file of a public repository from the raw files, with no authorization', async () => {
    const { fetch, calls } = fakeGitHub({ 'raw:acme/shop/main/package.json': { text: '{"name":"shop"}' } })
    expect(await createGitHub({ fetch }).file('acme/shop', 'main', 'package.json')).toBe('{"name":"shop"}')
    expect(calls).toEqual([{ url: 'https://raw.githubusercontent.com/acme/shop/main/package.json', headers: {}, body: null }])
  })

  it('sends a token to the API only, and reads files through the API with it', async () => {
    const { fetch, calls } = fakeGitHub({ 'api:repos/acme/shop': { json: { default_branch: 'main' } }, 'api:repos/acme/shop/contents/package.json?ref=main': { text: '{}' } })
    const gh = createGitHub({ fetch, token: 'example-token' })
    await gh.api('repos/acme/shop')
    await gh.file('acme/shop', 'main', 'package.json')
    expect(calls.map((c) => c.headers.authorization)).toEqual(['Bearer example-token', 'Bearer example-token'])
    expect(calls.every((c) => c.url.startsWith('https://api.github.com/'))).toBe(true)
    expect(calls.some((c) => c.url.includes('raw.githubusercontent.com'))).toBe(false)
  })

  it('asks again with the ETag it keeps, and reuses the answer GitHub says is unchanged', async () => {
    let asked = 0
    const { fetch, calls } = fakeGitHub({ 'api:repos/acme/shop/pulls': () => (asked++ === 0 ? { json: [{ number: 1 }], headers: { etag: 'abc' } } : { status: 304 }) })
    const gh = createGitHub({ fetch })
    const first = await gh.api('repos/acme/shop/pulls')
    const second = await gh.api('repos/acme/shop/pulls')
    expect(calls[0].headers['if-none-match']).toBeUndefined()
    expect(calls[1].headers['if-none-match']).toBe('abc')
    expect(second).toBe(first)
    expect(second).toEqual([{ number: 1 }])
  })

  it('asks again when GitHub fails in passing', async () => {
    let asked = 0
    const { fetch } = fakeGitHub({ 'api:repos/acme/shop': () => (asked++ === 0 ? { status: 502, text: 'Bad Gateway' } : { json: { default_branch: 'main' } }) })
    expect(await createGitHub({ fetch, wait: async () => {} }).api('repos/acme/shop')).toEqual({ default_branch: 'main' })
    expect(asked).toBe(2)
  })

  it('asks nothing more once the limit of requests is used up, until it resets', async () => {
    const reset = Date.parse('2026-12-03T12:00:00Z') / 1000
    let time = Date.parse('2026-12-03T11:30:00Z')
    let used = true
    const { fetch, calls } = fakeGitHub({ 'api:repos/acme/shop': () => (used ? { status: 403, json: { message: 'API rate limit exceeded' }, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) } } : { json: { default_branch: 'main' } }) })
    const gh = createGitHub({ fetch, now: () => time })
    await expect(gh.api('repos/acme/shop')).rejects.toMatchObject({ resetAt: '2026-12-03T12:00:00.000Z' })
    await expect(gh.api('repos/acme/shop')).rejects.toBeInstanceOf(LimitReached)
    // The second time GitHub was not asked: it would only count against the limit.
    expect(calls).toHaveLength(1)
    time = Date.parse('2026-12-03T12:00:01Z')
    used = false
    expect(await gh.api('repos/acme/shop')).toEqual({ default_branch: 'main' })
    expect(calls).toHaveLength(2)
  })
})
