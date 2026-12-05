import { afterEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFindingFiles, writeFindingFile } from '../src/crucibleFiles'

const dirs: string[] = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })

/** A repository with a model folder in .radical/model and `files`, each path to its content. */
async function repository(files: Record<string, string>): Promise<string> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'radical-crucible-files-')))
  dirs.push(dir)
  await mkdir(join(dir, '.git'))
  await mkdir(join(dir, '.radical/model'), { recursive: true })
  await writeFile(join(dir, '.radical/model/radical.md'), '---\nradicalFormat: md-folder\nversion: 1\n---\n')
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(dir, path, '..'), { recursive: true })
    await writeFile(join(dir, path), content)
  }
  return dir
}

const F1 = '---\nid: "F-0001"\nstatus: "open"\n---\n'

describe('the findings of the repository a model folder is in', () => {
  it('reads the folder the Crucible settings name, each finding by id, and nothing else in it', async () => {
    const repo = await repository({
      '.radical/crucible/crucible.json': JSON.stringify({ findings: 'qa/findings' }),
      'qa/findings/F-0001.md': F1,
      'qa/findings/README.md': '# Findings',
      'qa/findings/F-0001/script.mjs': '',
      '.radical/crucible/suites/store.json': '{ "suite": "store" }',
      '.radical/crucible/suites/notes.md': 'not a spec',
    })
    // The suite specs beside them, each JSON file's text by its path.
    expect(await readFindingFiles(join(repo, '.radical/model'))).toEqual({ folder: 'qa/findings', files: { 'F-0001': F1 }, suites: { '.radical/crucible/suites/store.json': '{ "suite": "store" }' } })
  })

  it("takes the layout's own folder without one named, the old layout's crucible.json too, and none without settings", async () => {
    const own = await repository({ '.radical/crucible/crucible.json': '{}', '.radical/crucible/findings/F-0002.md': F1 })
    expect(await readFindingFiles(join(own, '.radical/model'))).toEqual({ folder: '.radical/crucible/findings', files: { 'F-0002': F1 }, suites: {} })
    const old = await repository({ 'crucible.json': '{}', 'crucible/findings/F-0003.md': F1 })
    expect(await readFindingFiles(join(old, '.radical/model'))).toEqual({ folder: 'crucible/findings', files: { 'F-0003': F1 }, suites: {} })
    expect(await readFindingFiles(join(await repository({}), '.radical/model'))).toBeNull()
  })

  it('reads no folder named outside the repository, and no finding that is a symlink', async () => {
    const outside = await repository({ '.radical/crucible/crucible.json': JSON.stringify({ findings: '../elsewhere' }) })
    expect(await readFindingFiles(join(outside, '.radical/model'))).toBeNull()
    const linked = await repository({ '.radical/crucible/crucible.json': '{}', 'secret.md': 'secret', '.radical/crucible/findings/F-0001.md': F1 })
    await symlink(join(linked, 'secret.md'), join(linked, '.radical/crucible/findings/F-0002.md'))
    expect((await readFindingFiles(join(linked, '.radical/model')))!.files).toEqual({ 'F-0001': F1 })
  })

  it('writes a finding only over the text it was read with, else gives what the file holds now', async () => {
    const repo = await repository({ '.radical/crucible/crucible.json': '{}', '.radical/crucible/findings/F-0001.md': F1 })
    const file = join(repo, '.radical/crucible/findings/F-0001.md')
    const intended = F1.replace('"open"', '"intended"')
    expect(await writeFindingFile(join(repo, '.radical/model'), 'F-0001', intended, F1)).toEqual({ written: true })
    expect(await readFile(file, 'utf8')).toBe(intended)
    expect(await writeFindingFile(join(repo, '.radical/model'), 'F-0001', F1, F1)).toEqual({ written: false, current: intended })
    expect(await readFile(file, 'utf8')).toBe(intended)
    await expect(writeFindingFile(join(repo, '.radical/model'), '../x', F1, F1)).rejects.toThrow('Not a finding id')
  })
})
