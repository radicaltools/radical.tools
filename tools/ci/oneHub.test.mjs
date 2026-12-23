// One reader of the Hub (fitness function of that name, ADR One Hub address,
// read live): the packs come from the project's Hub, read by
// packages/common/src/hubReader.ts for every tool, and no build of Studio,
// the CLI, the MCP server or the VS Code extension carries packs.
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(import.meta.dirname, '../..')
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/

function files(dir) {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const path = `${dir}/${e.name}`
    if (e.isDirectory()) return ['node_modules', 'dist', 'out', 'tests', 'test-results'].includes(e.name) ? [] : files(path)
    return CODE.test(e.name) && !/\.test\./.test(e.name) ? [path] : []
  })
}
const workspaces = ['apps', 'packages'].flatMap((top) => readdirSync(join(ROOT, top)).map((name) => `${top}/${name}`).filter((dir) => existsSync(join(ROOT, dir, 'package.json'))))

/** Code that names where a Hub's catalogue lies: the reader, the module that says it, and what makes a Hub. */
const NAMES_IT = ['packages/common/src/hubReader.ts', 'packages/common/src/hubFormat.ts', 'packages/hub-catalogue/src/vite.ts', 'packages/hub-catalogue/src/serve.ts', 'packages/hub-catalogue/src/folder.ts', 'apps/cli/src/hub.ts']
/** Comments aside: a file may explain the address. */
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
export const namesCatalogue = (text) => /\bHUB_DIR\b|\bHUB_INDEX_FILE\b|hub\/v\d/.test(code(text))
/** A build that takes the packs in, or a program that reads them from the repository. */
export const carriesPacks = (text) => /hubCataloguePlugin|hub-catalogue\/(catalogue|vite)|\bCATALOGUE_DIR\b|\breadCatalogue\b|cp\([^\n]*catalogue/.test(code(text))

describe('One reader of the Hub', () => {
  it('only the reader names the catalogue\'s address, besides what makes a Hub', () => {
    const found = workspaces.filter((w) => existsSync(join(ROOT, w, 'src'))).flatMap((w) => files(`${w}/src`)).filter((path) => namesCatalogue(read(path)))
    expect(found.sort()).toEqual([...NAMES_IT].sort())
  })

  it('no build of Studio, the CLI, the MCP server or the extension carries packs', () => {
    for (const app of ['apps/studio', 'apps/cli', 'apps/mcp', 'apps/vscode']) {
      const found = files(app).filter((path) => carriesPacks(read(path)))
      expect(found, `${app} takes the catalogue in`).toEqual([])
      const built = join(ROOT, app, 'dist/hub-catalogue')
      expect(existsSync(built), `${relative(ROOT, built)} is a copy of the packs`).toBe(false)
    }
  })

  it('every tool reads the Hub with it', () => {
    for (const path of ['apps/cli/src/check.ts', 'apps/mcp/src/folderModel.ts']) expect(read(path)).toContain("from '@radical/node-files/projectHub'")
    for (const path of ['packages/node-files/src/projectHub.ts', 'apps/studio/src/renderer/src/hub/projectHub.ts', 'packages/ui/src/store/hubStore.ts']) expect(read(path)).toContain('HubReader')
  })

  it.each([
    ['an address of its own', "fetch('https://hub.example/hub/v2/index.json')", namesCatalogue],
    ['a copy made by the build', "await cp(catalogue, 'dist/hub-catalogue', { recursive: true })", carriesPacks],
    ['the plugin that bundles the packs', 'plugins: [react(), hubCataloguePlugin()]', carriesPacks],
  ])('finds %s', (_, text, finds) => {
    expect(finds(text)).toBe(true)
    expect(finds(`// ${text}`)).toBe(false)
  })
})
