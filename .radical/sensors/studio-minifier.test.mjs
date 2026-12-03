// The sensor studio-minifier (fitness function of the ADR Terser minifies
// Studio): Studio's two builds as the repository configures them, and builds
// configured otherwise.
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { measure, ofNames, studioBuilds } from './studio-minifier.mjs'

const ROOT = join(import.meta.dirname, '../..')
const SENSOR = '.radical/sensors/studio-minifier.mjs'
const GUARDED = { minify: 'terser', terserOptions: { mangle: { reserved: ['of'] } } }

// Terser minifies a chunk of 4000 names several times: seconds on a CI runner.
describe('sensor studio-minifier', { timeout: 30_000 }, () => {
  it('as the sensor, passes the repository: the web build and the Electron renderer minify with terser, which never names a variable `of`', () => {
    const metricsOut = join(mkdtempSync(join(tmpdir(), 'studio-minifier-')), 'out.json')
    const context = JSON.stringify({ element: { id: 'studio', label: 'Studio', type: 'webapp', paths: ['apps/studio/src/renderer'] }, metricsOut })
    const run = spawnSync(process.execPath, [SENSOR, '--context', context], { cwd: ROOT, encoding: 'utf8' })
    expect(run.stdout.trim()).toBe('Studio\'s minifier: 2 of 2 builds minify with terser, 2 reserve `of`, 0 variables named `of` in a chunk of 4000 names.')
    expect(run.status).toBe(0)
    const metrics = JSON.parse(readFileSync(metricsOut, 'utf8'))
    expect(metrics).toMatchObject({ format: 'radical-metrics', version: 1, source: 'studio-minifier' })
    expect(Object.fromEntries(metrics.measurements.map((m) => [m.metric, m.value]))).toEqual({
      'studio.minify.builds': 2, 'studio.minify.terser': 2, 'studio.minify.of_reserved': 2, 'studio.minify.of_names': 0,
    })
  })

  it('reads both builds from Studio\'s configuration files, with the options of rendererMinify.ts', async () => {
    const builds = await studioBuilds()
    expect(builds.map((b) => b.name)).toEqual(['web build (vite.web.config.ts)', 'Electron renderer (electron.vite.config.ts)'])
    for (const { build } of builds) expect(build).toMatchObject(GUARDED)
  })

  it('finds a build minified by esbuild, by Vite\'s default or not at all', async () => {
    const found = await measure([{ name: 'web build', build: { minify: 'esbuild' } }, { name: 'Electron renderer', build: {} }, { name: 'third', build: { minify: false } }, { name: 'fourth', build: GUARDED }])
    expect(found).toMatchObject({ builds: 4, terser: 1, reserved: 1, named: 0 })
    expect(found.problems).toEqual([
      'the web build minifies with esbuild, not terser',
      'the Electron renderer minifies with Vite\'s default (esbuild), not terser',
      'the third minifies with nothing, not terser',
    ])
  })

  it('finds terser left free to use the name: the chunk is large enough for it to hand out `of`', async () => {
    expect(await ofNames(GUARDED.terserOptions)).toBe(0)
    expect(await ofNames({})).toBe(1)
    const found = await measure([{ name: 'web build', build: { minify: 'terser' } }, { name: 'Electron renderer', build: { minify: 'terser', terserOptions: { mangle: { reserved: ['if'] } } } }])
    expect(found).toMatchObject({ builds: 2, terser: 2, reserved: 0, named: 2 })
    expect(found.problems).toEqual([
      'the web build does not reserve the name `of` (terserOptions.mangle.reserved)',
      'the web build names a variable `of` in a chunk of 4000 names',
      'the Electron renderer does not reserve the name `of` (terserOptions.mangle.reserved)',
      'the Electron renderer names a variable `of` in a chunk of 4000 names',
    ])
  })

  it('exits 2 for an element the repository gives no paths', () => {
    const run = spawnSync(process.execPath, [SENSOR, '--context', JSON.stringify({ element: { id: 'nowhere', label: 'Billing API', type: 'container', paths: [] } })], { cwd: ROOT, encoding: 'utf8' })
    expect([run.status, run.stderr.trim()]).toEqual([2, 'no paths for container "Billing API" (nowhere) in .radical/radical.json'])
  })
})
