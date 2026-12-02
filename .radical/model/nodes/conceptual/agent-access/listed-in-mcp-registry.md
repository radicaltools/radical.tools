---
id: "52675b0e-52f3-4804-b7cd-71d75ba26518"
type: "requirement"
label: "Listed in MCP Registry"
action: "GitHub Actions shall publish apps/mcp/server.json to the MCP Registry as io.github.radicaltools/mcp at the same version, signed in through GitHub OIDC; it shall leave out a pre-release and a version the registry already has."
ears_type: "event-driven"
rationale: "People find MCP servers in their client's list, which reads the MCP Registry. The registry accepts a version only when the npm package's mcpName is the entry's name, and cannot change a version once published. Assumed, not asked: each release is listed by itself, and a pre-release is not, since clients would install it as any other."
trigger: "npm-publish.yml has published a release of the MCP server to npm"
---
