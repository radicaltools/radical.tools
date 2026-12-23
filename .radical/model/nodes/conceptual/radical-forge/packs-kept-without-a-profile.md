---
id: "9376262b-8fdf-4072-a508-03f8bcf1e8df"
type: "scenario"
label: "Packs kept without a profile"
given: "a Forge run over MCP on a model that raises several packs, with no project profile"
then: "the packs listed come in, check.json has no profile, and the ADR \"Concerns not needed\" holds every other raised pack"
when: "forge_hub_check is applied with a list of packs to keep and no answers"
---
