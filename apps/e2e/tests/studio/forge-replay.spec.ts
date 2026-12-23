// A whole Radical Forge run in Studio as a real model answered it, replayed
// with no network and no key (ADR Live Forge tests by hand, recordings in
// every PR). The recordings are made by the live Forge tests with --record
// (npm run forge:live -w @radical/bench -- --record); one that no longer
// fits Studio's calls says so, and is made again.

import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'
import { forgeModelCheck } from '@radical/common/ai/forge'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import type { DiagramData } from '@radical/common/c4'
import { driveForge, fixedIds, prepareStudio, replay, savedModel, type ForgeRecording } from '../../support/forgeRecording'

const DIR = fileURLToPath(new URL('../../fixtures/forge-recordings/', import.meta.url))
const recordings = readdirSync(DIR).filter((f) => f.endsWith('.json'))

for (const file of recordings) {
  const recording = JSON.parse(readFileSync(DIR + file, 'utf8')) as ForgeRecording
  test(`a recorded Forge run replays: ${recording.brief}, as ${recording.model} answered it`, async ({ page }) => {
    test.setTimeout(10 * 60_000)
    const mismatches: string[] = []
    await fixedIds(page, recording.seed)
    await prepareStudio(page, { key: 'replay', model: recording.model })
    await replay(page, recording, mismatches)
    const report = await driveForge(page, recording.text, { timeoutMs: 8 * 60_000 })
    expect(mismatches, 'Studio asked what the recording does not hold: make it again (npm run forge:live -w @radical/bench -- --record)').toEqual([])
    // The stages the recorded run stopped at their round limit, and no other.
    expect(report.stopped).toEqual(recording.stopped ?? [])
    const data = await savedModel(page) as DiagramData
    data.metamodel = builtInGovernanceMetamodel()
    const check = forgeModelCheck(data, null)
    expect(check.toFix.map((f) => `${f.rule}: ${f.message}`)).toEqual([])
    expect(data.nodes.filter((n) => n.type === 'requirement').length).toBeGreaterThan(0)
    // Each concern is decided once: settled again for elements made later, its decision covers them, no second copy comes in.
    const concerns = data.nodes.flatMap((n) => { const c = (n as unknown as { concern?: string }).concern; return n.type === 'adr' && c ? [c] : [] })
    expect(concerns.length).toBeGreaterThan(0)
    expect(concerns.filter((c, i) => concerns.indexOf(c) !== i)).toEqual([])
  })
}
