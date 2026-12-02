---
id: "9692a8fe-bc62-4562-a0fc-fddaa074fb11"
type: "fitness-fn"
label: "Plugin matches the server"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

tools/release.test.mjs compares apps/claude-plugin with apps/mcp/package.json: plugin.json carries the package's version, .mcp.json runs the package through npx at exactly that version, and the description, the licence, the support link and the README are there.

Threshold: no difference on any pull request.
