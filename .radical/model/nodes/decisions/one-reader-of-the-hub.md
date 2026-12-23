---
id: "c2a42b90-f513-47b0-8e23-77944c51b288"
type: "fitness-fn"
label: "One reader of the Hub"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

tools/ci/oneHub.test.mjs: in the sources of apps and packages, only the shared reader (packages/common/src/hubReader.ts) names the address of the catalogue; no build of Studio, the CLI or the MCP server copies packs into what it ships.

Threshold: the suite passes in CI.
