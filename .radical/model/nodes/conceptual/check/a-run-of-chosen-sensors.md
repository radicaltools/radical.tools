---
id: "5f0bffcf-681f-44a9-957b-b4633ebc2205"
type: "requirement"
label: "A run of chosen sensors"
action: "the CLI shall run only the measure lines that name one of those sensors, or all the others, and refuse a name that no measure line of the trigger has"
ears_type: "event-driven"
rationale: "Jobs of one pipeline share a trigger: a slow analysis runs in a job of its own beside the tests, and each job measures what it has the inputs for. A misspelt name must not leave a fitness function silently unmeasured."
trigger: "`radical sense run` is given --only or --except with the names of sensors"
---
