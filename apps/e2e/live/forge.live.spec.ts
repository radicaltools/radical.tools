// A live Radical Forge run in Studio, with a real model (ADR Live Forge
// tests by hand, recordings in every PR). Started by apps/bench/forge-live
// (npm run forge:live), never by the e2e suite: it needs ANTHROPIC_API_KEY
// and costs tokens. It writes the model and a report of the run to
// FORGE_LIVE_OUT and, with FORGE_LIVE_RECORD, what the model answered.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from '@playwright/test'
import { FORGE_SEED, driveForge, fixedIds, passThrough, prepareStudio, savedModel, type ForgeRecording, type RecordedExchange } from '../support/forgeRecording'

const key = process.env.ANTHROPIC_API_KEY ?? ''
const briefFile = process.env.FORGE_LIVE_BRIEF ?? ''
const out = process.env.FORGE_LIVE_OUT ?? ''
const model = process.env.FORGE_LIVE_MODEL ?? 'claude-haiku-4-5'
const record = process.env.FORGE_LIVE_RECORD ?? ''

test('a live Radical Forge run in Studio', async ({ page }) => {
  test.skip(!key || !briefFile || !out, 'Started by npm run forge:live (apps/bench), with ANTHROPIC_API_KEY.')
  test.setTimeout(120 * 60_000)
  const brief = JSON.parse(readFileSync(briefFile, 'utf8')) as { id: string; brief: string }
  mkdirSync(out, { recursive: true })
  const exchanges: RecordedExchange[] = []
  await fixedIds(page, FORGE_SEED)
  await prepareStudio(page, { key, model })
  await passThrough(page, record ? exchanges : undefined)
  const lines: string[] = []
  const report = await driveForge(page, brief.brief, { log: (line) => { lines.push(`${new Date().toISOString().slice(11, 19)} ${line}`); console.log(line) } })
  writeFileSync(join(out, 'model.json'), JSON.stringify(await savedModel(page), null, 2))
  writeFileSync(join(out, 'run.json'), JSON.stringify({ ...report, model }, null, 2))
  writeFileSync(join(out, 'steps.log'), lines.join('\n') + '\n')
  if (record) {
    const recording: ForgeRecording = { format: 'radical-forge-recording', version: 1, brief: brief.id, text: brief.brief, model, recordedAt: new Date().toISOString(), seed: FORGE_SEED, stopped: report.stopped, exchanges }
    mkdirSync(dirname(record), { recursive: true })
    writeFileSync(record, JSON.stringify(recording, null, 1) + '\n')
  }
})
