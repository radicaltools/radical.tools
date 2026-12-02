---
id: "7a2e8069-4ad1-402c-a9cd-16fad2b305f0"
type: "adr"
label: "MCP Registry under GitHub namespace"
alternatives: "tools.radical/mcp, proven by a DNS record of radical.tools: independent of GitHub, but needs a DNS change and a private key kept as a repository secret. Publishing by hand: forgotten on some release, and interactive GitHub sign-in cannot publish to an organization's namespace."
consequences: "Each release is listed with no stored key and no extra step. The name is tied to the GitHub organization. The registry is in preview, so entries may have to be published again. A failed listing leaves npm published; rerunning the job completes it. The first listing needs a new version, since 0.6.2 has no mcpName."
context: "The MCP server is found only by those who know its npm name. MCP clients and directories read the MCP Registry, which takes an entry from whoever proves the namespace: a GitHub account or organization, or a domain. The name is permanent."
date: "2026-12-02"
decision: "List the MCP server in the MCP Registry as io.github.radicaltools/mcp, from apps/mcp/server.json, with mcpName in apps/mcp/package.json. A job of npm-publish.yml, after the packages are on npm, publishes it with mcp-publisher, pinned by version and SHA-256, signed in through GitHub OIDC. The release script sets its version with the other released packages. This adds a step to Shared npm publishing and changes nothing else in it."
status: "accepted"
---
