---
id: "ee730186-ddcd-4b69-98a8-3d9fdae2aebe"
type: "scenario"
label: "Forge fixes what the check finds"
given: "Studio's Forge on a model whose check.json makes requirement-unsatisfied, scenario-without-metrics and concern-unaddressed errors, and an AI that leaves a requirement no element satisfies"
then: "those left out become one accepted ADR \"Concerns not needed\" marked with each, constraining where they were open; the round of the check is told requirement-unsatisfied and not scenario-without-metrics; the Finish step says the model passes its check.json with no open concern"
when: "the Hub check after Review brings in the packs kept, the others are left out, and the Finish step's round of the check runs"
---
