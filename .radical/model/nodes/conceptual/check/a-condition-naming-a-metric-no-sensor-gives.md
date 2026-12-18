---
id: "7c67c33f-641d-4cf2-b4fe-a25b90227eb6"
type: "scenario"
label: "A condition naming a metric no sensor gives"
given: "a fitness function with the condition ansible_changed == 0 and a sensor drift that only exits"
then: "it says that nothing it ran measured ansible_changed == 0 and that drift.exit_code and drift.duration were measured, and exits 0"
when: "radical sense run runs it"
---
