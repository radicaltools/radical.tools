---
id: "bf4a266b-af88-46d3-a2d8-be8c44c18598"
type: "fitness-fn"
label: "Server without a model writes nothing"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

apps/mcp/src/startModel.test.ts starts the server in a repository without a model: start_model alone is listed and no file is written before it is called.

Threshold: no file written on any pull request.
