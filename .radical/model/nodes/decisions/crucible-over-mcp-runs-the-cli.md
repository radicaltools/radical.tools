---
id: "9dbe2e0e-5c64-4b3f-89a9-47639f113263"
type: "adr"
label: "Crucible over MCP runs the CLI"
alternatives: "Bundle the CLI's commands into the server: a second copy of the commands in the server's package, and an app depending on another app, which the workspace rules forbid. Ship the agent skills with radical setup: the steps would stay prose an agent follows rather than results it gets back, and only Claude Code reads skills."
consequences: "Each step has one implementation, tested once, and works the same from a terminal, CI and an agent. The server needs the CLI: a project without it fetches it through npx on the first call. A step an agent takes is checked by a command after it: explore verify re-runs every script, harden --gate checks every fix."
context: "Crucible had only CLI commands (radical fuzz, harden, explore) and two agent skills kept in this repository, so an agent in another project had no way to run a cycle. Forge and Assay are reached through tools of the MCP server. The person asked for Crucible available through MCP, with a deterministic flow and as little AI as possible."
date: "2026-12-04"
decision: "The MCP server gets crucible_* tools. Each runs one command of the radical CLI in the model's repository (the repository's own node_modules/.bin/radical, else the CLI of the server's version through npx) and returns the command's output and exit status as they are. crucible_start returns the state of the repository's Crucible and the fixed steps of a cycle. Only two steps need an agent: exploring the product in a round, and writing a fix. Every other step (fuzzing, recording, replaying, the fails-first gate, binding a test, the check) is a command whose result depends only on the repository."
status: "accepted"
---
