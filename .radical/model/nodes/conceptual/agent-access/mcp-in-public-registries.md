---
id: "17da5498-eae4-4aa9-9581-7da712e36124"
type: "need"
label: "MCP in public registries"
kind: "stakeholder-note"
source: "Product owner, 2026-12-02"
---

"I want to register the MCP ... in the MCP registry, later in Anthropic's registry."
Asked under which name to register the server in the MCP Registry (the name is permanent, a change means a new entry), io.github.radicaltools/mcp (ownership confirmed by GitHub Actions, no keys and no DNS change, tied to the GitHub organization) or tools.radical/mcp (named after the domain, with a DNS record and a secret key), the product owner chose "io.github.radicaltools/mcp".
"Yes, now the plugin for Anthropic."
Told that the plugin works in every project of the user, also where there is no Radical model yet, and that the MCP server then ends with an error, asked what it should do instead, wait for the request (the server starts and writes nothing; Claude makes a model in .radical/model only when the user asks), make a model at once, or ask for a folder at install, the product owner chose "Wait for the request".
Asked what the plugin should be called in Anthropic's directory, radical-tools, radical or radical-architecture, the product owner chose "radical-tools".
Asked whether the privacy page drafted for the plugin should cover only the plugin, be left out, or stay whole, the product owner answered "I don't want a privacy page."
"The folder plugins/radical-tools? It should be in apps/anthropic ... what do you think?" Asked whether to move it to apps/claude-plugin, the product owner answered "Yes."
Told how to test the plugin by hand in an empty project, the product owner asked: "I want you to add the test in radical ... to the test suite."
Translated from Polish.
