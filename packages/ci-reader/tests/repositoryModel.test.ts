import { describe, expect, it } from 'vitest'
import { createGitHub } from '../src/github'
import { NotFound, readRepositoryModel, repoOfInput } from '../src/repositoryModel'
import { fakeGitHub } from './fake'

const sha = (n: number) => String(n).repeat(40)
const FILES: Record<string, string> = {
  '.radical/model/radical.md': '# Shop\n', '.radical/model/nodes/shop.md': '---\nid: "sys"\ntype: "system"\nlabel: "Shop"\n---\n',
  '.radical/model/nodes/pay.md': '---\nid: "req"\ntype: "requirement"\nlabel: "Pay"\n---\n', '.radical/model/_layout.json': '{}',
  '.radical/model/.state/test-results.json': '{}', '.radical/radical.json': '{}', '.radical/crucible/findings/f-1.md': 'x', 'README.md': '# Shop',
}
const tree = Object.keys(FILES).map((path, n) => ({ path, type: 'blob', sha: sha(n + 1), size: FILES[path].length }))
const routes = {
  'api:repos/acme/shop': { json: { default_branch: 'main', private: false } },
  'api:repos/acme/shop/git/trees/main?recursive=1': { json: { tree: [{ path: '.radical/model', type: 'tree', sha: sha(9) }, ...tree] } },
  ...Object.fromEntries(Object.entries(FILES).map(([path, text]) => [`raw:acme/shop/main/${path}`, { text }])),
}
const MODEL = ['_layout.json', 'nodes/pay.md', 'nodes/shop.md', 'radical.md']

