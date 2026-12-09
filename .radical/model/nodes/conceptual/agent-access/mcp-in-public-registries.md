---
id: "17da5498-eae4-4aa9-9581-7da712e36124"
type: "need"
label: "MCP in public registries"
kind: "stakeholder-note"
source: "Product owner, 2026-12-02"
---

Radical's MCP server should be listed in public registries, so that people find it in their client: I want to register the MCP server in the MCP registry, later in Anthropic's registry.

- **Name in the MCP Registry:** io.github.radicaltools/mcp. The name is permanent (a change means a new entry). This one is confirmed by GitHub Actions, needs no keys and no DNS change, and is tied to the GitHub organization, unlike tools.radical/mcp, which would need a DNS record and a secret key.
- **Then a plugin for Anthropic**, listed in Anthropic's directory, named "radical-tools" (not radical or radical-architecture).
- **Without a model the server waits.** The plugin works in every project of the user, also where there is no Radical model yet. There the MCP server must not end with an error; it should wait for the request: the server starts and writes nothing, and Claude makes a model in .radical/model only when the user asks. It neither makes a model at once nor asks for a folder at install.
- **No privacy page** for the plugin.
- **Place in the repository:** the plugin lives in apps/claude-plugin, not in plugins/radical-tools.
- **Tested automatically:** the check that the plugin works in an empty project is part of Radical's test suite, not a test by hand.
