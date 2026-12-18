import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fetchDependency, isAddress, repoAddress } from '../src/gitDeps'

let dir: string
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'radical-git-deps-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

describe('the address of a dependency', () => {
  it('is a URL or user@host:path; anything else is a path', () => {
    expect(isAddress('https://example.com/a.git')).toBe(true)
    expect(isAddress('git@example.com:team/a.git')).toBe(true)
    expect(isAddress('../shop')).toBe(false)
    expect(isAddress('C:\\repos\\shop')).toBe(false)
  })

  it('is never an option of git', async () => {
    expect(isAddress('--upload-pack=x@y:')).toBe(false)
    expect(repoAddress('--upload-pack=x@y:', dir)).toBe(join(dir, '--upload-pack=x@y:'))
    await expect(fetchDependency({ name: 'bad', repo: '--upload-pack=x@y:', ref: 'main', path: '.radical/model' }, dir, { cacheDir: join(dir, 'cache') })).rejects.toThrow(/dependency bad/)
  })
})
