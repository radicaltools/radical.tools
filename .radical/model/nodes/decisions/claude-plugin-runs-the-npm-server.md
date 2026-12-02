---
id: "eb313952-6fa0-4dad-a6e2-5af78e4ad599"
type: "adr"
label: "Claude plugin runs the npm server"
alternatives: "The server bundled into the plugin: over the size limit and minified, and a second copy of the build to keep. A repository of its own: one more to release. The directory following main: a version not yet on npm between the merge and the publish. A tag: cannot move while a reviewer holds the plugin. The folder plugins/radical-tools: a second place for what is released, beside apps. apps/anthropic: named after the company, not what is in it."
consequences: "One server to build and release. A reviewer may hold each version, since a package run by npx resolves its dependencies at install. The version in the directory can be behind npm. The job needs contents: write. The plugin needs Node.js 20.11 or newer on the machine."
context: "Anthropic's directory takes a local MCP server only inside a plugin. A plugin may run a file of its own or a package through npx at an exact version; files over 256 KiB and minified code are held for a reviewer, and the server's build is several megabytes. The directory follows a branch, and main carries a release's version before npm has it."
date: "2026-12-02"
decision: "The plugin radical-tools is the folder apps/claude-plugin: plugin.json, .mcp.json, a README, a licence and an icon, no code. It runs @radicaltools/mcp through npx at the exact version of the release. After the package is on npm, a job of npm-publish.yml commits the folder alone to the branch claude-plugin, which the directory follows."
status: "accepted"
---
