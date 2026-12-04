---
id: "f252f69c-abf6-4d59-a882-0fe138d35baf"
type: "fitness-fn"
label: "Crucible tools run the CLI"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

apps/mcp/src/crucible.test.ts: each crucible_* tool becomes the radical command line it names, and a fuzz run and a harden over MCP return what the CLI printed and its exit status; no step of a cycle is done in the server itself.

Threshold: the suite passes in CI.
