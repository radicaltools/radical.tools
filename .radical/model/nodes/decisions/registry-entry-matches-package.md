---
id: "8d12e1f9-8059-42d6-87b0-3904da67a190"
type: "fitness-fn"
label: "Registry entry matches package"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

tools/release.test.mjs compares apps/mcp/server.json with apps/mcp/package.json: the name is the package's mcpName, the npm package and its version are the package's, the description is at most 100 characters.

Threshold: no difference on any pull request.
