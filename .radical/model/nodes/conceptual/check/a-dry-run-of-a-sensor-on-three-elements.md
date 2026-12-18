---
id: "c8babfab-4f7f-438b-aaa6-aae6a78af039"
type: "scenario"
label: "A dry run of a sensor on three elements"
given: "a fitness function triggered on deploy, its ADR constraining three containers, and a sensor of .radical/sensors/sensors.json that writes a file when it runs"
then: "the output names the command, sensors.json and the three containers, says 3 runs, and the sensor wrote nothing"
when: "radical sense run --trigger deploy --dry-run runs"
---
