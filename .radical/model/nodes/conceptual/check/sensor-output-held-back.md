---
id: "55c98cfc-44c4-4abe-a7e5-047d40d69274"
type: "requirement"
label: "Sensor output held back"
action: "the CLI shall show neither what the command printed on its standard output nor on its standard error, and shall say when the command exited with an error and that --log keeps its output."
ears_type: "event-driven"
rationale: "What a command prints can hold secrets, and a terminal is also a CI log and an agent's transcript. Evidence: apps/cli/src/sensors/process.ts"
trigger: "a sensor runs a command"
---
