import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { HUB_DIR } from '@radical/common/hubFormat'
import { DEFAULT_HUB, HUB_ADDRESS_RULE, HubReader, hubAddress, hubGet, hubName, hubNote, type HubReading } from '@radical/common/hubReader'
import { REPOSITORY_FILE, parseRepositoryFile, serializeRepositoryFile, type RepositoryFile } from '@radical/common/repositoryMapping'
import { checkHubFolder, packsOf, writeHubIndex } from '@radical/hub-catalogue/folder'
import { ProjectHub, acceptHub, defaultHub, namedHub } from '@radical/node-files/projectHub'
import { repositoryFileOf } from '@radical/node-files/repositoryLayout'
import type { Io } from './check'
import { modelFolderArg } from './modelFolder'

export const HUB_USAGE = `Usage: radical hub [command]

The Hub this project takes its concern packs from: ${hubName(DEFAULT_HUB)}, or
the one "hub" in ${REPOSITORY_FILE} names. radical check, Studio and the
MCP server all read it there; none has packs of its own.

  radical hub                   which Hub it is, and whether it answers
  radical hub use <address>     take another one: writes it into
                                ${REPOSITORY_FILE}, and accepts it on this
                                computer ("default" goes back to ours)
  radical hub trust             accept the Hub the repository names, on this
                                computer. Until then nothing is read from
                                it: the texts of its packs go into the model
                                and to your AI agent. In CI it is read
                                without this

A Hub of your own is a folder any web server can serve:

  radical hub copy <folder>     put the packs of a Hub into the folder, to
                                start from; one changed there stays as it is
                                (--force replaces it)
  radical hub build <folder>    check the packs in <folder>/${HUB_DIR}/ and
                                write their list; serve <folder> at the
                                address the projects then use

  --from <address>  the Hub to copy (default: ${hubName(DEFAULT_HUB)})
  --folder <dir>    the model folder (default: the repository's .radical/model)

Exit status: 0 done, 1 build found a mistake in a pack (and wrote nothing),
2 it could not run.`

/** What a reading comes to, for people. */
function said(reading: HubReading): string {
  const { hub, state, concepts } = reading
  const note = hubNote(reading)
  return state === 'read' ? `The Hub is ${hubName(hub)}: ${concepts.length} pack${concepts.length === 1 ? '' : 's'}.${note ? ` ${note}` : ''}` : note
}

export async function hubCommand(args: string[], io: Io): Promise<number> {
  let parsed
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: { from: { type: 'string' }, force: { type: 'boolean', default: false }, folder: { type: 'string' }, help: { type: 'boolean', short: 'h', default: false } } })
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${HUB_USAGE}`)
    return 2
  }
  const { values, positionals } = parsed
  if (values.help) { io.out(HUB_USAGE); return 0 }
  const [command, target, ...more] = positionals
  const takes = ['use', 'copy', 'build'].includes(command)
  if (more.length || (command && !takes && command !== 'trust') || takes !== (target !== undefined)) { io.err(HUB_USAGE); return 2 }
  try {
    if (command === 'build') return build(resolve(io.cwd, target), target, io)
    if (command === 'copy') return await copy(resolve(io.cwd, target), target, values.from, values.force, io)
    const env = io.env ?? process.env
    const folder = resolve(io.cwd, await modelFolderArg(values.folder, io.cwd))
    if (command === 'use') return await nameHub(folder, target, io)
    if (command === 'trust' && !await trust(folder, env, io)) return 0
    io.out(said(await new ProjectHub(folder, { env }).read()))
    return 0
  } catch (error) {
    io.err(`radical hub: ${(error as Error).message}`)
    return 2
  }
}

/** Whether there was a Hub to accept. */
async function trust(folder: string, env: NodeJS.ProcessEnv, io: Io): Promise<boolean> {
  const hub = await namedHub(folder)
  if (!hub) { io.out(`The repository names no Hub, so it is ${hubName(defaultHub(env))}, which needs no accepting.`); return false }
  await acceptHub(hub, env)
  io.out(`Accepted on this computer: ${hubName(hub)}.`)
  return true
}

async function nameHub(folder: string, target: string, io: Io): Promise<number> {
  const env = io.env ?? process.env
  const hub = target === 'default' ? undefined : hubAddress(target)
  if (hub === null) { io.err(`${target} is no Hub's address: it has to be ${HUB_ADDRESS_RULE}.`); return 2 }
  const { file } = await repositoryFileOf(folder)
  const where = relative(io.cwd, file) || REPOSITORY_FILE
  const text = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error })
  const repository: RepositoryFile = text === null ? { implements: [], verifies: [] } : parseRepositoryFile(text, where)
  const { hub: _before, ...rest } = repository
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, serializeRepositoryFile({ ...rest, ...(hub ? { hub } : {}) } as RepositoryFile))
  // The person typed the address: that accepts it here.
  if (hub) await acceptHub(hub, env)
  io.out(hub ? `${where} names ${hubName(hub)}. Commit it: everyone in the project and CI then use it.` : `${where} names no Hub: the project uses ${hubName(defaultHub(env))}.`)
  io.out(said(await new ProjectHub(folder, { env }).read()))
  return 0
}

function build(folder: string, shown: string, io: Io): number {
  const { entries, problems, notes } = checkHubFolder(folder)
  for (const note of notes) io.err(`! ${note}`)
  if (problems.length) {
    io.err(`${problems.map((p) => `✖ ${p}`).join('\n')}\n\nNothing written: the list of ${shown} is as it was.`)
    return 1
  }
  writeHubIndex(folder, entries)
  io.out(`${shown} is a Hub of ${entries.length} pack${entries.length === 1 ? '' : 's'}: ${entries.map((e) => e.doc.hub.name).join(', ')}.
Serve the folder with any web server, over https. For Studio in the browser the
server has to let https://studio.radical.tools read it (the header
Access-Control-Allow-Origin). Then, in each project: radical hub use <address>`)
  return 0
}

async function copy(folder: string, shown: string, from: string | undefined, force: boolean, io: Io): Promise<number> {
  const hub = from === undefined ? defaultHub(io.env ?? process.env) : hubAddress(from)
  if (!hub) { io.err(`${from} is no Hub's address: it has to be ${HUB_ADDRESS_RULE}.`); return 2 }
  // The person named it in this command.
  const reader = new HubReader({ get: hubGet(), accepted: () => true })
  const reading = await reader.read(hub)
  if (reading.state !== 'read') { io.err(`The Hub ${hubName(hub)} was not read: ${reading.problem}.`); return 2 }
  // All of them before the first is written.
  const packs = await Promise.all(reading.concepts.map(async ({ id, file }) => ({ file, content: JSON.stringify(await reader.pack(hub, id), null, 2) + '\n' })))
  const kept: string[] = []
  let written = 0
  for (const { file, content } of packs) {
    const path = join(packsOf(folder), file)
    const before = await readFile(path, 'utf8').catch(() => null)
    if (before === content) continue
    if (before !== null && !force) { kept.push(file); continue }
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
    written++
  }
  io.out(`Copied ${written} of the ${packs.length} packs of ${hubName(hub)} into ${join(shown, HUB_DIR)}.${kept.length ? ` Different there, and left as they are (--force replaces them): ${kept.join(', ')}.` : ''}`)
  return build(folder, shown, io)
}
