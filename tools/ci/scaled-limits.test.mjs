// A limit that ends in `scaled` is multiplied by the speed of the machine it
// was measured on (ADR Limits scaled to the machine). That needs two things
// of this repository: the reference time of the machine the limits were set
// on, kept in .radical/radical.json, and machine.speed measured in the same
// run as the values, before and after them, in each workflow that measures
// a scaled condition.
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '../..')
const NODES = join(ROOT, '.radical/model/nodes')
const files = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : name.endsWith('.md') ? [join(dir, name)] : []))

/** Fitness functions with a scaled condition, with the trigger they run on. */
const scaled = files(NODES).map((path) => readFileSync(path, 'utf8')).filter((text) => /^type: "fitness-fn"/m.test(text) && /^\s+\S.* scaled$/m.test(text))
  .map((text) => ({ label: /^label: "(.*)"/m.exec(text)[1], trigger: /^trigger: "(.*)"/m.exec(text)?.[1] }))

describe('limits scaled to the machine', () => {
  it('has the reference machine\'s time, and a workflow that measures the machine around each scaled timing', () => {
    expect(scaled.map((f) => f.label)).toContain('Large model stays responsive')
    const reference = JSON.parse(readFileSync(join(ROOT, '.radical/radical.json'), 'utf8')).machine
    expect(reference).toMatchObject({ work: 'builtin' })
    expect(reference.ms).toBeGreaterThan(0)
    for (const { trigger } of scaled) {
      // The workflow that runs radical sense run --trigger <trigger>.
      const workflow = readdirSync(join(ROOT, '.github/workflows')).map((name) => readFileSync(join(ROOT, '.github/workflows', name), 'utf8'))
        .find((text) => text.includes(`sense run --trigger ${trigger}`))
      expect(workflow, `a workflow runs sense run --trigger ${trigger}`).toBeDefined()
      const lines = workflow.split('\n')
      const at = (pattern) => lines.findIndex((line) => pattern.test(line))
      const before = at(/sense machine(?! --again)/)
      const run = at(new RegExp(`sense run --trigger ${trigger}`))
      const after = at(/sense machine --again/)
      expect([before > -1, after > -1]).toEqual([true, true])
      expect(before).toBeLessThan(run)
      expect(after).toBeGreaterThan(run)
      // Into the measurements the check reads, the same file both times.
      const out = (i) => /--out (\S+)/.exec(lines[i])?.[1]
      expect(out(before)).toBe(out(after))
      expect(out(before)).toMatch(/^reports\/metrics\//)
    }
  })
})
