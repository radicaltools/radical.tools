// The sensor model-layers (fitness function of the ADR Model in two layers):
// on the repository's own model it reads what the product's reader reads,
// and on a model made here it finds each way the decision can be broken.
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { deserializeFromMdFolder } from '@radical/common/formats/mdFolder'
import { MdFolderSession } from '@radical/common/formats/mdFolderSync'
import { diskFolderStorage } from '@radical/node-files/diskFolderStorage'
import { LAYERS, measure, readElements } from './model-layers.mjs'

const ROOT = join(import.meta.dirname, '../..')
const SENSOR = '.radical/sensors/model-layers.mjs'

/** A model folder made of `files` (path under nodes/ → [id, type, label]) and relations ([type, source, target]). */
function folder(files, relations) {
  const dir = mkdtempSync(join(tmpdir(), 'model-layers-'))
  for (const [path, [id, type, label]] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, 'nodes', path)), { recursive: true })
    writeFileSync(join(dir, 'nodes', path), `---\nid: "${id}"\ntype: "${type}"\nlabel: ${JSON.stringify(label)}\n---\n\nText.\n`)
  }
  writeFileSync(join(dir, 'relations.json'), JSON.stringify(relations.map(([relationType, sourceId, targetId], i) => ({ id: `r${i}`, relationType, sourceId, targetId }))))
  return dir
}

const GOOD = {
  'conceptual/_index.md': ['c', 'group', 'Conceptual'],
  'conceptual/shop/_index.md': ['shop', 'domain', 'Shop'],
  'conceptual/shop/pay.md': ['pay', 'requirement', 'Pay'],
  'conceptual/shop/paying.md': ['paying', 'scenario', 'Paying'],
  'logical-physical/_index.md': ['l', 'group', 'Logical & physical'],
  'logical-physical/buyer.md': ['buyer', 'person', 'Buyer'],
  'logical-physical/system/_index.md': ['sys', 'system', 'Shop: "the" system'],
  'logical-physical/system/api/_index.md': ['api', 'container', 'API'],
  'logical-physical/system/api/orders.md': ['orders', 'component', 'Orders'],
  'decisions/_index.md': ['d', 'group', 'Decisions'],
  'decisions/rest.md': ['rest', 'adr', 'REST'],
  'decisions/rest-tests.md': ['rest-tests', 'fitness-fn', 'REST tests'],
}
const LINKS = [['satisfies', 'orders', 'pay'], ['constrains', 'rest', 'api'], ['traces-to', 'pay', 'rest'], ['verifies', 'paying', 'pay']]

