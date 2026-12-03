// Studio reads a model from GitHub in the browser, through one package, and asks nothing else there (ADR
// Studio reads a model from GitHub in the browser). Checked on the sources, with the other tool tests.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const filesOf = (path) => (statSync(path).isDirectory() ? readdirSync(path).flatMap((name) => filesOf(join(path, name))) : [path])
const sourcesOf = (path) => filesOf(join(ROOT, path)).filter((file) => /\.(ts|tsx)$/.test(file)).map((file) => ({ file: file.slice(ROOT.length + 1), text: readFileSync(file, 'utf8') }))

describe('GitHub reader', () => {
  it('names no host but GitHub, and asks only in its one module', () => {
    const sources = sourcesOf('packages/ci-reader/src')
    const named = sources.flatMap(({ file, text }) => [...text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => ({ file, host: m[1].toLowerCase() })))
    // What it asks: the API, and the raw files when it has no token.
    expect([...new Set(named.filter((n) => n.file === 'packages/ci-reader/src/github.ts').map((n) => n.host))].sort()).toEqual(['api.github.com', 'raw.githubusercontent.com'])
    expect(named.filter((n) => n.file !== 'packages/ci-reader/src/github.ts')).toEqual([])
    // Nothing asks the network but that one module.
    const asking = sources.filter(({ text }) => /\bfetch(er)?\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(text)).map(({ file }) => file)
    expect(asking).toEqual(['packages/ci-reader/src/github.ts'])
  })

  it('is the only way Studio reaches GitHub, and Studio keeps the token in one place', () => {
    const studio = sourcesOf('apps/studio/src/renderer/src')
    // Studio names GitHub's hosts for reading nowhere: the reader does.
    expect(studio.filter(({ text }) => /api\.github\.com|raw\.githubusercontent\.com/.test(text)).map(({ file }) => file)).toEqual([])
    // The token's key is read and written by the one module that hands it to the reader.
    expect(studio.filter(({ text }) => text.includes('radical-github-token')).map(({ file }) => file)).toEqual(['apps/studio/src/renderer/src/persistence/github.ts'])
    expect(Object.keys(JSON.parse(readFileSync(join(ROOT, 'packages/ci-reader/package.json'), 'utf8')).dependencies)).toEqual(['@radical/common'])
  })
})
