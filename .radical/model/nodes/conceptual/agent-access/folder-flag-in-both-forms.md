---
id: "70900b21-4220-4629-ab99-2fcd374df449"
type: "requirement"
label: "Folder flag in both forms"
action: "The MCP server shall open the model folder at that path, and shall read --metamodel in both forms too."
ears_type: "event-driven"
rationale: "server.json of the MCP Registry describes a named argument as --flag={value}, so clients may start the server that way. Assumed, not asked: an entry in the registry is of use only when the server starts the way the entry says."
trigger: "a client starts the MCP server with --folder=<path> or --folder <path>"
---
