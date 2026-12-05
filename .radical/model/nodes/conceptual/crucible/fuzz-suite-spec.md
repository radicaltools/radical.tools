---
id: "d03ed987-b0aa-4e33-9e2d-033478827f61"
type: "requirement"
label: "Fuzz suite spec"
action: "a repository's fuzz suites shall each be described in a JSON spec in .radical/crucible/suites/<name>.json: the suite's name, its implementation file, a description, its worlds (name, seed, runs, longest sequence, description), its actions (name, weight, parameters, description) and its rules (name, description, the model element it verifies)"
ears_type: "ubiquitous"
rationale: "The person wants the suite written in Crucible's folder as a DSL, in JSON, with the TypeScript as its implementation. Which fields a world, an action and a rule have is the model's decision."
---
