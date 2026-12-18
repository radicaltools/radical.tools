// A command a sensor runs. What it prints is never shown: it can hold
// secrets, and a terminal is also a CI log and the transcript of an agent
// that started the run (ADR What a sensor prints is not shown). It goes to
// the file --log names, when one is asked for, and else nowhere.

import { spawn } from 'node:child_process'
import { mkdir, open } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { SensorInput } from './types'

/** Runs `command` in `cwd` and returns its exit code, saying when it is an
 *  error. Throws when the command cannot be started. */
export async function runSensorCommand(
  command: string, args: string[],
  { cwd, env, log, say }: { cwd: string; env?: NodeJS.ProcessEnv } & Pick<SensorInput, 'log' | 'say'>,
): Promise<number> {
  if (log) await mkdir(dirname(log), { recursive: true })
  // Appended: an adapter may run its command more than once. Only for its
  // user to read, as it may hold what the command should not have printed.
  const file = log ? await open(log, 'a', 0o600) : undefined
  const output = file ? file.fd : 'ignore'
  try {
    const code = await new Promise<number>((resolve, reject) => {
      const child = spawn(command, args, { cwd, ...(env ? { env } : {}), stdio: ['ignore', output, output], shell: process.platform === 'win32' })
      child.on('error', (error) => reject(new Error(`cannot run ${command}: ${error.message}`)))
      child.on('close', (status, signal) => resolve(status ?? (signal ? 128 : 1)))
    })
    if (code !== 0) say?.(`${command} exited with ${code}; what it printed is ${log ? `in ${log}` : 'not shown, as it may hold secrets (--log keeps it in a file)'}.`)
    return code
  } finally {
    await file?.close()
  }
}
