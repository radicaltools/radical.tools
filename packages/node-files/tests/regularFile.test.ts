import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NotARegularFile, readRegularFile, writeRegularFile } from '../src/regularFile'

let dir: string
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'radical-regular-file-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

describe('a file that may not be a link', () => {
  it('is read, or null when there is none', async () => {
    await writeFile(join(dir, 'a.json'), 'text ł')
    expect(await readRegularFile(join(dir, 'a.json'))).toBe('text ł')
    expect(await readRegularFile(join(dir, 'b.json'))).toBeNull()
  })

  it('is made, or written over whole', async () => {
    await writeRegularFile(join(dir, 'a.json'), 'a longer text')
    await writeRegularFile(join(dir, 'a.json'), 'short')
    expect(await readFile(join(dir, 'a.json'), 'utf8')).toBe('short')
  })

  it('is refused as a link, also one to nowhere, and what it points at stays as it was', async () => {
    await writeFile(join(dir, 'secret'), 'secret')
    await symlink(join(dir, 'secret'), join(dir, 'link'))
    await symlink(join(dir, 'nowhere'), join(dir, 'dangling'))
    await expect(readRegularFile(join(dir, 'link'))).rejects.toBeInstanceOf(NotARegularFile)
    await expect(writeRegularFile(join(dir, 'link'), 'x')).rejects.toBeInstanceOf(NotARegularFile)
    await expect(writeRegularFile(join(dir, 'dangling'), 'x')).rejects.toBeInstanceOf(NotARegularFile)
    expect(await readFile(join(dir, 'secret'), 'utf8')).toBe('secret')
    expect(await readRegularFile(join(dir, 'nowhere'))).toBeNull()
  })

  it('is refused as a folder', async () => {
    await mkdir(join(dir, 'folder'))
    await expect(readRegularFile(join(dir, 'folder'))).rejects.toBeInstanceOf(NotARegularFile)
    await expect(writeRegularFile(join(dir, 'folder'), 'x')).rejects.toBeInstanceOf(NotARegularFile)
  })

  it.skipIf(process.platform === 'win32')('is refused as a pipe, without waiting for a writer', async () => {
    execFileSync('mkfifo', [join(dir, 'pipe')])
    await expect(readRegularFile(join(dir, 'pipe'))).rejects.toBeInstanceOf(NotARegularFile)
  })
})
