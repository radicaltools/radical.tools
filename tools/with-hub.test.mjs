// tools/with-hub.mjs: what CI's check of the architecture model runs through.
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const run = (...args) => spawnSync(process.execPath, ['tools/with-hub.mjs', ...args], { cwd: ROOT, encoding: 'utf8' })

describe('with-hub', () => {
  it('gives the command this repository\'s catalogue as its Hub', () => {
    const script = 'fetch(process.env.RADICAL_HUB + "/hub/v2/index.json").then((r) => r.json()).then((packs) => console.log(packs.some((p) => p.id === "concern-secrets")))'
    expect(run(process.execPath, '-e', script)).toMatchObject({ status: 0, stdout: 'true\n' })
  }, 30_000)

  it('exits as the command does', () => {
    expect(run(process.execPath, '-e', 'process.exit(3)').status).toBe(3)
    expect(run('no-such-command-here').status).toBe(2)
    expect(run().status).toBe(2)
  }, 30_000)
})
