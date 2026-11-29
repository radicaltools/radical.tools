---
id: "ee730186-ddcd-4b69-98a8-3d9fdae2aebe"
type: "scenario"
label: "Forge fixes what the check finds"
given: "Studio's Forge on the Review stage of a model whose check.json makes requirement-unsatisfied, scenario-without-metrics and concern-unaddressed errors, and an AI whose Review leaves a requirement no element satisfies and the concerns of the Hub's packs open"
then: "the concerns of security and operability the system profile fits start checked and the others not (tenant isolation, which a profile of one organisation does not fit, unchecked); the kept one comes in with its pack, those left out become one accepted ADR \"Concerns not needed\" marked with each, constraining where they were open; the round of the check is told requirement-unsatisfied and not scenario-without-metrics, and the stage's result and the Finish step say the model passes its check.json with no open concern"
when: "the Review stage asks about the open concerns, the user keeps one checked and unchecks the others, and the round of the check runs"
---