describe('the model a GitHub repository keeps', () => {
  it('reads the files of the model in one request with a token, and each from raw without one', async () => {
    const signed = fakeGitHub({
      ...routes,
      'api:graphql': ({ body }) => ({ json: { data: { repository: Object.fromEntries([...String(body).matchAll(/(f\d+):object\(oid:\\"(\d+)\\"\)/g)].map(([, key, oid]) => [key, { text: FILES[tree.find((e) => e.sha === oid)!.path], isTruncated: false }])) } } }),
    })
    const model = await readRepositoryModel(createGitHub({ fetch: signed.fetch, token: 'example-token' }), 'acme/shop')
    expect(model).toMatchObject({ repo: 'acme/shop', branch: 'main', folder: '.radical/model', version: sha(9), private: false })
    expect(Object.keys(model!.files).sort()).toEqual(MODEL)
    expect(model!.files['nodes/shop.md']).toBe(FILES['.radical/model/nodes/shop.md'])
    // What is beside the model in .radical, for the reader to ask only for what is there.
    expect(model!.beside).toEqual(['.radical/radical.json'])
    // The 4 files of the model in 1 request: not what Studio keeps beside it, nor the rest of the repository.
    const asked = signed.calls.filter((c) => c.url.endsWith('/graphql'))
    expect(asked).toHaveLength(1)
    expect(asked[0].body).not.toContain(sha(8))
    expect(signed.calls.some((c) => c.url.startsWith('https://raw.githubusercontent.com/'))).toBe(false)

    const open = fakeGitHub(routes)
    const progress: string[] = []
    const read = await readRepositoryModel(createGitHub({ fetch: open.fetch }), 'acme/shop', undefined, (done, of) => progress.push(`${done}/${of}`))
    // It says how far it is, file by file.
    expect(progress).toEqual(['0/4', '1/4', '2/4', '3/4', '4/4'])
    expect(Object.keys(read!.files).sort()).toEqual(MODEL)
    expect(open.calls.filter((c) => c.url.startsWith('https://raw.githubusercontent.com/')).map((c) => c.url.split('/main/')[1]).sort()).toEqual(MODEL.map((path) => `.radical/model/${path}`))
    expect(open.calls.some((c) => c.url.endsWith('/graphql'))).toBe(false)
  })

  it('reads again only the files that changed', async () => {
    const first = fakeGitHub(routes)
    const before = (await readRepositoryModel(createGitHub({ fetch: first.fetch }), 'acme/shop'))!
    expect(before.asked).toBe(4)
    // A push since: one element changed, one added.
    const pushed: Record<string, string> = { ...FILES, '.radical/model/nodes/pay.md': '---\nid: "req"\ntype: "requirement"\nlabel: "Pay by card"\n---\n', '.radical/model/nodes/refund.md': '---\nid: "ref"\ntype: "requirement"\nlabel: "Refund"\n---\n' }
    const now = Object.keys(pushed).map((path) => ({ path, type: 'blob', sha: path.endsWith('/pay.md') ? sha(0) : tree.find((e) => e.path === path)?.sha ?? 'a'.repeat(40), size: pushed[path].length }))
    const second = fakeGitHub({
      ...routes,
      'api:repos/acme/shop/git/trees/main?recursive=1': { json: { tree: [{ path: '.radical/model', type: 'tree', sha: 'b'.repeat(40) }, ...now] } },
      ...Object.fromEntries(Object.entries(pushed).map(([path, text]) => [`raw:acme/shop/main/${path}`, { text }])),
    })
    const progress: string[] = []
    const after = (await readRepositoryModel(createGitHub({ fetch: second.fetch }), 'acme/shop', undefined, (done, of) => progress.push(`${done}/${of}`), before))!
    // Only the 2 files that changed were asked for; the model is whole, as it is now, and of another version.
    expect(second.calls.filter((c) => c.url.startsWith('https://raw.githubusercontent.com/')).map((c) => c.url.split('/nodes/')[1]).sort()).toEqual(['pay.md', 'refund.md'])
    expect(after.asked).toBe(2)
    expect(progress).toEqual(['0/2', '1/2', '2/2'])
    expect(Object.keys(after.files).sort()).toEqual(['_layout.json', 'nodes/pay.md', 'nodes/refund.md', 'nodes/shop.md', 'radical.md'])
    expect(after.files['nodes/pay.md']).toContain('Pay by card')
    expect(after.files['nodes/shop.md']).toBe(before.files['nodes/shop.md'])
    expect(after.version).not.toBe(before.version)
    // Read once more with no push since: nothing is asked for.
    const third = fakeGitHub({ ...second.routes })
    expect((await readRepositoryModel(createGitHub({ fetch: third.fetch }), 'acme/shop', undefined, undefined, after))!.asked).toBe(0)
    expect(third.calls.some((c) => c.url.startsWith('https://raw.githubusercontent.com/'))).toBe(false)
  })

  it('finds the model of a repository too large for GitHub to list at once', async () => {
    const inFolder = tree.filter((e) => e.path.startsWith('.radical/model/')).map((e) => ({ ...e, path: e.path.slice('.radical/model/'.length) }))
    const { fetch, calls } = fakeGitHub({
      ...routes,
      // Cut short: the model's files are not all in it.
      'api:repos/acme/shop/git/trees/main?recursive=1': { json: { truncated: true, tree: [{ path: 'README.md', type: 'blob', sha: sha(8) }] } },
      'api:repos/acme/shop/git/trees/main%3A.radical%2Fmodel?recursive=1': { json: { sha: sha(9), tree: inFolder } },
      'api:repos/acme/shop/git/trees/main%3A.radical': { json: { sha: sha(7), tree: [{ path: 'radical.json', type: 'blob', sha: sha(6) }, { path: 'model', type: 'tree', sha: sha(9) }] } },
    })
    const model = await readRepositoryModel(createGitHub({ fetch }), 'acme/shop')
    expect(Object.keys(model!.files).sort()).toEqual(MODEL)
    expect(model).toMatchObject({ folder: '.radical/model', version: sha(9), beside: ['.radical/radical.json'] })
    expect(calls.filter((c) => c.url.includes('/git/trees/'))).toHaveLength(3)
  })

  it('says when a repository keeps no model, or is not there', async () => {
    const { fetch } = fakeGitHub({ 'api:repos/acme/plain': { json: { default_branch: 'main', private: false } }, 'api:repos/acme/plain/git/trees/main?recursive=1': { json: { tree: [{ path: 'README.md', type: 'blob', sha: sha(1) }] } } })
    expect(await readRepositoryModel(createGitHub({ fetch }), 'acme/plain')).toBe(null)
    await expect(readRepositoryModel(createGitHub({ fetch }), 'acme/none')).rejects.toBeInstanceOf(NotFound)
  })

  it('reads a repository from what a person types or pastes', () => {
    expect(repoOfInput(' acme/shop ')).toBe('acme/shop')
    expect(repoOfInput('https://github.com/acme/shop.git')).toBe('acme/shop')
    expect(repoOfInput('github.com/acme/shop/tree/main/.radical')).toBe('acme/shop')
    expect(repoOfInput('shop')).toBe(null)
    expect(repoOfInput('https://example.com/acme/shop')).toBe(null)
  })
})
