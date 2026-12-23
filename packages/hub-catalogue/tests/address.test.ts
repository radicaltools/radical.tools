/**
 * The catalogue's address names its version (ADR The Hub's catalogue has its
 * version in its address): desktop apps installed long ago read what lies at
 * the earlier addresses, so a build holds only its own.
 */
import { describe, expect, it } from 'vitest'
import { HUB_DIR } from '@radical/common/hubFormat'
import { readCatalogue } from '../src/catalogue'
import { hubCataloguePlugin } from '../src/vite'

describe("the catalogue's address", () => {
  it('names a version, and a build holds the catalogue there and nowhere else', () => {
    expect(HUB_DIR).toMatch(/^hub\/v\d+$/)
    const files: string[] = []
    const generate = hubCataloguePlugin().generateBundle as unknown as (this: { emitFile: (f: { fileName: string }) => void }) => void
    generate.call({ emitFile: (f) => { files.push(f.fileName) } })
    expect(files.sort()).toEqual(['index.json', ...readCatalogue().map((e) => e.file)].map((f) => `${HUB_DIR}/${f}`).sort())
  })
})
