import { describe, expect, it } from 'vitest'
import { GITHUB_TOKEN_KEY, githubProblem, githubToken, keepGithubToken } from '../src/renderer/src/persistence/github'
import { LimitReached, NotFound, TokenNeeded } from '@radical/ci-reader'

function storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & { kept: Map<string, string> } {
  const kept = new Map<string, string>()
  return { kept, getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) }
}

describe('the token for GitHub', () => {
  it('is kept in this browser, used again, and can be forgotten', () => {
    const browser = storage()
    expect(githubToken(browser)).toBe(null)
    keepGithubToken('  example-token \n', browser)
    expect([...browser.kept]).toEqual([[GITHUB_TOKEN_KEY, 'example-token']])
    expect(githubToken(browser)).toBe('example-token')
    keepGithubToken(null, browser)
    expect(githubToken(browser)).toBe(null)
    expect(browser.kept.size).toBe(0)
  })

  it('lasts for the page where storage refuses it', () => {
    const refusing = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') }, removeItem: () => { throw new Error('denied') } }
    expect(() => keepGithubToken('example-token', refusing)).not.toThrow()
    expect(githubToken(refusing)).toBe(null)
  })

  it('says why GitHub did not give what was asked', () => {
    expect(githubProblem(new NotFound('GitHub has no repository acme/none, or it is private and needs a token.'))).toMatch(/no repository acme\/none/)
    expect(githubProblem(new LimitReached('2026-12-03T12:00:00.000Z'))).toMatch(/limit of requests is used up until .+ A token lifts it\./)
    expect(githubProblem(new TokenNeeded('403'))).toMatch(/asks for a token/)
  })
})
