---
id: "d03ffa7b-5024-4aaa-8052-2237d2d8927b"
type: "fitness-fn"
label: "Model layers hold"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "model-layers"
metrics: |
  model-layers.exit_code == 0
  model.layers.violations == 0
  model.layers.root == 3
  model.layers.links >= 1
scope: "atomic"
trigger: "pull-request"
---

The sensor model-layers (.radical/sensors/model-layers.mjs, tested in .radical/sensors/model-layers.test.mjs) reads the repository's own model (.radical/model: nodes/**/*.md and relations.json) on every pull request and measures model.layers.root (elements at the root), model.layers.violations (the root holding anything but the groups Conceptual, Logical & physical and Decisions; an ADR or fitness function outside Decisions, a C4 element outside Logical & physical, a need, requirement or scenario outside Conceptual or inside a part of the system; two layers no relation links), model.layers.links (relations between elements of two layers) and model.layers.elements. It exits 1 on a violation, naming each element and its file.

Threshold: 3 elements at the root, 0 violations, on every pull request.
