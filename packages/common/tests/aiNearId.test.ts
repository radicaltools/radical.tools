import { describe, it, expect } from 'vitest'
import { nearKnownId, resolveWithNearIds } from '../src/ai/nearId'
import { runTool } from '../src/ai/tools/index'
import type { ToolRunContext } from '../src/ai/tools/types'
import { createModelFacade } from '../src/ai/modelFacade'
import { builtInGovernanceMetamodel } from '../src/metamodel/index'

const REAL = '802833fe-073f-443b-b190-31fe00212e5c'
const TYPO = '802833fe-073f-443b-b211-31fe00212e5c'
const ask = (id: string, ids: string[]) => nearKnownId(id, (x) => ids.includes(x), () => ids)

describe('an id a model mistyped', () => {
  it('is read as the one known id with its first eight characters, a few characters off', () => {
    expect(ask(TYPO, [REAL, 'a1b2c3d4-0000-4000-8000-000000000000'])).toBe(REAL)
  })
  it('stays as written when two known ids could be meant', () => {
    expect(ask(TYPO, [REAL, '802833fe-073f-443b-b2a1-31fe00212e5c'])).toBeNull()
  })
  it('stays as written when it differs in more than four characters', () => {
    expect(ask('802833fe-ffff-ffff-b190-31fe00212e5c', [REAL])).toBeNull()
  })
  it('leaves known ids, tempIds and other words alone', () => {
    expect(ask(REAL, [REAL])).toBeNull()
    expect(ask('event_email_notification', [REAL])).toBeNull()
    const resolve = resolveWithNearIds(new Map([[TYPO, 'temp-target']]), { getNodes: () => ({ [REAL]: {} }), getRelations: () => ({}) })
    expect(resolve(TYPO)).toBe('temp-target')
    expect(resolve(REAL)).toBe(REAL)
  })

  it('lets a relation to a mistyped id reach the element it was copied from', async () => {
    const facade = createModelFacade({ nodes: [], relations: [], metamodel: builtInGovernanceMetamodel() })
    const temps = new Map<string, string>()
    const ctx: ToolRunContext = {
      diagram: facade,
      resolveId: resolveWithNearIds(temps, facade),
      registerTempId: (t, r) => { temps.set(t, r) },
      resetTempIds: () => temps.clear(),
      placeNext: () => ({ x: 0, y: 0 }),
    }
    await runTool('add_node', { tempId: 'a', type: 'requirement', label: 'Reserve a book' }, ctx)
    await runTool('add_node', { tempId: 'b', type: 'need', label: 'Click & collect' }, ctx)
    const real = temps.get('b')!
    const typo = `${real.slice(0, 24)}${real[24] === '0' ? '1' : '0'}${real.slice(25)}`
    const result = await runTool('add_relation', { sourceId: 'a', targetId: typo, relationType: 'derives' }, ctx)
    expect(result.ok).toBe(true)
    expect(Object.values(facade.getRelations()).some((r) => r.targetId === real)).toBe(true)
  })
})
