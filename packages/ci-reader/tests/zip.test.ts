import { describe, expect, it } from 'vitest'
import { unzip } from '../src/zip'
import { zip } from './zip'

describe('an artifact of a run', () => {
  it('gives the files asked for, and leaves the others unread', async () => {
    const archive = zip([{ name: 'metrics/1.json', text: '{"format":"radical-metrics"}' }, { name: 'vitest.json', text: '{"numTotalTests":423}', stored: true }])
    expect(await unzip(archive, (name) => name.startsWith('metrics/'))).toEqual([{ name: 'metrics/1.json', text: '{"format":"radical-metrics"}' }])
    expect((await unzip(archive, () => true)).map((f) => f.name)).toEqual(['metrics/1.json', 'vitest.json'])
    expect(await unzip(new Uint8Array([1, 2, 3]), () => true)).toEqual([])
  })
})
