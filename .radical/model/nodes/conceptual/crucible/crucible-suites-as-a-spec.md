---
id: "c618a27c-db3e-455d-8c59-87fd191f3e7d"
type: "need"
label: "Crucible suites as a spec"
kind: "stakeholder-note"
source: "Product owner, 2026-12-05"
---

A person working with Radical Crucible needs to see in Studio, in the Crucible place, what a fuzz suite is made of: its models (worlds), its actions and its rules. Today they exist only inside TypeScript test files such as packages/ui/tests/invariants.test.ts (three models, 32 actions, 11 rules and known violations), so they cannot be read without reading the code.

The suite is written down in .radical/crucible/ as a spec of its own, a DSL in JSON (.radical/crucible/suites/<name>.json), and the TypeScript is only its implementation:
- the engine reads the worlds, seeds and weights from the spec and fails when the spec and the implementation differ;
- Studio reads the spec from the crucible folder and shows it;
- the rules and actions point at the requirements and scenarios of the model they check, and a rule without one gets a new requirement and scenario of its own.

Q: (The request, made after a summary of packages/ui/tests/invariants.test.ts: its three models, 32 actions, 11 rules and known violations.)
A: "czy da sie jakos zwizualizowac w studio w zakladce crusible ... jakie sa modele, jakie akcje i jakie reguly ?"

Q: Where should the Crucible place in Studio take a fuzz file's worlds, actions and rules from: a report radical fuzz writes, a declaration in the fuzz file, or both?
A: "inaczej to musi byc zrobione ... chce to bylo zapisane w crucible jako dsl i pozniej typecscript jest poprostu tego implementacja ... studio czyta ten plik z katalogu crucible"

Q: In which format should the spec of a fuzz suite in .radical/crucible/ be (worlds, actions, rules): Markdown with sections, a syntax of its own, or JSON?
A: "json, studio to zinetrprestuje i wyswietli poprawnie"

Q: Should the rules (and actions) of the spec point at elements of the model, e.g. the rule undoRestores → the scenario or requirement "Undo is exact"?
A: "Tak, reguła → scenariusz/wymaganie"

Q: The plan: the model first; the spec format .radical/crucible/suites/<name>.json; the engine reads worlds, seeds and weights from it and fails when spec and implementation differ; CLI and MCP; invariants.test.ts moved onto a spec; the Suites section in Studio's Crucible place, shown as a mock-up first; the docs. Start with the model?
A: "tak" (no requirement)

Q: The 11 rules of invariants.json (undoRestores, reloadKeeps, geometry…) have no requirement or scenario of their own in the model. What should they point at: new requirements and scenarios (each rule of the exploration brief a requirement in Product principles, with a scenario "… over random sequences" the rule points at), the nearest existing scenarios, or nothing for now?
A: "Nowe wymagania i scenariusze"
