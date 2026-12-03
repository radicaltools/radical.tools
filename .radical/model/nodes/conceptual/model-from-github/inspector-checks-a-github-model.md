---
id: "59bfa100-739b-4e50-b890-f67485a5bde1"
type: "scenario"
label: "Inspector checks a GitHub model"
given: "the model of acme/shop open in Studio, read from GitHub, with no test results, a requirement that no scenario verifies, and a check.json in the repository that makes that an error"
then: "the Inspector is there, says 1 to fix and lists the requirement without a scenario, as for a model in a folder"
when: "the user opens the Inspector"
---
