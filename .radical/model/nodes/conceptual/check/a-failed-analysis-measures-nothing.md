---
id: "e7ca8c67-12d8-48e9-b336-78eab99bb587"
type: "requirement"
label: "A failed analysis measures nothing"
action: "the sarif sensor shall measure nothing and name the file and what is wrong with it"
ears_type: "unwanted-behaviour"
rationale: "An analysis that broke off finds nothing, and no findings must not read as clean code."
unwanted_condition: "a SARIF file holds no run, or a run whose tool reports that it failed"
---
