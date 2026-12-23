---
id: "78112b3d-6dad-4408-891d-c26cb55a372f"
type: "fitness-fn"
label: "The deploy writes one catalogue version"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

tools/ci/hubCatalogue.test.mjs: of the Hub's bucket, deploy.yml writes and deletes under hub/ only at the version HUB_DIR names, never hub-data.json, and syncs nothing with --delete at a level above it; and the catalogue is there before the Studio that asks for it.

Threshold: the suite passes in CI.
