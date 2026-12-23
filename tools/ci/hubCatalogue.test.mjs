// The deploy writes one catalogue version (fitness function of that name,
// ADR The Hub's catalogue has its version in its address): desktop apps
// installed long ago read hub/index.json and hub-data.json, so deploy.yml
// writes the catalogue at its own version's address and leaves those alone.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import yaml from 'js-yaml'

const ROOT = join(import.meta.dirname, '../..')
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const HUB_DIR = /export const HUB_DIR = '([^']+)'/.exec(read('packages/common/src/hubFormat.ts'))[1]
const BUCKET = 's3://${{ secrets.HUB_S3_BUCKET }}/'

/** What the steps write to or delete from the Hub's bucket, in order. */
export function hubWrites(steps) {
  return steps.flatMap((step, at) => (step.run ?? '')
    .replace(/^\s*#.*$/gm, '').replace(/\\\n/g, ' ').split('\n')
    .filter((line) => /\baws s3(api)? /.test(line) && line.includes('HUB_S3_BUCKET'))
    .map((line) => {
      const words = line.trim().split(/ (?!secrets|}})/).filter(Boolean)
      return { at, verb: words[2], to: words.filter((w) => w.startsWith(BUCKET)).at(-1)?.slice(BUCKET.length), sweeps: /--(delete|recursive)\b/.test(line) }
    }))
}

/** Those that reach what an older app reads: any address under hub/ but this version's, hub-data.json, or a level above that is swept. */
export const reachOlder = (writes) => writes.filter(({ to, sweeps }) =>
  to === undefined || to === 'hub-data.json' || (to.startsWith('hub/') && !to.startsWith(`${HUB_DIR}/`)) || (sweeps && 'hub/'.startsWith(to)))

describe('The deploy writes one catalogue version', () => {
  const steps = yaml.load(read('.github/workflows/deploy.yml')).jobs.deploy.steps
  const writes = hubWrites(steps)

  it('the catalogue goes to the address of this version, and nothing an older app reads is written or deleted', () => {
    expect(writes.length).toBeGreaterThan(3)
    const catalogue = writes.filter((w) => w.to?.startsWith('hub/'))
    expect(catalogue).toEqual([expect.objectContaining({ verb: 'sync', to: `${HUB_DIR}/`, sweeps: true })])
    expect(steps[catalogue[0].at].run).toContain(`apps/hub/out/${HUB_DIR}/ `)
    expect(reachOlder(writes)).toEqual([])
  })

  it('the catalogue is there before the Studio and the Hub that ask for it', () => {
    const catalogue = writes.find((w) => w.to === `${HUB_DIR}/`).at
    const pages = steps.flatMap((s, i) => (/^\s*aws s3 .*\/index\.html/m.test((s.run ?? '').replace(/\\\n/g, ' ')) ? [i] : []))
    expect(pages.length).toBeGreaterThanOrEqual(2)
    expect(catalogue).toBeLessThan(Math.min(...pages))
  })

  it.each([
    ['the old address', `aws s3 sync apps/hub/out/hub/ \\\n  ${BUCKET}hub/ --delete`],
    ['the old single file', `aws s3 cp apps/hub/out/hub-data.json ${BUCKET}hub-data.json`],
    ['one old pack', `aws s3 cp x.radical ${BUCKET}hub/concern/x.radical`],
    ['the whole bucket swept', `aws s3 sync apps/hub/out/ ${BUCKET} --delete`],
    ['the old catalogue removed', `aws s3 rm ${BUCKET}hub --recursive`],
  ])('finds a deploy that reaches %s', (_, run) => {
    expect(reachOlder(hubWrites([{ run }]))).toHaveLength(1)
  })
})
