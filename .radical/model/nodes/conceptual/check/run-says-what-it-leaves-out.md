---
id: "13f7fe41-27a6-4c77-84a1-f2bfbfc19500"
type: "requirement"
label: "Run says what it leaves out"
action: "the CLI shall say so, name the events the model's automated fitness functions are triggered on, and say how many are continual or temporal, which sense run does not run."
ears_type: "unwanted-behaviour"
rationale: "A run that measured nothing looked as one with nothing to say. Evidence: apps/cli/src/senseRunPlan.ts (leftOut)"
unwanted_condition: "no automated fitness function with a measure is triggered on the event of `radical sense run`"
---
