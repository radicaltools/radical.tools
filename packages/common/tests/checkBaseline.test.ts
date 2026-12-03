import { describe, expect, it } from 'vitest'
import { evaluateMetric, parseBaselineStore, parseCondition, parseMeasurementStore, serializeMeasurementStore, type Measurement } from '../src/check'

const at = (day: number, value: number): Measurement => ({ metric: 'open', value, unit: 'ms', labels: {}, source: 's', at: `2026-12-0${day}T00:00:00.000Z` })

describe('a baseline kept beside the model', () => {
  it('compares a measurement with earlier ones, never with itself', () => {
    const text = serializeMeasurementStore([at(3, 200)], [at(1, 100), at(2, 100), at(3, 200)])
    const [now, before] = [parseMeasurementStore(text), parseBaselineStore(text)]
    expect(before).toHaveLength(3)
    const condition = parseCondition('open <= baseline + 20%') as Parameters<typeof evaluateMetric>[0]
    const check = (history: Measurement[]) => evaluateMetric(condition, now, undefined, Date.parse('2026-12-03T01:00:00Z'), history)
    expect(check(before)).toMatchObject({ outcome: 'failed', detail: expect.stringContaining('the median of 2') })
    expect(check([at(3, 200)]).outcome).toBe('not-run')
    expect(parseBaselineStore(serializeMeasurementStore([at(3, 200)]))).toEqual([])
  })
})
