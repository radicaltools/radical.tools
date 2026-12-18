---
id: "f6e77dd3-2514-4959-9299-678c8ebe4693"
type: "scenario"
label: "A secret a sensor prints"
given: "a sensor that prints a password on both of its outputs and exits with 2"
then: "the CLI's output holds its exit code as a measurement and that it exited with 2, and the password nowhere"
when: "radical sense run runs it without --log"
---
