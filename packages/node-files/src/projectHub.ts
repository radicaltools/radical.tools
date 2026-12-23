// The Hub of a project for the programs that run on Node (the CLI and the MCP
// server; ADR One Hub address, read live): its address from the repository's
// .radical/radical.json, the Hubs the person accepted on this computer, and
// the copy kept beside the model. @radical/common/hubReader does the reading.

import { homedir } from 'node:os'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DEFAULT_HUB, HUB_ADDRESS_RULE, HUB_ENV, HubReader, KEPT_HUB_FILE, hubAddress, hubGet, type HubReading } from '@radical/common/hubReader'
import { readRepositoryMapping } from './repositoryLayout'
import { readEditorStateFile, writeEditorStateFile } from './selectionFile'

type Env = Record<string, string | undefined>

/** The person's list of the Hubs they accepted: outside every repository,
 *  so none can accept its own. */
export const acceptedHubsFile = (env: Env = process.env): string =>
  join(env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config'), 'radical', 'hubs.json')

/** The Hubs the person accepted on this computer. */
export async function acceptedHubs(env: Env = process.env): Promise<string[]> {
  try {
    const raw = JSON.parse(await readFile(acceptedHubsFile(env), 'utf8')) as { accepted?: unknown }
    return Array.isArray(raw.accepted) ? raw.accepted.map(hubAddress).filter((h): h is string => !!h) : []
  } catch {
    return []
  }
}

export async function acceptHub(hub: string, env: Env = process.env): Promise<void> {
  const file = acceptedHubsFile(env)
  const accepted = [...new Set([...await acceptedHubs(env), hub])]
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify({ accepted }, null, 2) + '\n')
}

/** The Hub of a project that names none: RADICAL_HUB, or hub.radical.tools. */
export function defaultHub(env: Env = process.env): string {
  if (!env[HUB_ENV]) return DEFAULT_HUB
  const hub = hubAddress(env[HUB_ENV])
  if (!hub) throw new Error(`${HUB_ENV} is the address of a Hub: ${HUB_ADDRESS_RULE}`)
  return hub
}

/** In CI nobody can be asked: what the repository names is read. */
export const inCi = (env: Env = process.env): boolean => !!env.CI && env.CI !== 'false' && env.CI !== '0'

/** The Hub the repository of the model in `folder` names; null when it names
 *  none. Throws when its radical.json does not read. */
export async function namedHub(folder: string): Promise<string | null> {
  return (await readRepositoryMapping(folder))?.hub ?? null
}

/** The Hub of the project whose model is in one folder. */
export class ProjectHub {
  private readonly reader: HubReader
  private readonly env: Env

  /** `keep: false`: what is read is not kept beside the model. */
  constructor(private readonly folder: string, { env = process.env, keep = true }: { env?: Env; keep?: boolean } = {}) {
    this.env = env
    this.reader = new HubReader({
      get: hubGet(),
      ours: [defaultHub(env)],
      accepted: async (hub) => inCi(env) || (await acceptedHubs(env)).includes(hub),
      kept: () => readEditorStateFile(folder, KEPT_HUB_FILE),
      ...(keep ? { keep: (text: string) => writeEditorStateFile(folder, KEPT_HUB_FILE, text) } : {}),
    })
  }

  async address(): Promise<string> {
    return await namedHub(this.folder) ?? defaultHub(this.env)
  }

  /** The list of its packs; throws only when the repository's file, or
   *  RADICAL_HUB, holds no address. */
  async read(again = false): Promise<HubReading> {
    return this.reader.read(await this.address(), again)
  }

  async pack(id: string): ReturnType<HubReader['pack']> {
    return this.reader.pack(await this.address(), id)
  }
}
