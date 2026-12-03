#!/usr/bin/env node
// Sensor model-layers (.radical/sensors/sensors.json), for the fitness
// function of the ADR Model in two layers: the root of the repository's own
// model holds three groups and nothing else (Conceptual, Logical & physical,
// Decisions), every element lies in the layer it describes, and the layers
// are linked by relations, never by containment. It reads the model's files
// (nodes/**/*.md: a folder's _index.md is the element that holds the rest of
// the folder; relations.json) and writes model.layers.root (elements at the
// root), .violations (elements where the decision does not want them),
// .links (relations between elements of two layers) and .elements as
// radical-metrics/1 to the context's metricsOut. Exits 1 on a violation or a
// model whose layers nothing links. By hand: node .radical/sensors/model-layers.mjs [--model <folder>]
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { measuredElement, sensorContext } from './context.mjs'

const ROOT = join(import.meta.dirname, '../..')

export const LAYERS = { conceptual: 'Conceptual', logical: 'Logical & physical', decisions: 'Decisions' }
/** What each layer is made of. */
const C4_TYPES = ['person', 'system', 'container', 'component', 'database', 'webapp', 'queue']
const DECISION_TYPES = ['adr', 'fitness-fn']
const CONCEPTUAL_TYPES = ['need', 'requirement', 'scenario']
const layerOfType = (type) => (C4_TYPES.includes(type) ? LAYERS.logical : DECISION_TYPES.includes(type) ? LAYERS.decisions : CONCEPTUAL_TYPES.includes(type) ? LAYERS.conceptual : undefined)

/** A front-matter value: a JSON string, or the bare text. */
function field(text, key) {
  const front = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
  const raw = new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(front)?.[1]?.trim()
  if (raw === undefined) return undefined
  try { return raw.startsWith('"') ? JSON.parse(raw) : raw } catch { return raw }
}

/** The elements of a model folder: id, type, label and the element that holds each. */
export function readElements(model) {
  const elements = []
  const walk = (dir, parentId, path) => {
    const entries = readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.'))
    let holder = parentId
    const read = (name) => {
      const text = readFileSync(join(dir, name), 'utf8')
      const element = { id: field(text, 'id'), type: field(text, 'type'), label: field(text, 'label') ?? name, file: `${path}${name}` }
      if (element.id && element.type) elements.push(element)
      return element
    }
    if (path !== 'nodes/' && entries.some((e) => e.isFile() && e.name === '_index.md')) {
      const own = read('_index.md')
      own.parentId = parentId
      holder = own.id
    }
    for (const entry of entries) {
      if (entry.isDirectory()) walk(join(dir, entry.name), holder, `${path}${entry.name}/`)
      else if (entry.name.endsWith('.md') && entry.name !== '_index.md') read(entry.name).parentId = holder
    }
  }
  if (existsSync(join(model, 'nodes'))) walk(join(model, 'nodes'), undefined, 'nodes/')
  return elements
}

/** What the decision says of a model: its root, the elements out of place and the links between the layers. */
export function layers(elements, relations) {
  const byId = new Map(elements.map((e) => [e.id, e]))
  const said = (e) => `${e.type} "${e.label}"`
  const rootOf = (element) => {
    let at = element
    for (let hops = 0; at.parentId && byId.has(at.parentId) && hops < 100; hops++) at = byId.get(at.parentId)
    return at
  }
  const isLayer = (e) => e.type === 'group' && Object.values(LAYERS).includes(e.label)
  const root = elements.filter((e) => !e.parentId || !byId.has(e.parentId))
  const violations = []
  // The root holds the three groups and nothing else.
  for (const label of Object.values(LAYERS)) {
    const groups = root.filter((e) => e.type === 'group' && e.label === label)
    if (groups.length !== 1) violations.push(`the root holds ${groups.length} groups "${label}", not one`)
  }
  for (const e of root.filter((e) => !isLayer(e))) violations.push(`${said(e)} lies at the root, beside the three groups (${e.file})`)
  // An element lies in the layer it describes, and in no element of another.
  for (const e of elements) {
    const top = rootOf(e)
    if (e === top || !isLayer(top)) continue
    const own = layerOfType(e.type)
    const parent = byId.get(e.parentId)
    const allowed = top.label === LAYERS.decisions ? own === LAYERS.decisions
      : top.label === LAYERS.logical ? own === LAYERS.logical || e.type === 'group'
        : own === undefined || own === LAYERS.conceptual
    if (!allowed) violations.push(`${said(e)} lies in ${top.label}${own ? `, not in ${own}` : ''} (${e.file})`)
    else if (own && layerOfType(parent.type) && layerOfType(parent.type) !== own) violations.push(`${said(e)} lies in ${said(parent)} (${e.file})`)
  }
  // The layers are linked by relations.
  const between = {}
  let links = 0
  for (const r of relations) {
    const source = byId.get(r.sourceId), target = byId.get(r.targetId)
    if (!source || !target) continue
    const from = rootOf(source), to = rootOf(target)
    if (from === to || !isLayer(from) || !isLayer(to)) continue
    links++
    const key = `${from.label} → ${to.label}`
    between[key] = (between[key] ?? 0) + 1
  }
  const pairs = [[LAYERS.logical, LAYERS.conceptual], [LAYERS.decisions, LAYERS.logical], [LAYERS.conceptual, LAYERS.decisions]]
  for (const [a, b] of pairs) {
    if (!(between[`${a} → ${b}`] || between[`${b} → ${a}`])) violations.push(`no relation links ${a} and ${b}`)
  }
  return { elements: elements.length, root: root.length, violations, links, between }
}

/** Reads the model folder and judges it. */
export function measure(model) {
  const file = join(model, 'relations.json')
  const relations = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')) : []
  return layers(readElements(model), relations)
}

function main(argv) {
  const context = sensorContext(argv)
  if (context) measuredElement(context)
  const at = argv.indexOf('--model')
  const found = measure(at < 0 ? join(ROOT, '.radical', 'model') : argv[at + 1])
  if (context?.metricsOut) {
    writeFileSync(context.metricsOut, JSON.stringify({
      format: 'radical-metrics', version: 1, source: 'model-layers', at: new Date().toISOString(),
      measurements: [
        { metric: 'model.layers.root', value: found.root },
        { metric: 'model.layers.violations', value: found.violations.length },
        { metric: 'model.layers.links', value: found.links },
        { metric: 'model.layers.elements', value: found.elements },
      ],
    }, null, 1))
  }
  const links = Object.entries(found.between).map(([pair, n]) => `${pair}: ${n}`).join(', ')
  console.log(`Model layers: ${found.elements} elements, ${found.root} at the root, ${found.links} relations between the layers${links ? ` (${links})` : ''}.`)
  if (found.violations.length) {
    console.error(`${found.violations.length} against the ADR Model in two layers:\n${found.violations.map((v) => `  ${v}`).join('\n')}`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2))
