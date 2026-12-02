---
id: "faef5d9d-c45f-44de-8b38-41270fe6d81d"
type: "scenario"
label: "Release listed under its version"
given: "the MCP server's package.json and server.json at 0.2.0, both named io.github.radicaltools/mcp"
then: "server.json and the npm package in it carry 0.3.0 and nothing else in it changes, and the release is refused while server.json carries another version"
when: "the maintainer prepares release 0.3.0"
---
