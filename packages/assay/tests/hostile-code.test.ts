import { describe, expect, it } from 'vitest'
import { cleanPath, urlPathOf } from '../src/index'
import { readAspire } from '../src/aspire'
import { connectionOf } from '../src/code'
import { documentFact, privateAddress, readDocuments, safeName } from '../src/sources'
import type { RepoFiles } from '../src/files'

// Assay reads other people's repositories: a file made to hold a reader up
// (a pattern that tries every way to split a text) may not stop the run.
const quickly = (read: () => unknown) => {
  const from = performance.now()
  read()
  expect(performance.now() - from).toBeLessThan(1000)
}
const host = (text: string) => ({ list: ['Host/Program.cs'], read: () => `DistributedApplication.CreateBuilder(args);\n${text}` }) as unknown as RepoFiles
const N = 200_000

describe('radical assay: code made to hold a reader up', () => {
  it('reads a connection string of nested placeholders in linear time', () => {
    quickly(() => connectionOf(`postgres://${'#{{}}'.repeat(40)}`))
    quickly(() => connectionOf(`postgres://${'#{{}}'.repeat(N / 5)}`))
    expect(connectionOf('postgres://app:${POSTGRES_PASSWORD}@db:5432/orders')).toEqual({ engine: 'PostgreSQL', server: 'db', name: 'orders' })
    expect(connectionOf('postgres://${USER_NAME}:#{pass}@db/orders')).toEqual({ engine: 'PostgreSQL', server: 'db', name: 'orders' })
  })

  it('reads an Aspire host of many references in linear time', () => {
    quickly(() => readAspire(host(`0.x${'.WithReference('.repeat(40)}`), 'shop', []))
    quickly(() => readAspire(host(`0.x${'.WithReference('.repeat(N / 10)}`), 'shop', []))
    const { services } = readAspire(host('var db = builder.AddPostgres("pg");\nvar api = builder.AddProject<Projects.Api>("api").WithReference(db);\nvar web = builder.AddProject<Projects.Web>("web");\nweb.WaitFor(api).WithReference(api);'), 'shop', [])
    expect(services.map((s) => [s.name, s.dependsOn])).toEqual([['pg', []], ['api', ['pg']], ['web', ['api']]])
  })

  it('reads a URL, a path, a name and headings made of one character in linear time', () => {
    quickly(() => urlPathOf(`/${'${{'.repeat(N / 3)}`))
    quickly(() => cleanPath(`a${'/'.repeat(N)}b`))
    quickly(() => safeName(`a${' '.repeat(N)}b`, 'x'))
    quickly(() => documentFact('r', 'a.md', `# a${' '.repeat(N)}b`))
    quickly(() => privateAddress(`${'0'.repeat(N)}x`))
    quickly(() => readDocuments({ list: ['docs/'.repeat(N / 5)], read: () => '' } as unknown as RepoFiles, 'r'))
  })

  it('finds the documents of a repository by their name and folder', () => {
    const list = ['README!!.txt', 'src/README.md', 'docs/use/a.md', 'docs/a.ts', 'NOTES.md', 'src/notes.md', 'Changelog-server.txt', 'tests/README.md', 'adr/0001.rst']
    expect(readDocuments({ list, read: () => '' } as unknown as RepoFiles, 'r').map((d) => d.file))
      .toEqual(['README!!.txt', 'src/README.md', 'docs/use/a.md', 'NOTES.md', 'Changelog-server.txt', 'adr/0001.rst'])
  })
})
