// A command's exit status and how long it ran: for a check that is a
// script rather than a test runner (`node tools/check-workspaces.mjs`),
// stated in the model as `<name>.exit_code == 0`.

import { runSensorCommand } from './process'
import type { SensorAdapter } from './types'

export const commandAdapter: SensorAdapter = {
  name: 'command',
  description: 'runs a command and measures its exit code and its duration in seconds',
  usage: `radical sense command [--name <metric>] -- <command> [args…]

  --name <metric>   the metric prefix (default: command): <metric>.exit_code
                    and <metric>.duration (s)
  What the command prints is not shown: it may hold secrets. --log <file>
  keeps it. radical sense exits 0 whatever the command's exit code, which the model judges (\`<metric>.exit_code == 0\`).`,
  options: { name: { type: 'string' } },
  async measure({ args, options, cwd, log, say }) {
    if (!args.length) throw new Error('no command after --')
    const name = typeof options.name === 'string' && options.name ? options.name : 'command'
    const started = process.hrtime.bigint()
    const code = await runSensorCommand(args[0], args.slice(1), { cwd, log, say })
    const seconds = Number(process.hrtime.bigint() - started) / 1e9
    return [
      { metric: `${name}.exit_code`, value: code },
      { metric: `${name}.duration`, value: Math.round(seconds * 1000) / 1000, unit: 's' },
    ]
  },
  fixture: { args: [process.execPath, '-e', 'process.exit(3)'], options: { name: 'fixture' } },
}
