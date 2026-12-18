---
id: "bbea3fff-5ec9-46ee-a87e-e59bcd649eb4"
type: "requirement"
label: "Sensor run seen beforehand"
action: "the CLI shall list, for each measure line it would run, the fitness function, the command or the adapter with its arguments, the file that names it, the directory it runs in, each element it would run for with its context, and the conditions it measures for, and shall run no sensor and write no file."
ears_type: "event-driven"
rationale: "A command that reaches servers is read before it runs. The run follows the same plan, so what is shown is what runs. Evidence: apps/cli/src/senseRunPlan.ts (planRun, formatDryRun)"
trigger: "`radical sense run --trigger <event> --dry-run` runs on a model"
---
