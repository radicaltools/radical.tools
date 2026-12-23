// Vitest's global setup for the programs that read a Hub: this repository's
// catalogue served on this computer, named in RADICAL_HUB for the tests and
// the programs they start, and a list of accepted Hubs of the run's own, so
// no test reads the network or the person's settings.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HUB_ENV } from '@radical/common/hubReader'
import { serveHub } from './serve'

/** What a program a test starts needs to read that Hub, where it does not
 *  get the whole environment (the MCP client passes a few variables). */
export const hubEnv = (): Record<string, string> => ({ [HUB_ENV]: process.env[HUB_ENV] ?? '', XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME ?? '' })

export default async function setup(): Promise<() => Promise<void>> {
  const hub = await serveHub()
  const config = mkdtempSync(join(tmpdir(), 'radical-hub-config-'))
  process.env[HUB_ENV] = hub.address
  process.env.XDG_CONFIG_HOME = config
  return async () => {
    await hub.close()
    rmSync(config, { recursive: true, force: true })
  }
}
