#!/usr/bin/env node
// Runs a command with this repository's own catalogue as the Hub
// (RADICAL_HUB): a pull request that changes a pack and the model with it is
// checked against the pack it brings, not the one hub.radical.tools serves
// today, and needs no network.
//
//   node tools/with-hub.mjs <command> [arguments]
//
// Exits as the command does.

import { spawn } from 'node:child_process'
import { serveHub } from '../packages/hub-catalogue/serve.mjs'

const [command, ...args] = process.argv.slice(2)
if (!command) { console.error('node tools/with-hub.mjs <command> [arguments]'); process.exit(2) }

const hub = await serveHub()
const child = spawn(command, args, { stdio: 'inherit', env: { ...process.env, RADICAL_HUB: hub.address } })
child.on('error', (error) => { console.error(`${command}: ${error.message}`); process.exit(2) })
child.on('exit', (code) => process.exit(code ?? 1))
