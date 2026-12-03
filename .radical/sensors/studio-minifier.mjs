#!/usr/bin/env node
// Sensor studio-minifier (.radical/sensors/sensors.json), for the fitness
// function of the ADR Terser minifies Studio: Studio's web build
// (apps/studio/vite.web.config.ts) and its Electron renderer
// (electron.vite.config.ts) minify with terser, told never to use `of` as a
// name (rendererMinify.ts): the es-module-lexer bundled in Vite 5 reads a
// variable `of` in a `for (…)` header as the keyword and fails the build.
// It loads both configurations as Vite does, minifies a chunk of 4000 names
// with each build's own terser options, and writes studio.minify.builds
// (builds read), .terser (builds minified with terser), .of_reserved (builds
// whose terser may not use the name) and .of_names (variables named `of` in
// the minified chunks) as radical-metrics/1 to the context's metricsOut.
// Exits 1 when a build is minified otherwise or the name is handed out.
// By hand: node .radical/sensors/studio-minifier.mjs
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { measuredElement, sensorContext } from './context.mjs'

const ROOT = join(import.meta.dirname, '../..')
const STUDIO = join(ROOT, 'apps', 'studio')
// Studio's own vite and terser, as its build resolves them.
const studioRequire = createRequire(join(STUDIO, 'package.json'))
/** A package of Studio's, by its ES module entry where it has one. */
async function load(name) {
  const manifest = studioRequire.resolve(`${name}/package.json`)
  const entry = studioRequire(manifest).exports?.['.']?.import
  const file = typeof entry === 'string' ? entry : entry?.default
  return import(pathToFileURL(file ? join(manifest, '..', file) : studioRequire.resolve(name)).href)
}

/** A function with more local names than the one- and two-letter names up to
 *  `of`, so a minifier that may use the name does. */
export const NAMES = 4000
export const MANY_NAMES = (() => {
  const names = Array.from({ length: NAMES }, (_, i) => `value${i}`)
  return `export function all(){var ${names.map((n, i) => `${n}=${i}`).join(',')};return [${names.join(',')}]}`
})()

/** The names a minified chunk declares. */
const declared = (code) => new Set([...code.matchAll(/[,\s]([A-Za-z_$][\w$]*)=\d/g)].map((m) => m[1]))

/** How many variables terser names `of` in the chunk, mangling as a build's options say. */
export async function ofNames(terserOptions = {}) {
  const { minify } = await load('terser')
  const built = await minify(MANY_NAMES, { module: true, compress: false, mangle: terserOptions.mangle ?? true })
  const names = declared(built.code)
  if (names.size !== NAMES) throw new Error(`the minified chunk declares ${names.size} names, not ${NAMES}`)
  return names.has('of') ? 1 : 0
}

/** Studio's builds, each with the `build` options of its configuration. */
export async function studioBuilds() {
  // electron-vite's configuration helper asks for Vite's CommonJS build, which warns.
  process.env.VITE_CJS_IGNORE_WARNING ??= 'true'
  const { loadConfigFromFile } = await load('vite')
  const env = { command: 'build', mode: 'production' }
  const read = async (file) => (await loadConfigFromFile(env, join(STUDIO, file), STUDIO, 'silent'))?.config
  return [
    { name: 'web build (vite.web.config.ts)', build: (await read('vite.web.config.ts'))?.build },
    { name: 'Electron renderer (electron.vite.config.ts)', build: (await read('electron.vite.config.ts'))?.renderer?.build },
  ]
}

/** What the decision says of the builds. */
export async function measure(builds) {
  const problems = []
  let terser = 0, reserved = 0, named = 0
  for (const { name, build } of builds) {
    if (build?.minify !== 'terser') { problems.push(`the ${name} minifies with ${build?.minify === false ? 'nothing' : build?.minify ?? "Vite's default (esbuild)"}, not terser`); continue }
    terser++
    if (build.terserOptions?.mangle?.reserved?.includes('of')) reserved++
    else problems.push(`the ${name} does not reserve the name \`of\` (terserOptions.mangle.reserved)`)
    const found = await ofNames(build.terserOptions)
    named += found
    if (found) problems.push(`the ${name} names a variable \`of\` in a chunk of ${NAMES} names`)
  }
  return { builds: builds.length, terser, reserved, named, problems }
}

async function main(argv) {
  const context = sensorContext(argv)
  if (context) measuredElement(context)
  const found = await measure(await studioBuilds())
  if (context?.metricsOut) {
    writeFileSync(context.metricsOut, JSON.stringify({
      format: 'radical-metrics', version: 1, source: 'studio-minifier', at: new Date().toISOString(),
      measurements: [
        { metric: 'studio.minify.builds', value: found.builds },
        { metric: 'studio.minify.terser', value: found.terser },
        { metric: 'studio.minify.of_reserved', value: found.reserved },
        { metric: 'studio.minify.of_names', value: found.named },
      ],
    }, null, 1))
  }
  console.log(`Studio's minifier: ${found.terser} of ${found.builds} builds minify with terser, ${found.reserved} reserve \`of\`, ${found.named} variables named \`of\` in a chunk of ${NAMES} names.`)
  if (found.problems.length) {
    console.error(`${found.problems.length} against the ADR Terser minifies Studio:\n${found.problems.map((p) => `  ${p}`).join('\n')}`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2))
