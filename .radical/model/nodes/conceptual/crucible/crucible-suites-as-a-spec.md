---
id: "c618a27c-db3e-455d-8c59-87fd191f3e7d"
type: "need"
label: "Crucible suites as a spec"
kind: "stakeholder-note"
source: "Product owner, 2026-12-05"
---

A person working with Radical Crucible needs to see in Studio, in the Crucible place, what a fuzz suite is made of: its models (worlds), its actions and its rules. Today they exist only inside TypeScript test files such as packages/ui/tests/invariants.test.ts (three models, 32 actions, 11 rules and known violations), so they cannot be read without reading the code.

The suite is written down in .radical/crucible/ as a spec of its own, a DSL in JSON (.radical/crucible/suites/<name>.json) that Studio interprets and displays correctly, and the TypeScript is only its implementation:
- the engine reads the worlds, seeds and weights from the spec and fails when the spec and the implementation differ;
- Studio reads the spec from the crucible folder and shows it;
- the rules and actions point at the requirements and scenarios of the model they check, e.g. the rule undoRestores → the scenario or requirement "Undo is exact";
- a rule without one gets new requirements and scenarios of its own: each rule of the exploration brief (such as undoRestores, reloadKeeps and geometry among the 11 rules of invariants.json) becomes a requirement in Product principles, with a scenario "… over random sequences" the rule points at.