describe('sensor model-layers', () => {
  it('reads the repository\'s own model as the product does: the same elements, the same root', async () => {
    const { data } = deserializeFromMdFolder(await new MdFolderSession(diskFolderStorage(join(ROOT, '.radical', 'model')), { writeCache: false }).readAll())
    const read = readElements(join(ROOT, '.radical', 'model'))
    const parents = (list) => Object.fromEntries(list.map((n) => [n.id, `${n.type} in ${n.parentId ?? 'the root'}`]))
    expect(parents(read)).toEqual(parents(data.nodes))
    const found = measure(join(ROOT, '.radical', 'model'))
    expect(found.elements).toBe(data.nodes.length)
    expect(found.root).toBe(data.nodes.filter((n) => !n.parentId).length)
    expect(found.links).toBeGreaterThan(0)
  })

  it('as the sensor, measures the repository\'s model into radical-metrics/1 and exits by what it found', () => {
    const metricsOut = join(mkdtempSync(join(tmpdir(), 'model-layers-')), 'out.json')
    const context = JSON.stringify({ element: { id: 'sys', label: 'radical.tools', type: 'system', paths: ['.'] }, metricsOut })
    const run = spawnSync(process.execPath, [SENSOR, '--context', context], { cwd: ROOT, encoding: 'utf8' })
    const found = measure(join(ROOT, '.radical', 'model'))
    const metrics = JSON.parse(readFileSync(metricsOut, 'utf8'))
    expect(metrics).toMatchObject({ format: 'radical-metrics', version: 1, source: 'model-layers' })
    expect(Object.fromEntries(metrics.measurements.map((m) => [m.metric, m.value]))).toEqual({
      'model.layers.root': found.root, 'model.layers.violations': found.violations.length, 'model.layers.links': found.links, 'model.layers.elements': found.elements,
    })
    expect(run.status).toBe(found.violations.length ? 1 : 0)
    expect(run.stdout).toContain(`Model layers: ${found.elements} elements, ${found.root} at the root`)
    for (const violation of found.violations) expect(run.stderr).toContain(violation)
  })

  it('passes a model of three groups at the root, each holding its own, linked by relations', () => {
    const dir = folder(GOOD, LINKS)
    expect(measure(dir)).toMatchObject({ elements: 12, root: 3, violations: [], links: 3 })
    const run = spawnSync(process.execPath, [SENSOR, '--model', dir], { cwd: ROOT, encoding: 'utf8' })
    expect([run.status, run.stderr]).toEqual([0, ''])
    expect(Object.values(LAYERS)).toEqual(['Conceptual', 'Logical & physical', 'Decisions'])
  })

  it('finds an element at the root beside the three groups, and exits 1 naming it', () => {
    const dir = folder({ ...GOOD, 'confluence/_index.md': ['conf', 'system', 'Confluence'], 'loose.md': ['loose', 'requirement', 'Loose'] }, LINKS)
    expect(measure(dir)).toMatchObject({ root: 5, violations: [
      'system "Confluence" lies at the root, beside the three groups (nodes/confluence/_index.md)',
      'requirement "Loose" lies at the root, beside the three groups (nodes/loose.md)',
    ] })
    const run = spawnSync(process.execPath, [SENSOR, '--model', dir], { cwd: ROOT, encoding: 'utf8' })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('2 against the ADR Model in two layers')
    expect(run.stderr).toContain('system "Confluence" lies at the root')
  })

  it('finds a missing layer, an element in another layer, and one held by an element of another layer', () => {
    const { 'decisions/_index.md': group, 'decisions/rest.md': rest, 'decisions/rest-tests.md': tests, ...noDecisions } = GOOD
    expect(measure(folder(noDecisions, LINKS.slice(0, 1))).violations).toEqual([
      'the root holds 0 groups "Decisions", not one', 'no relation links Decisions and Logical & physical', 'no relation links Conceptual and Decisions',
    ])
    expect(measure(folder({
      ...GOOD,
      'conceptual/shop/cache.md': ['cache', 'adr', 'Cache'],
      'logical-physical/system/api/refund.md': ['refund', 'requirement', 'Refund'],
      'decisions/gateway.md': ['gateway', 'system', 'Gateway'],
      'decisions/rules.md': ['rules', 'group', 'Rules'],
    }, LINKS)).violations.sort()).toEqual([
      'adr "Cache" lies in Conceptual, not in Decisions (nodes/conceptual/shop/cache.md)',
      'group "Rules" lies in Decisions (nodes/decisions/rules.md)',
      'requirement "Refund" lies in Logical & physical, not in Conceptual (nodes/logical-physical/system/api/refund.md)',
      'system "Gateway" lies in Decisions, not in Logical & physical (nodes/decisions/gateway.md)',
    ])
  })

  it('finds layers that no relation links', () => {
    expect(measure(folder(GOOD, [['verifies', 'paying', 'pay']]))).toMatchObject({ links: 0, violations: [
      'no relation links Logical & physical and Conceptual', 'no relation links Decisions and Logical & physical', 'no relation links Conceptual and Decisions',
    ] })
  })

  it('exits 2 for an element the repository gives no paths', () => {
    const run = spawnSync(process.execPath, [SENSOR, '--context', JSON.stringify({ element: { id: 'nowhere', label: 'Billing API', type: 'container', paths: [] } })], { cwd: ROOT, encoding: 'utf8' })
    expect([run.status, run.stderr.trim()]).toEqual([2, 'no paths for container "Billing API" (nowhere) in .radical/radical.json'])
  })
})
