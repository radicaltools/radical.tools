import { describe, expect, it } from 'vitest'
import { replaceBetween, trimEndOf, trimOf, trimStartOf } from '../src/text'
import { composeEarsSentence, labelFromText, parseEarsSentence } from '../src/metamodel'
import { nodeSummary } from '../src/nodeSummary'
import { parseCondition } from '../src/check/metrics'
import { parseTestReport, testIdParts } from '../src/check/reports'
import { quoteFragments } from '../src/check/words'
import { runModelQuery } from '../src/ai/queryLanguage'
import { parseClarifyReply } from '../src/ai/forge/clarify'
import { readHubProposal } from '../src/ai/forge/hubCheck'
import { sanitizeWireframeSvg } from '../src/wireframe'
import { wikiFieldTitle } from '../src/wikiDocument'
import type { C4Node } from '../src/c4'

describe('trimming by a class of characters', () => {
  it('takes them off the ends and leaves them inside', () => {
    expect(trimEndOf('a/b//', /\//)).toBe('a/b')
    expect(trimStartOf('--a-b-', /-/)).toBe('a-b-')
    expect(trimOf(' -a - b- ', /[-\s]/)).toBe('a - b')
    expect(trimOf('---', /-/)).toBe('')
    expect(trimOf('', /-/)).toBe('')
  })
})

describe('replaceBetween', () => {
  it('replaces each stretch up to the next end, and leaves one nothing closes', () => {
    expect(replaceBetween('/a/${id}/b/${x.y}', '${', '}', () => '{}')).toBe('/a/{}/b/{}')
    expect(replaceBetween('a<![CDATA[b]]>c<![CDATA[d', '<![CDATA[', ']]>', (inside) => inside.toUpperCase())).toBe('aBc<![CDATA[d')
    expect(replaceBetween('none', '${', '}', () => '')).toBe('none')
  })
})

// Each of these held the program for seconds to minutes: a pattern read every
// run of one character again from each of its characters.
describe('a long text of one character is read in linear time', () => {
  const N = 200_000
  const node = (description: string) => ({ id: 'a', type: 'system', label: 'A', description, x: 0, y: 0, width: 1, height: 1 }) as unknown as C4Node
  const ctx = { nodes: {}, relations: {} } as unknown as Parameters<typeof runModelQuery>[1]
  const quietly = (f: () => unknown) => { try { f() } catch { /* refused, and quickly */ } }
  const cases: Array<[string, () => unknown]> = [
    ['an EARS action', () => composeEarsSentence({ ears_type: 'event-driven', action: `a${'.'.repeat(N)}b`, trigger: `x${','.repeat(1)}${' '.repeat(N)}y` })],
    ['an EARS sentence', () => parseEarsSentence(`the system shall x${'.'.repeat(N)}y`)],
    ['a label', () => labelFromText(`x${','.repeat(N)}y`)],
    ['an element summary', () => nodeSummary(node(`x${'·'.repeat(N)}y`), {}, {})],
    ['a condition', () => parseCondition(`a${' '.repeat(N)}b`)],
    ['a condition with a label', () => parseCondition(`a{b=${' '.repeat(N)}"} <= 1`)],
    ['a test id', () => testIdParts(`a${' '.repeat(N)}b`)],
    ['a JUnit attribute', () => parseTestReport(`<testsuite><testcase ${'-'.repeat(N)}></testcase></testsuite>`, 'r.xml')],
    ['a quote', () => quoteFragments(`x${'"'.repeat(N)}y`)],
    ['a model query', () => quietly(() => runModelQuery(`x${' '.repeat(N)}y`, ctx))],
    ['a FIND query', () => quietly(() => runModelQuery(`FIND x${' '.repeat(N)}y`, ctx))],
    ['a LIST query', () => quietly(() => runModelQuery(`LIST systems WHERE x${' '.repeat(N)}y`, ctx))],
    ['an AI answer with an open fence', () => parseClarifyReply(`\`\`\`${' '.repeat(N)}`)],
    ['an AI answer of open braces', () => readHubProposal('{'.repeat(N), [])],
    ['an SVG with no end', () => sanitizeWireframeSvg('<svg'.repeat(N / 4))],
    ['an SVG of open scripts', () => sanitizeWireframeSvg(`<svg>${'<script'.repeat(20_000)}</svg>`)],
    ['a field title', () => wikiFieldTitle(`x${' '.repeat(N)}y`)],
  ]
  it.each(cases)('%s', (_, read) => {
    const from = performance.now()
    read()
    expect(performance.now() - from).toBeLessThan(1000)
  })
})
