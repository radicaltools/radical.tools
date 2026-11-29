import { describe, expect, it } from 'vitest'
import { builtInGovernanceMetamodel } from '../src/metamodel'
import { buildForgeStagePrompt, stageWordIssues, WORD_STAGES } from '../src/ai/forge'
import type { C4Node, C4Relation } from '../src/c4'

const node = (id: string, type: string, label: string, extra: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 80, collapsed: false, ...extra }) as unknown as C4Node
const rel = (id: string, sourceId: string, targetId: string, quote?: string): C4Relation =>
  ({ id, sourceId, targetId, relationType: 'derives', ...(quote ? { quote } : {}) }) as unknown as C4Relation

describe('the person\'s words after a Forge stage', () => {
  const metamodel = builtInGovernanceMetamodel()
  const need = node('n', 'need', 'Click & collect', { description: 'Readers reserve a book online and pick it up within two hours.\n\nQ: Can a reader cancel?\nA: Yes, until it is ready' })
  const before = { nodes: { n: need }, relations: {} }

  it('names a requirement that quotes nothing, a quote the need does not hold, and none for one quoted right', () => {
    const nodes = { n: need, r1: node('r1', 'requirement', 'Reserve a book', { ears_type: 'ubiquitous', action: 'let a reader reserve a book online' }), r2: node('r2', 'requirement', 'Cancel', { ears_type: 'ubiquitous', action: 'let a reader cancel until it is ready' }), r3: node('r3', 'requirement', 'Pick up', { ears_type: 'ubiquitous', action: 'hold the book' }) }
    const relations = { a: rel('a', 'r1', 'n'), b: rel('b', 'r2', 'n', 'Yes, until it is ready'), c: rel('c', 'r3', 'n', 'pick it up within one day') }
    const issues = stageWordIssues(before, nodes, relations, metamodel)
    expect(issues.map((i) => i.id).sort()).toEqual(['derives-quote-missing', 'derives-quote-not-in-need'])
    expect(issues.find((i) => i.id === 'derives-quote-missing')!.message).toContain('Requirement "Reserve a book" derives from need "Click & collect" without quoting')
    expect(issues.find((i) => i.id === 'derives-quote-not-in-need')!.message).toContain('"pick it up within one day", which need "Click & collect" does not say')
    // What the model had before the stage is not the stage's.
    expect(stageWordIssues({ nodes, relations }, nodes, relations, metamodel)).toEqual([])
    expect([...WORD_STAGES]).toEqual(['requirements', 'scenarios'])
  })

  it('the Requirements stage asks for the quote on each derives relation to the need', () => {
    const prompt = buildForgeStagePrompt('requirements', 'A shop.', '', '', '', { id: 'n', label: 'Shop' }, [])
    expect(prompt).toContain('On each `derives` relation to the need set `properties.quote` to the words of the')
    expect(prompt).toContain('copied exactly as written, at least two words, one fragment a line')
  })
})
