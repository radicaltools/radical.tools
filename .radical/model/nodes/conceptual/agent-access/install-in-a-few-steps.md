---
id: "fbf0bc24-f535-4e68-a459-47ee6f253a26"
type: "need"
label: "Install in a few steps"
kind: "stakeholder-note"
source: "Product owner, 2026-10-27"
---

Installing radical.tools should take a few guided steps, without editing MCP configuration files by hand.

- **Guided setup in the CLI, not a shell script.** A guided `radical setup` in the published CLI (`npx @radicaltools/cli setup`) that asks for the model folder and the agents, writes their MCP configuration and offers the git hooks.
- **Checking the installation.** `radical setup --status`, which checks every link from Node to a server answering for the folder. There is no separate `radical doctor` command.
- **Starting from an empty folder.** The scenario: I create a folder, go into it, and run `radical.sh setup` or `radical.cmd setup`. For this there are two small launchers on radical.tools, radical.sh and radical.cmd, that find Node.js or download it and run the CLI; the steps stay in radical setup, which also offers to start a git repository in a new folder.
- **Later.** A Claude Desktop extension (.mcpb) and a Claude Code plugin may follow.
