---
id: "c7ab6b5c-cbd8-400d-b94d-35df1b4e9ee1"
type: "scenario"
label: "Release sets the plugin version"
given: "the plugin \"radical-tools\" and the MCP server at 0.2.0"
then: "plugin.json carries 0.3.0 and .mcp.json runs @radicaltools/mcp@0.3.0, nothing else in them changes, and the release is refused while they carry another version"
when: "the maintainer prepares release 0.3.0"
---
