---
id: "cd87ae26-d10e-40b2-b2d4-8c3b9709d801"
type: "requirement"
label: "Condition its sensor did not measure"
action: "the CLI shall name the condition and the metrics the fitness function's sensors measured, and leave the exit status as it is."
ears_type: "unwanted-behaviour"
rationale: "Only a run knows what a repository's sensor measures, as it writes any metric it likes; another job may measure the condition, so it is no failure. Evidence: apps/cli/src/sense.ts (sayUnmatched)"
unwanted_condition: "every line of the measure of a fitness function was measured and one of its metric conditions matches none of the measurements of the run"
---
