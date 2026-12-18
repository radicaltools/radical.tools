---
id: "8e7bc498-ed7c-4473-8374-345f41b8523c"
type: "requirement"
label: "Sensor output on request"
action: "the CLI shall write what each command printed to the file --log names, or for sense run to one file a run in the directory it names, readable by its user only."
ears_type: "event-driven"
rationale: "A failed sensor has to be explained. Evidence: apps/cli/src/sensors/process.ts"
trigger: "radical sense runs with --log"
---
